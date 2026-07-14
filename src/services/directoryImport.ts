// Directory / database import (v3, Phase 3). Turns a CSV/paste batch from a
// directory source (LinkedIn Sales Navigator export, UpLead export, Apollo,
// trade directories, generic CSV) into DirectoryRecord rows, then promotes them
// into Account **Universe Records** — deduped against the existing account
// universe. NO paid enrichment is ever spent here (spec core rule): promotion
// only creates/links a Company and computes its free structural fit.
//
// LinkedIn Sales Navigator is import-only — the originating saved-search
// definition is stored on the DirectoryImport; no automated scraping is done.

import { prisma } from "@/lib/prisma";
import { normalizeDomain, nameSimilarity } from "./deduplication";
import { recomputeAccountFit } from "./industryCodes";

// -------------------------------------------------------------- CSV parsing
// Minimal RFC-4180-ish CSV parser (quotes, escaped quotes, embedded newlines).
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  if (field !== "" || row.length) { row.push(field); if (row.some((f) => f.trim() !== "")) rows.push(row); }
  if (!rows.length) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  return rows.slice(1).map((r) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => { obj[h] = (r[idx] ?? "").trim(); });
    return obj;
  });
}

// Flexible column mapping — accept the many header names these exports use.
export interface NormalizedDirectoryRow {
  company: string;
  website?: string;
  contactName?: string;
  role?: string;
  email?: string;
  phone?: string;
  employeeCount?: string;
  revenueBand?: string;
  industryCode?: string;
  industry?: string;
  geography?: string;
  city?: string;
  state?: string;
  country?: string;
  productsServices?: string;
  sourceRecordId?: string;
}

function pick(row: Record<string, string>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = row[k];
    if (v && v.trim()) return v.trim();
  }
  return undefined;
}

export function normalizeRow(row: Record<string, string>): NormalizedDirectoryRow | null {
  const company = pick(row, ["company", "company name", "account name", "organization", "organisation", "name", "account"]);
  if (!company) return null;
  return {
    company,
    website: pick(row, ["website", "domain", "company website", "url", "web"]),
    contactName: pick(row, ["contact", "contact name", "full name", "name (contact)", "person"]),
    role: pick(row, ["title", "role", "designation", "job title", "position"]),
    email: pick(row, ["email", "email address", "work email"]),
    phone: pick(row, ["phone", "phone number", "mobile", "telephone", "contact number"]),
    employeeCount: pick(row, ["employees", "employee count", "headcount", "company size", "size"]),
    revenueBand: pick(row, ["revenue", "annual revenue", "revenue band"]),
    industryCode: pick(row, ["nic", "nic code", "isic", "naics", "sic", "industry code"]),
    industry: pick(row, ["industry", "sector", "vertical"]),
    geography: pick(row, ["geography", "location", "region"]),
    city: pick(row, ["city", "town"]),
    state: pick(row, ["state", "province"]),
    country: pick(row, ["country"]),
    productsServices: pick(row, ["products", "services", "products/services", "keywords", "specialties", "specialities"]),
    sourceRecordId: pick(row, ["id", "record id", "linkedin url", "profile url", "account url"]),
  };
}

// ------------------------------------------------- account-level dedupe
export interface AccountDupResult {
  companyId: string | null;
  confidence: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  matchedFields: string[];
}

// Dedupe a directory row against the existing ACCOUNT universe (Company rows),
// not leads — a directory record has no lead yet.
export async function findAccountDuplicate(input: { company: string; website?: string | null; email?: string | null; state?: string | null; country?: string | null }): Promise<AccountDupResult> {
  const inDomain = input.website ? normalizeDomain(input.website) : null;
  const inEmail = input.email?.toLowerCase() ?? null;
  const candidates = await prisma.company.findMany({
    select: { id: true, name: true, domain: true, website: true, email: true, state: true, country: true },
    take: 5000,
  });

  let best: AccountDupResult = { companyId: null, confidence: "NONE", matchedFields: [] };
  const rank = { NONE: 0, LOW: 1, MEDIUM: 2, HIGH: 3 } as const;

  for (const c of candidates) {
    const fields: string[] = [];
    let strong = 0;
    const cDomain = c.domain ?? c.website;
    if (inDomain && cDomain && normalizeDomain(cDomain) === inDomain) { fields.push("domain"); strong++; }
    if (inEmail && c.email?.toLowerCase() === inEmail) { fields.push("email"); strong++; }
    const nameSim = nameSimilarity(input.company, c.name);
    if (nameSim >= 0.8) fields.push("companyName");
    else if (nameSim >= 0.5) fields.push("companyName~partial");
    const sameRegion = Boolean((input.state && c.state && input.state.toLowerCase() === c.state.toLowerCase()) || (input.country && c.country && input.country.toLowerCase() === c.country.toLowerCase()));

    let confidence: AccountDupResult["confidence"] = "NONE";
    if (strong >= 1 || (nameSim >= 0.8 && sameRegion)) confidence = "HIGH";
    else if (nameSim >= 0.8) confidence = "MEDIUM";
    else if (nameSim >= 0.5) confidence = "LOW";

    if (rank[confidence] > rank[best.confidence]) best = { companyId: c.id, confidence, matchedFields: fields };
  }
  return best;
}

// Simple per-row data-confidence heuristic (how complete/actionable the record is).
function dataConfidence(row: NormalizedDirectoryRow): number {
  let score = 20;
  if (row.website) score += 25;
  if (row.email) score += 20;
  if (row.phone) score += 10;
  if (row.contactName) score += 10;
  if (row.industryCode || row.industry) score += 10;
  if (row.geography || row.state || row.country) score += 5;
  return Math.min(100, score);
}

