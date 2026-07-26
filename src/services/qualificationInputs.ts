// Bridge: turn what the pipeline knows about a lead into v3 scorer inputs.
//
// Two entry points, deliberately sharing their derivation logic so a lead
// scores identically whether it was just discovered (from an in-memory
// LeadAnalysis) or is being re-scored later (from persisted rows). Divergence
// between those two paths is how a lead's score used to change on re-analysis
// without any new evidence.

import { assessSource, registrableDomain, type SourceRole } from "@/lib/constants";
import type { LeadQualificationInputs, ScoringSignal, DateCertainty, EntityRole } from "./leadScoring";
import type { LeadAnalysis } from "./llmInference";

/** Generic next-action text that does not tell a salesperson what to do. */
const GENERIC_ACTION = /^(contact|reach out to|follow up|call|email|research|review|check)\b[^.]{0,40}$/i;

export function isEntitySpecificAction(text: string | null | undefined, entityName?: string | null): boolean {
  const t = (text ?? "").trim();
  if (t.length < 25) return false;
  if (GENERIC_ACTION.test(t)) return false;
  // A real action names a document, portal, product, quantity, date or the
  // entity itself — something that could only have been written for this lead.
  const specific = /\b(nit|boq|rfq|tender|emd|catalogue|price list|sample|drawing|spec|portal|registration|empanel|quotation|datasheet|iso|is \d|pn\d|mm|km|container)\b/i;
  return specific.test(t) || Boolean(entityName && entityName.length > 4 && t.toLowerCase().includes(entityName.toLowerCase().slice(0, 12)));
}

