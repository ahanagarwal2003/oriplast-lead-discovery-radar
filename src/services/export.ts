// Approved-leads export — Lead Command Center columns including the
// demand-signal fields (engine, why-now, window, stage, evidence, decision
// chain). Produces CSV (native) or XLSX (exceljs) and records an ExportBatch;
// exported leads move to status EXPORTED. Weak dispositions never export.

import ExcelJS from "exceljs";
import { prisma } from "@/lib/prisma";
import { LEAD_CLASS_LABELS, type LeadClass } from "@/lib/scoringPolicy";
import {
  LEAD_STATUS_LABELS,
  PRIORITY_BAND_LABELS,
  LEAD_ENGINE_LABELS,
  PROCUREMENT_WINDOW_LABELS,
  PROJECT_STAGE_LABELS,
  DECISION_CHAIN_ROLE_LABELS,
  ROUTE_TO_MARKET_LABELS,
  type LeadStatus,
  type PriorityBand,
  type LeadEngineType,
  type ProcurementWindow,
  type ProjectStage,
  type DecisionChainRole,
  type RouteToMarket,
} from "@/lib/constants";

export const EXPORT_COLUMNS = [
  "Lead Name",
  "Company",
  "Lead Engine",
  "Lead Category",
  "Domestic/Export",
  "Country",
  "State",
  "City",
  "Project Type",
  "Buyer Type",
  "Project Stage",
  "Procurement Window",
  "Why Now",
  "Product Fit",
  "Opportunity Size",
  "Estimated Opportunity",
  "Evidence Count",
  "Independent Signals",
  "Top Evidence",
  "Decision Chain",
  "Route To Market",
  "Score",
  "Priority",
  "Contact Person",
  "Designation",
  "Email",
  "Phone",
  "Website",
  "Source URL",
  "Recommended Catalogue",
  "Suggested Message",
  "Status",
  "Next Action",
  "Notes",
] as const;

type LeadWithRelations = Awaited<ReturnType<typeof loadApprovedLeads>>[number];

export async function loadApprovedLeads(leadIds?: string[]) {
  return prisma.discoveredLead.findMany({
    where: {
      ...(leadIds?.length ? { id: { in: leadIds } } : {}),
      status: { in: ["APPROVED_FOR_OUTREACH", "EXPORTED"] },
      // Hard rule: research results, watchlist-only and historical evidence
      // never reach the sales execution system.
      disposition: "LEAD_CANDIDATE",
      priorityBand: { notIn: ["REJECT"] },
    },
    include: {
      company: true,
      contacts: { where: { status: { not: "REJECTED" } } },
      messageDrafts: { orderBy: { createdAt: "desc" } },
      attachments: true,
      evidenceSignals: { where: { status: { not: "DISMISSED" } }, orderBy: { confidence: "desc" }, take: 3 },
      decisionChain: true,
    },
    orderBy: { score: "desc" },
  });
}

