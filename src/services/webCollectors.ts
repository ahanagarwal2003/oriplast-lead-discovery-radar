// Web collector layer (v3, Phase 5). Scrapy spiders and ParseHub jobs run
// EXTERNALLY; their structured outputs (JSONL / JSON / CSV) are imported here,
// alongside RSS/CSV feeds. Every collector is governed: terms/robots status,
// rate limit, login requirement, and a manual shut-off (active). Ingestion is
// blocked when the collector is inactive, robots-disallowed, or an
// authenticated platform. Raw evidence + source URL + retrieval time are
// preserved. Promotion creates an Account Universe Record — no enrichment.

import { prisma } from "@/lib/prisma";
import { accountKeyColumns } from "./entityResolution";
import { resolveGeography } from "@/lib/geography";
import { parseCsv, findAccountDuplicate } from "./directoryImport";
import { normalizeDomain } from "./deduplication";
import { recomputeAccountFit } from "./industryCodes";

export interface RawCollectorItem {
  company?: string;
  title?: string;
  snippet?: string;
  sourceUrl?: string;
  url?: string;
  geography?: string;
  signalType?: string;
  retrievedAt?: string;
  [k: string]: unknown;
}

// Parse an imported collector payload. JSONL (one object per line), a JSON
// array, or CSV — auto-detected.
export function parseCollectorPayload(payload: string): RawCollectorItem[] {
  const trimmed = payload.trim();
  if (!trimmed) return [];
  // JSON array
  if (trimmed.startsWith("[")) {
    try {
      const arr = JSON.parse(trimmed);
      return Array.isArray(arr) ? (arr as RawCollectorItem[]) : [];
    } catch {
      return [];
    }
  }
  // JSONL (each non-empty line is a JSON object)
  if (trimmed.startsWith("{")) {
    const items: RawCollectorItem[] = [];
    for (const line of trimmed.split("\n")) {
      const l = line.trim();
      if (!l) continue;
      try {
        items.push(JSON.parse(l) as RawCollectorItem);
      } catch {
        /* skip malformed line — fail gracefully */
      }
    }
    return items;
  }
  // CSV fallback
  return parseCsv(trimmed).map((r) => ({
    company: r.company ?? r["company name"] ?? r.account,
    title: r.title ?? r.headline,
    snippet: r.snippet ?? r.summary ?? r.description,
    sourceUrl: r.url ?? r.link ?? r.source,
    geography: r.geography ?? r.location ?? r.state,
    signalType: r.signal ?? r.signaltype,
  }));
}

export type GovernanceGate = { allowed: true } | { allowed: false; reason: string };

// Compliance guard — refuse ingestion from a collector that is shut off,
// robots-disallowed, or an authenticated platform without reviewed terms.
export function guardCollector(c: { active: boolean; robotsStatus: string; loginRequired: boolean; termsReviewed: boolean }): GovernanceGate {
  if (!c.active) return { allowed: false, reason: "Collector is shut off (active=false)." };
  if (c.robotsStatus === "DISALLOWED") return { allowed: false, reason: "robots.txt disallows this collector — ingestion blocked." };
  if (c.loginRequired && !c.termsReviewed) return { allowed: false, reason: "Login-required source without reviewed terms — authenticated scraping is not permitted." };
  return { allowed: true };
}