// ------------------------------------------------- create an import batch
export async function createDirectoryImport(params: {
  source: string;
  name: string;
  searchDefinition?: unknown;
  importedBy?: string;
  csv?: string;
  rows?: NormalizedDirectoryRow[];
}): Promise<{ importId: string; recordCount: number; duplicateCount: number }> {
  const rawRows: NormalizedDirectoryRow[] = params.rows
    ? params.rows
    : params.csv
      ? parseCsv(params.csv).map(normalizeRow).filter((r): r is NormalizedDirectoryRow => r !== null)
      : [];

  const imp = await prisma.directoryImport.create({
    data: {
      source: params.source,
      name: params.name,
      searchDefinition: params.searchDefinition ? JSON.stringify(params.searchDefinition) : null,
      importedBy: params.importedBy ?? null,
      recordCount: rawRows.length,
      status: rawRows.length ? "IMPORTED" : "DRAFT",
    },
  });

  let duplicateCount = 0;
  for (const row of rawRows) {
    const dup = await findAccountDuplicate({ company: row.company, website: row.website, email: row.email, state: row.state, country: row.country });
    if (dup.confidence !== "NONE") duplicateCount++;
    await prisma.directoryRecord.create({
      data: {
        importId: imp.id,
        sourceRecordId: row.sourceRecordId ?? null,
        company: row.company,
        industryCode: row.industryCode ?? null,
        geography: [row.geography, row.city, row.state, row.country].filter(Boolean).join(", ") || null,
        website: row.website ?? null,
        contactName: row.contactName ?? null,
        role: row.role ?? null,
        email: row.email ?? null,
        phone: row.phone ?? null,
        employeeCount: row.employeeCount ?? null,
        revenueBand: row.revenueBand ?? null,
        productsServices: row.productsServices ?? null,
        dataConfidence: dataConfidence(row),
        duplicateRisk: dup.confidence,
      },
    });
  }

  await prisma.directoryImport.update({ where: { id: imp.id }, data: { duplicateCount } });
  return { importId: imp.id, recordCount: rawRows.length, duplicateCount };
}

// ------------------------------------------------- promote → Universe Record
// Creates or links an Account. No enrichment. Returns the companyId.
export async function promoteDirectoryRecord(recordId: string): Promise<{ ok: true; companyId: string; created: boolean } | { ok: false; error: string }> {
  const rec = await prisma.directoryRecord.findUniqueOrThrow({ where: { id: recordId }, include: { import: true } });
  if (rec.qualificationStatus === "PROMOTED" && rec.companyId) return { ok: false, error: "Already promoted to an account." };

  const dup = await findAccountDuplicate({ company: rec.company, website: rec.website, email: rec.email, state: rec.geography, country: rec.geography });

  let companyId: string;
  let created = false;
  const isExport = false; // directory geography is free-text; default domestic unless a country is later set
  if (dup.confidence === "HIGH" && dup.companyId) {
    companyId = dup.companyId;
    // enrich the existing account's firmographics if missing (free data only)
    await prisma.company.update({
      where: { id: companyId },
      data: {
        website: rec.website ?? undefined,
        domain: rec.website ? normalizeDomain(rec.website) : undefined,
        employeeBand: rec.employeeCount ?? undefined,
        revenueBand: rec.revenueBand ?? undefined,
      },
    });
  } else {
    const company = await prisma.company.create({
      data: {
        name: rec.company,
        website: rec.website ?? null,
        domain: rec.website ? normalizeDomain(rec.website) : null,
        email: rec.email ?? null,
        phone: rec.phone ?? null,
        country: isExport ? rec.geography : "India",
        state: !isExport ? rec.geography : null,
        employeeBand: rec.employeeCount ?? null,
        revenueBand: rec.revenueBand ?? null,
        lifecycleStage: "UNIVERSE_RECORD",
        originSource: "DIRECTORY",
      },
    });
    companyId = company.id;
    created = true;
  }

  // Tag the industry code if the record named one that exists.
  if (rec.industryCode) {
    const code = await prisma.industryCode.findFirst({ where: { code: rec.industryCode } });
    if (code) {
      await prisma.accountIndustryCode.upsert({
        where: { companyId_industryCodeId: { companyId, industryCodeId: code.id } },
        update: {},
        create: { companyId, industryCodeId: code.id, primary: true, source: "DIRECTORY" },
      });
    }
  }

  // Record provenance/governance (compliance layer).
  await prisma.sourceGovernance.create({
    data: {
      companyId,
      sourceType: "DIRECTORY",
      sourceName: rec.import.source,
      publicOrPrivate: rec.import.source === "LINKEDIN_SN" ? "PRIVATE" : "PUBLIC",
      consentStatus: "LEGITIMATE_INTEREST",
      permittedUse: "B2B prospecting — company universe only, no automated outreach.",
    },
  });

  // Free structural fit only — never any paid enrichment at this stage.
  await recomputeAccountFit(companyId).catch(() => {});

  await prisma.directoryRecord.update({ where: { id: recordId }, data: { qualificationStatus: "PROMOTED", companyId } });
  await prisma.directoryImport.update({ where: { id: rec.importId }, data: { promotedCount: { increment: 1 }, status: "PROMOTED" } });
  return { ok: true, companyId, created };
}