/** ISO date out of the fuzzy date text the LLM returns ("Q3 2026", "20 Jun 2026"). */
export function normaliseDate(text: string | null | undefined): { date: string | null; certainty: DateCertainty } {
  const v = (text ?? "").trim();
  if (!v) return { date: null, certainty: "UNKNOWN" };

  const iso = v.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return { date: `${iso[1]}-${iso[2]}-${iso[3]}`, certainty: "EXACT" };

  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const dmy = v.match(/(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/);
  if (dmy) {
    const m = months.indexOf(dmy[2].slice(0, 3).toLowerCase());
    if (m >= 0) return { date: `${dmy[3]}-${String(m + 1).padStart(2, "0")}-${dmy[1].padStart(2, "0")}`, certainty: "EXACT" };
  }
  // "Q3 2026" / "March 2026" / "2026" pin a period, not a day.
  const monthYear = v.match(/([A-Za-z]{3,})\s+(\d{4})/);
  if (monthYear) {
    const m = months.indexOf(monthYear[1].slice(0, 3).toLowerCase());
    if (m >= 0) return { date: `${monthYear[2]}-${String(m + 1).padStart(2, "0")}-01`, certainty: "APPROXIMATE" };
  }
  const quarter = v.match(/Q([1-4])\s*,?\s*(\d{4})/i);
  if (quarter) return { date: `${quarter[2]}-${String(Number(quarter[1]) * 3 - 2).padStart(2, "0")}-01`, certainty: "APPROXIMATE" };
  const year = v.match(/\b(20\d{2})\b/);
  if (year) return { date: `${year[1]}-01-01`, certainty: "APPROXIMATE" };

  return { date: null, certainty: "UNKNOWN" };
}

/** Manufacturer/seller language means this organisation competes with Ori-Plast
 *  rather than buying from it. Multiword phrases only — a buyer's page routinely
 *  mentions "manufacturer" when naming an approved make. */
const COMPETITOR_PHRASES = [
  "we manufacture", "our manufacturing facility", "our factory produces", "manufacturer & exporter",
  "manufacturer and exporter", "leading manufacturer of pipes", "pipe manufacturing company",
  "we are a manufacturer", "our product range includes pipes",
];

export function inferEntityRole(text: string | null | undefined, accountType?: string | null): EntityRole {
  const lower = (text ?? "").toLowerCase();
  if (COMPETITOR_PHRASES.some((p) => lower.includes(p))) return "COMPETITOR";
  if (accountType && ["DEALER", "DISTRIBUTOR", "CONTRACTOR", "MAINTENANCE", "PROJECT", "STRATEGIC"].includes(accountType)) return "BUYER";
  return "UNKNOWN";
}

/** A page is not an entity. Search pages, category listings and bare document
 *  IDs must not clear the named-entity gate. */
export function looksLikeNamedEntity(name: string | null | undefined, sourceUrl?: string | null): boolean {
  const n = (name ?? "").trim();
  if (n.length < 3) return false;
  if (/^(latest|all|top \d+|\d+)\b/i.test(n)) return false;
  if (/\b(tenders?|search|results?|listings?|category)\b/i.test(n) && !/\b(ltd|limited|pvt|corporation|corp|inc|llc|department|authority|board|municipal|nigam|council)\b/i.test(n)) {
    return false;
  }
  // A tender reference identifies a document, not an organisation. Real names
  // do not combine slashes with digits ("WBPHED/EE/MD/NIeT_09 of 2025-2026"),
  // and an all-caps token soup with digits is a code, not a company.
  if (/\//.test(n) && /\d/.test(n)) return false;
  if (/^[A-Z0-9_\-. ]+$/.test(n) && /\d/.test(n)) return false;
  const host = registrableDomain(sourceUrl);
  if (host) {
    const stem = host.split(".")[0].replace(/[^a-z]/g, "");
    if (stem.length > 4 && n.toLowerCase().replace(/[^a-z]/g, "").includes(stem)) return false;
  }
  return true;
}

function toSignals(
  rows: {
    signalType: string;
    sourceTier: number;
    confidence: number;
    independentSignalGroup: string | null;
    status: string;
    factOrInference?: string;
    sourceUrl?: string | null;
    sourceRole?: string | null;
    claimText?: string | null;
    eventDate?: string | null;
    publishedDate?: string | null;
    dateCertainty?: string | null;
    syndicationGroup?: string | null;
    contradicted?: boolean;
  }[]
): ScoringSignal[] {
  return rows.map((s) => ({
    signalType: s.signalType,
    sourceTier: s.sourceTier,
    confidence: s.confidence,
    independentSignalGroup: s.independentSignalGroup,
    status: s.status,
    factOrInference: s.factOrInference,
    sourceUrl: s.sourceUrl ?? null,
    sourceRole: (s.sourceRole as SourceRole | null) ?? null,
    claimText: s.claimText ?? null,
    eventDate: s.eventDate ?? null,
    publishedDate: s.publishedDate ?? null,
    dateCertainty: (s.dateCertainty as DateCertainty | null) ?? "UNKNOWN",
    syndicationGroup: s.syndicationGroup ?? null,
    contradicted: s.contradicted ?? false,
  }));
}

export interface AnalysisContext {
  engineType: string;
  leadType: string;
  geography?: string | null;
  url?: string | null;
  companyName?: string | null;
  hasEmail: boolean;
  hasPhone: boolean;
  duplicateConfidence?: string;
  pageText?: string | null;
  /** Set once Stage B has confirmed the domain belongs to the named entity. */
  verifiedOfficialDomain?: boolean;
  asOfDate?: string;
}

/** Build scorer inputs from a fresh (in-memory) analysis. */
export function inputsFromAnalysis(analysis: LeadAnalysis, ctx: AnalysisContext): LeadQualificationInputs {
  const source = assessSource(ctx.url, { verifiedOfficialDomain: ctx.verifiedOfficialDomain });
  const domain = registrableDomain(ctx.url);
  const name = ctx.companyName ?? analysis.companyProfile.name;

  const signals = toSignals(
    analysis.evidenceSignals.map((s) => {
      const { date, certainty } = normaliseDate(s.sourceDateText);
      return {
        signalType: s.signalType,
        sourceTier: source.tier,
        confidence: s.confidence,
        independentSignalGroup: s.independentGroupKey ?? domain,
        status: "ACTIVE",
        factOrInference: s.factOrInference,
        sourceUrl: ctx.url ?? null,
        sourceRole: source.role,
        claimText: s.whatItProves ?? s.description ?? s.title,
        eventDate: date,
        dateCertainty: certainty,
      };
    })
  );

  const window = analysis.procurementWindow;
  const deadline = normaliseDate(window.endEstimate).date;

  return {
    engineType: ctx.engineType,
    leadType: ctx.leadType,
    procurementWindow: window.window,
    projectStage: analysis.projectStage.stage,
    opportunitySizeBand: analysis.opportunityEstimate.sizeBand,
    geography: ctx.geography,
    asOfDate: ctx.asOfDate,
    signals,
    chain: analysis.decisionChain.map((m) => ({
      role: m.role,
      personName: m.personName,
      orgName: m.orgName,
      influence: m.influence,
      identified: m.identified,
    })),
    opportunities: analysis.productOpportunities.map((o) => ({
      productCategory: o.productCategory,
      confidence: o.confidence,
      estValueBand: o.estValueBand,
      competitorBrand: o.competitorBrand,
    })),
    historical: analysis.historicalRequirements.map((h) => ({ isRecurring: h.isRecurring, productCategory: h.productCategory })),
    accountProfile: analysis.accountProfile
      ? { accountType: analysis.accountProfile.accountType, repeatPotential: analysis.accountProfile.repeatPotential, demandFrequency: analysis.accountProfile.demandFrequency }
      : null,
    contacts: { hasEmail: ctx.hasEmail, hasPhone: ctx.hasPhone },
    engineData: { ...(analysis.engineData ?? {}), duplicateConfidence: ctx.duplicateConfidence ?? "NONE" },

    entity: {
      name,
      role: inferEntityRole(ctx.pageText, analysis.accountProfile?.accountType),
      isNamedEntity: looksLikeNamedEntity(name, ctx.url),
      certainty: analysis.overallConfidence,
    },
    route: {
      officialPortalUrl: source.role === "OFFICIAL" ? (ctx.url ?? null) : null,
      namedPerson: analysis.decisionChain.find((m) => m.personName)?.personName ?? null,
      verifiedContact: ctx.hasEmail || ctx.hasPhone,
      epcOrContractorRoute: analysis.decisionChain.find((m) => ["EPC", "MAIN_CONTRACTOR", "MEP_CONSULTANT"].includes(m.role))?.orgName ?? null,
      enquiryRoute: analysis.companyProfile.likelyDomain,
      registrationPath: analysis.evidenceSignals.some((s) => s.signalType === "VENDOR_REGISTRATION") ? "Vendor registration route identified" : null,
    },
    action: {
      text: analysis.nextAction,
      isEntitySpecific: isEntitySpecificAction(analysis.nextAction, name),
      owner: null,
      channel: analysis.routeToMarket !== "UNKNOWN" ? analysis.routeToMarket : null,
      dueDate: deadline,
      requiredDocuments: [],
    },
    timing: {
      deadline,
      verifiedExtension: false,
      nextMilestone: window.startEstimate,
    },
    evidence: {
      isProductListingOnly:
        analysis.evidenceSignals.length > 0 &&
        analysis.evidenceSignals.every((s) => ["DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING"].includes(s.signalType)),
      isGenericProjectNews: analysis.productOpportunities.length === 0 && analysis.evidenceSignals.some((s) => s.signalType === "PROJECT_ANNOUNCEMENT"),
      hasOfficialConfirmation: source.role === "OFFICIAL",
      hasProductLevelEvidence: analysis.productOpportunities.some((o) => o.confidence !== "LOW"),
      hasQuantityEvidence: analysis.productOpportunities.some((o) => Boolean(o.estQuantityText)),
      isReconstructed: !ctx.url,
    },
  };
}

/** The persisted-row shape `rescoreLead` reads. Structural, so a Prisma include
 *  satisfies it without importing generated types here. */
export interface PersistedLead {
  engineType: string;
  leadType: string;
  procurementWindow: string;
  projectStage: string;
  opportunitySizeBand: string;
  country: string | null;
  state: string | null;
  email: string | null;
  phone: string | null;
  duplicateConfidence: string;
  engineData: string | null;
  nextAction: string | null;
  routeToMarket: string;
  windowStartEstimate: string | null;
  windowEndEstimate: string | null;
  sourceUrls: string | null;
  evidenceSignals: Parameters<typeof toSignals>[0];
  decisionChain: { role: string; personName: string | null; orgName: string | null; influence: string; identified: boolean }[];
  productOpportunities: { productCategory: string; confidence: string; estValueBand: string; competitorBrand: string | null; estQuantityText: string | null }[];
  historicalRequirements: { isRecurring: boolean; productCategory: string | null }[];
  accountProfile: { accountType: string; repeatPotential: string; demandFrequency: string } | null;
  contacts: { email: string | null; phone: string | null }[];
  company: { name: string; domain: string | null } | null;
}

/** Build scorer inputs from persisted rows. */
export function inputsFromPersisted(lead: PersistedLead, opts?: { asOfDate?: string }): LeadQualificationInputs {
  const sourceUrl: string | null = lead.sourceUrls ? (JSON.parse(lead.sourceUrls)[0] ?? null) : null;
  const source = assessSource(sourceUrl);
  const hasEmail = Boolean(lead.email || lead.contacts.some((c) => c.email));
  const hasPhone = Boolean(lead.phone || lead.contacts.some((c) => c.phone));
  const name = lead.company?.name ?? null;
  const deadline = normaliseDate(lead.windowEndEstimate).date;

  return {
    engineType: lead.engineType,
    leadType: lead.leadType,
    procurementWindow: lead.procurementWindow,
    projectStage: lead.projectStage,
    opportunitySizeBand: lead.opportunitySizeBand,
    geography: lead.leadType === "EXPORT" ? lead.country : lead.state,
    asOfDate: opts?.asOfDate,
    signals: toSignals(lead.evidenceSignals),
    chain: lead.decisionChain,
    opportunities: lead.productOpportunities,
    historical: lead.historicalRequirements,
    accountProfile: lead.accountProfile,
    contacts: { hasEmail, hasPhone },
    engineData: { ...(lead.engineData ? JSON.parse(lead.engineData) : {}), duplicateConfidence: lead.duplicateConfidence },

    entity: {
      name,
      role: inferEntityRole(null, lead.accountProfile?.accountType),
      isNamedEntity: looksLikeNamedEntity(name, sourceUrl),
      certainty: name ? 0.8 : 0.3,
    },
    route: {
      officialPortalUrl: source.role === "OFFICIAL" ? sourceUrl : null,
      namedPerson: lead.decisionChain.find((m) => m.personName)?.personName ?? null,
      verifiedContact: hasEmail || hasPhone,
      epcOrContractorRoute: lead.decisionChain.find((m) => ["EPC", "MAIN_CONTRACTOR", "MEP_CONSULTANT"].includes(m.role))?.orgName ?? null,
      enquiryRoute: lead.company?.domain ?? null,
      registrationPath: lead.evidenceSignals.some((s) => s.signalType === "VENDOR_REGISTRATION") ? "Vendor registration route identified" : null,
    },
    action: {
      text: lead.nextAction,
      isEntitySpecific: isEntitySpecificAction(lead.nextAction, name),
      owner: null,
      channel: lead.routeToMarket !== "UNKNOWN" ? lead.routeToMarket : null,
      dueDate: deadline,
      requiredDocuments: [],
    },
    timing: { deadline, verifiedExtension: false, nextMilestone: lead.windowStartEstimate },
    evidence: {
      isProductListingOnly:
        lead.evidenceSignals.length > 0 &&
        lead.evidenceSignals.every((s) => ["DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING"].includes(s.signalType)),
      isGenericProjectNews: lead.productOpportunities.length === 0 && lead.evidenceSignals.some((s) => s.signalType === "PROJECT_ANNOUNCEMENT"),
      hasOfficialConfirmation: source.role === "OFFICIAL",
      hasProductLevelEvidence: lead.productOpportunities.some((o) => o.confidence !== "LOW"),
      hasQuantityEvidence: lead.productOpportunities.some((o) => Boolean(o.estQuantityText)),
      isReconstructed: !sourceUrl,
    },
  };
}