function dedupeKeyFor(item: RawCollectorItem): string {
  const co = (item.company ?? item.title ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const url = item.sourceUrl ?? item.url ?? "";
  const dom = url ? normalizeDomain(url) : "";
  return `${co}|${dom}`.trim();
}

// Ingest a collector job output. Creates a CollectorRun and CollectorRecord
// rows, deduped within the batch and against the account universe. Records a
// parser-change alert if the incoming schemaVersion differs from the registered
// one. Returns counts; the whole batch is refused if governance fails.
export async function ingestCollectorOutput(params: {
  collectorId: string;
  payload: string;
  schemaVersion?: string;
}): Promise<{ ok: true; runId: string; recordCount: number; duplicateCount: number; parserAlert: boolean } | { ok: false; error: string }> {
  const collector = await prisma.webCollector.findUniqueOrThrow({ where: { id: params.collectorId } });
  const gate = guardCollector(collector);
  if (!gate.allowed) {
    await prisma.collectorRun.create({ data: { collectorId: collector.id, status: "BLOCKED", finishedAt: new Date(), error: gate.reason } });
    return { ok: false, error: gate.reason };
  }

  const items = parseCollectorPayload(params.payload);
  const parserAlert = Boolean(params.schemaVersion && params.schemaVersion !== collector.schemaVersion);

  const run = await prisma.collectorRun.create({
    data: { collectorId: collector.id, status: "RUNNING", schemaVersionSeen: params.schemaVersion ?? null, error: parserAlert ? `Parser alert: payload schema ${params.schemaVersion} != registered ${collector.schemaVersion}` : null },
  });

  let duplicateCount = 0;
  const seen = new Set<string>();
  let stored = 0;

  for (const item of items) {
    const company = item.company ?? item.title ?? null;
    const key = dedupeKeyFor(item);
    let dupRisk: "NONE" | "LOW" | "MEDIUM" | "HIGH" = "NONE";
    if (key && seen.has(key)) dupRisk = "HIGH"; // in-batch duplicate
    else if (company) {
      const dup = await findAccountDuplicate({ company, website: (item.sourceUrl ?? item.url) ?? null, state: item.geography });
      dupRisk = dup.confidence;
    }
    if (key) seen.add(key);
    if (dupRisk !== "NONE") duplicateCount++;

    await prisma.collectorRecord.create({
      data: {
        collectorId: collector.id,
        runId: run.id,
        sourceUrl: (item.sourceUrl ?? item.url) ?? null,
        retrievedAt: item.retrievedAt ? new Date(item.retrievedAt) : new Date(),
        rawJson: JSON.stringify(item).slice(0, 20000),
        company,
        title: item.title ?? null,
        snippet: item.snippet ? String(item.snippet).slice(0, 1000) : null,
        signalType: item.signalType ?? null,
        geography: item.geography ?? null,
        dedupeKey: key,
        duplicateRisk: dupRisk,
      },
    });
    stored++;
  }

  await prisma.collectorRun.update({
    where: { id: run.id },
    data: { status: "COMPLETED", finishedAt: new Date(), recordCount: stored, duplicateCount },
  });
  await prisma.webCollector.update({
    where: { id: collector.id },
    data: {
      lastRunAt: new Date(),
      recordsCollected: { increment: stored },
      duplicateYield: { increment: duplicateCount },
      errorCount: parserAlert ? { increment: 1 } : undefined,
      schemaVersion: params.schemaVersion ?? collector.schemaVersion,
    },
  });

  return { ok: true, runId: run.id, recordCount: stored, duplicateCount, parserAlert };
}

// Promote a collector record to an Account Universe Record. No enrichment.
export async function promoteCollectorRecord(recordId: string): Promise<{ ok: true; companyId: string; created: boolean } | { ok: false; error: string }> {
  const rec = await prisma.collectorRecord.findUniqueOrThrow({ where: { id: recordId }, include: { collector: true } });
  if (rec.promotedCompanyId) return { ok: false, error: "Already promoted." };
  const name = rec.company ?? rec.title;
  if (!name) return { ok: false, error: "Record has no company/title to promote." };

  // Collector geography is free text ("Nairobi, Kenya"), so resolve it rather
  // than dropping it into `state` and stamping India on the country.
  const collectorGeo = resolveGeography({ geography: rec.geography });
  const dup = await findAccountDuplicate({
    company: name,
    website: rec.sourceUrl,
    state: collectorGeo.state,
    country: collectorGeo.country,
  });
  let companyId: string;
  let created = false;
  if (dup.confidence === "HIGH" && dup.companyId) {
    companyId = dup.companyId;
  } else {
    const company = await prisma.company.create({
      data: {
        name: name.slice(0, 120),
        website: rec.sourceUrl ?? null,
        domain: rec.sourceUrl ? normalizeDomain(rec.sourceUrl) : null,
        state: collectorGeo.state,
        country: collectorGeo.country,
        city: collectorGeo.city,
        lifecycleStage: "UNIVERSE_RECORD",
        originSource: "COLLECTOR",
        ...accountKeyColumns({ name: name.slice(0, 120), website: rec.sourceUrl }),
      },
    });
    companyId = company.id;
    created = true;
  }

  await prisma.sourceGovernance.create({
    data: {
      companyId,
      sourceType: "COLLECTOR",
      sourceName: rec.collector.name,
      sourceUrl: rec.sourceUrl ?? null,
      publicOrPrivate: "PUBLIC",
      consentStatus: "LEGITIMATE_INTEREST",
      termsReviewed: rec.collector.termsReviewed,
      permittedUse: "Public web data collected under reviewed terms — account universe only.",
    },
  });

  await recomputeAccountFit(companyId).catch(() => {});
  await prisma.collectorRecord.update({ where: { id: recordId }, data: { status: "PROMOTED_ACCOUNT", promotedCompanyId: companyId } });
  await prisma.webCollector.update({ where: { id: rec.collectorId }, data: { qualifiedYield: { increment: 1 } } });
  return { ok: true, companyId, created };
}