export function leadToExportRow(lead: LeadWithRelations): Record<string, string | number> {
  const contact = lead.contacts.find((c) => c.status === "KEPT") ?? lead.contacts[0];
  const products: string[] = lead.productFit ? JSON.parse(lead.productFit) : [];
  const sourceUrls: string[] = lead.sourceUrls ? JSON.parse(lead.sourceUrls) : [];
  const catalogues: string[] = lead.suggestedCatalogues
    ? JSON.parse(lead.suggestedCatalogues)
    : lead.attachments.map((a) => a.catalogueName);
  const suggestedMessage =
    lead.messageDrafts.find((m) =>
      lead.leadType === "EXPORT" ? m.messageType === "EXPORT_INTRO_EMAIL" : m.messageType === "DOMESTIC_OUTREACH_EMAIL"
    ) ?? lead.messageDrafts[0];

  return {
    "Lead Name": lead.projectName ?? lead.company?.name ?? "(unnamed lead)",
    Company: lead.company?.name ?? "",
    "Lead Engine": LEAD_ENGINE_LABELS[lead.engineType as LeadEngineType] ?? lead.engineType,
    "Lead Category": lead.projectType ?? lead.buyerType ?? "",
    "Domestic/Export": lead.leadType === "EXPORT" ? "Export" : "Domestic",
    Country: lead.country ?? (lead.leadType === "DOMESTIC" ? "India" : ""),
    State: lead.state ?? "",
    City: lead.city ?? "",
    "Project Type": lead.projectType ?? "",
    "Buyer Type": lead.buyerType ?? "",
    "Project Stage": PROJECT_STAGE_LABELS[lead.projectStage as ProjectStage] ?? lead.projectStage,
    "Procurement Window": PROCUREMENT_WINDOW_LABELS[lead.procurementWindow as ProcurementWindow] ?? lead.procurementWindow,
    "Why Now": lead.whyNow ?? "",
    "Product Fit": products.join("; "),
    "Opportunity Size": lead.opportunitySizeBand,
    "Estimated Opportunity": lead.opportunityValueText ?? "",
    "Evidence Count": lead.evidenceCount,
    "Independent Signals": lead.independentSignalGroups,
    "Top Evidence": lead.evidenceSignals.map((s) => s.title).join(" | "),
    "Decision Chain": lead.decisionChain
      .map((m) => `${DECISION_CHAIN_ROLE_LABELS[m.role as DecisionChainRole] ?? m.role}: ${m.personName ?? m.orgName ?? "?"}`)
      .join(" | "),
    "Route To Market": ROUTE_TO_MARKET_LABELS[lead.routeToMarket as RouteToMarket] ?? lead.routeToMarket,
    Score: lead.score,
    Priority: PRIORITY_BAND_LABELS[lead.priorityBand as PriorityBand] ?? lead.priorityBand,
    // v3 qualification, so a CRM record carries WHY the lead qualified rather
    // than an unexplained number a salesperson has to take on trust.
    "Lead Class": LEAD_CLASS_LABELS[lead.leadClass as LeadClass] ?? lead.leadClass,
    "Overall Priority": lead.overallPriority,
    "Account Fit": lead.accountFitScore,
    "Opportunity Intent": lead.opportunityIntentScore,
    "Actionability": lead.actionabilityScore,
    "Evidence Confidence": lead.evidenceConfidence.toFixed(2),
    "Why Tier A / Not": lead.tierAReason ?? "",
    "Caps Applied": (() => {
      try {
        return (JSON.parse(lead.capsApplied ?? "[]") as { code: string }[]).map((c) => c.code).join("; ");
      } catch {
        return "";
      }
    })(),
    "Missing Fields": (() => {
      try {
        return (JSON.parse(lead.missingFields ?? "[]") as string[]).join("; ");
      } catch {
        return "";
      }
    })(),
    "Scoring Policy": lead.scorePolicyVersion,
    "Contact Person": contact?.name ?? lead.relevantPerson ?? "",
    Designation: contact?.title ?? "",
    Email: contact?.email ?? lead.email ?? "",
    Phone: contact?.phone ?? lead.phone ?? "",
    Website: lead.company?.website ?? lead.company?.domain ?? "",
    "Source URL": sourceUrls[0] ?? "",
    "Recommended Catalogue": catalogues.slice(0, 2).join("; "),
    "Suggested Message": suggestedMessage?.body ?? "",
    Status: LEAD_STATUS_LABELS[lead.status as LeadStatus] ?? lead.status,
    "Next Action": lead.nextAction ?? "First contact by sales team",
    Notes: lead.verificationNotes ?? "",
  };
}

function csvEscape(value: string | number): string {
  const s = String(value);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function buildExport(format: "CSV" | "XLSX", leadIds?: string[]) {
  const leads = await loadApprovedLeads(leadIds);
  const rows = leads.map(leadToExportRow);
  const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
  const fileName = `oriplast-approved-leads-${stamp}.${format.toLowerCase()}`;

  let buffer: Buffer;
  if (format === "CSV") {
    const lines = [
      EXPORT_COLUMNS.map(csvEscape).join(","),
      ...rows.map((r) => EXPORT_COLUMNS.map((c) => csvEscape(r[c] ?? "")).join(",")),
    ];
    buffer = Buffer.from("﻿" + lines.join("\r\n"), "utf-8");
  } else {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Approved Leads");
    ws.columns = EXPORT_COLUMNS.map((c) => ({ header: c, key: c, width: Math.max(14, Math.min(c.length + 6, 40)) }));
    ws.getRow(1).font = { bold: true };
    for (const r of rows) ws.addRow(r);
    buffer = Buffer.from(await wb.xlsx.writeBuffer());
  }

  const batch = await prisma.exportBatch.create({
    data: {
      format,
      leadCount: leads.length,
      fileName,
      items: { create: leads.map((l) => ({ leadId: l.id })) },
    },
  });
  await prisma.discoveredLead.updateMany({
    where: { id: { in: leads.map((l) => l.id) } },
    data: { status: "EXPORTED", nextAction: "Handed over to Lead Command Center" },
  });

  return { buffer, fileName, batchId: batch.id, leadCount: leads.length };
}
