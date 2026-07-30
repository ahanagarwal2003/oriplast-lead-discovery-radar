// Bridge: turn what the pipeline knows about a lead into scorer inputs.
//
// Two entry points — one for a freshly discovered lead (in-memory LeadAnalysis
// plus whatever Stage B and Stage C established), one for a lead being re-scored
// from persisted rows. They MUST agree. Divergence between them is how a lead's
// class used to change on re-analysis with no new evidence.
//
// Three rules keep them honest:
//
//   1. Every field either comes from a shared derivation helper below, or is
//      read from a column that `qualificationColumns()` wrote. Nothing is
//      computed one way here and a different way there.
//   2. Evidence crosses the boundary only through `evidenceMapper`, so the
//      signals scored before persistence are built from the exact rows that are
//      about to be written.
//   3. Callers do not patch the result afterwards. Stage B/C findings arrive as
//      context, because a post-hoc `{...inputs, route: {...}}` splice at the
//      call site is a divergence the re-score path cannot reproduce.

import { assessSource, registrableDomain, type SourceRole } from "@/lib/constants";
import type { LeadQualificationInputs, ScoringSignal, EntityRole } from "./leadScoring";
import type { LeadAnalysis } from "./llmInference";
import {
  normaliseDate,
  toEvidenceCreateInput,
  toScoringSignal,
  toScoringSignals,
  type AssertedEvidence,
  type EvidenceCreateInput,
  type EvidenceSourceContext,
  type PersistedEvidenceRow,
} from "./evidenceMapper";

export { normaliseDate, toScoringSignal, toScoringSignals };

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

// -------------------------------------------------------- shared derivations
//
// Both entry points call these. If a rule needs changing it changes in one
// place, and the round-trip test proves both paths moved together.

const LISTING_SIGNAL_TYPES = ["DISTRIBUTOR_PRODUCT_LISTING", "COMPETITOR_BRAND_LISTING"];

function deriveEvidenceFlags(params: {
  signals: { signalType: string }[];
  opportunities: { confidence: string; estQuantityText?: string | null }[];
  officialConfirmed: boolean;
  isReconstructed: boolean;
}): NonNullable<LeadQualificationInputs["evidence"]> {
  const { signals, opportunities } = params;
  return {
    isProductListingOnly: signals.length > 0 && signals.every((s) => LISTING_SIGNAL_TYPES.includes(s.signalType)),
    isGenericProjectNews: opportunities.length === 0 && signals.some((s) => s.signalType === "PROJECT_ANNOUNCEMENT"),
    hasOfficialConfirmation: params.officialConfirmed,
    hasProductLevelEvidence: opportunities.some((o) => o.confidence !== "LOW"),
    hasQuantityEvidence: opportunities.some((o) => Boolean(o.estQuantityText)),
    isReconstructed: params.isReconstructed,
  };
}

/** What Stage C established about how to approach this lead. */
export interface RouteFacts {
  type: string | null;
  portalUrl: string | null;
  epcRoute: string | null;
  registrationPath: string | null;
  enquiryRoute: string | null;
  actionText: string | null;
  actionOwner: string | null;
  actionChannel: string | null;
  requiredDocuments: string[];
}

/**
 * Fill in the route facts that are derivable from the source rather than from
 * Stage C, on BOTH paths.
 *
 * These fallbacks used to live only in `inputsFromPersisted`, which made them a
 * round-trip bug: Stage C returns `portalUrl` for a DIRECT_BID route and null
 * for a PROJECT_QUOTATION one, so a tender PDF on a .gov.in host stored null and
 * then reloaded with the source URL — five actionability points that appeared
 * out of nowhere on re-score. The live run caught it on two leads (49→51,
 * 24→25).
 *
 * The fallbacks themselves are right: a source that IS an official portal is a
 * route whatever route type Stage C settled on. They just have to be applied
 * before the value is stored, not after it is read.
 */
function withRouteFallbacks(
  facts: RouteFacts,
  ctx: { sourceUrl: string | null; sourceRole: SourceRole; hasVendorRegistrationSignal: boolean; companyDomain: string | null }
): RouteFacts {
  return {
    ...facts,
    portalUrl: facts.portalUrl ?? (ctx.sourceRole === "OFFICIAL" ? ctx.sourceUrl : null),
    registrationPath: facts.registrationPath ?? (ctx.hasVendorRegistrationSignal ? "Vendor registration route identified" : null),
    enquiryRoute: facts.enquiryRoute ?? ctx.companyDomain,
  };
}

function deriveRouteAndAction(params: {
  facts: RouteFacts;
  entityName: string | null;
  chain: { role: string; personName: string | null; orgName: string | null }[];
  hasEmail: boolean;
  hasPhone: boolean;
  deadline: string | null;
  actionIsEntitySpecific: boolean | null;
}): Pick<LeadQualificationInputs, "route" | "action"> {
  const { facts, chain } = params;
  const namedPerson = chain.find((m) => m.personName)?.personName ?? null;

  // A route type of NONE means Stage C could not find a path; the generated
  // "next research step" text must not clear the concrete-action gate however
  // many tender words it happens to contain.
  const specific =
    params.actionIsEntitySpecific ??
    (facts.type !== "NONE" && isEntitySpecificAction(facts.actionText, params.entityName));

  return {
    route: {
      officialPortalUrl: facts.portalUrl,
      namedPerson,
      verifiedContact: params.hasEmail || params.hasPhone,
      epcOrContractorRoute:
        facts.epcRoute ?? chain.find((m) => ["EPC", "MAIN_CONTRACTOR", "MEP_CONSULTANT"].includes(m.role))?.orgName ?? null,
      enquiryRoute: facts.enquiryRoute,
      registrationPath: facts.registrationPath,
    },
    action: {
      text: facts.actionText,
      isEntitySpecific: specific,
      owner: facts.actionOwner,
      channel: facts.actionChannel,
      dueDate: params.deadline,
      requiredDocuments: facts.requiredDocuments,
    },
  };
}

// ------------------------------------------------------------- fresh analysis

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
  /** True only when an official source was MATCHED to this event. Never true
   *  merely because an official-looking domain appeared in search results. */
  officialMatchAccepted?: boolean;
  /** Stage C's constructed route. Absent for callers that score before it runs. */
  salesRoute?: RouteFacts;
  /** Extra evidence Stage B recovered — a matched official source arrives here
   *  as a real signal, not as a boolean. */
  extraEvidence?: { evidence: AssertedEvidence; source: EvidenceSourceContext }[];
  timingVerifiedExtension?: boolean;
  /** ISO date the source was fetched. Defaults to `asOfDate`, then today. */
  accessedDate?: string;
  asOfDate?: string;
  extractedBy?: "LLM" | "RULES" | "MANUAL";
}

function today(ctx: { asOfDate?: string }): string {
  return ctx.asOfDate ?? new Date().toISOString().slice(0, 10);
}

/**
 * The evidence rows a fresh analysis will produce, before they are written.
 *
 * Conversion scores from these and then persists these — one derivation, so the
 * returned score and the stored score cannot disagree.
 */
export function evidenceRowsFromAnalysis(analysis: LeadAnalysis, ctx: AnalysisContext, leadId = ""): EvidenceCreateInput[] {
  const source: EvidenceSourceContext = {
    sourceUrl: ctx.url ?? null,
    verifiedOfficialDomain: ctx.verifiedOfficialDomain,
    accessedDate: ctx.accessedDate ?? today(ctx),
    extractedBy: ctx.extractedBy ?? "LLM",
  };
  const rows = analysis.evidenceSignals.map((s) => toEvidenceCreateInput(leadId, s, source));
  for (const extra of ctx.extraEvidence ?? []) {
    rows.push(toEvidenceCreateInput(leadId, extra.evidence, extra.source));
  }
  return rows;
}

function defaultRouteFacts(analysis: LeadAnalysis): RouteFacts {
  return {
    type: null,
    portalUrl: null,
    epcRoute: null,
    registrationPath: null,
    enquiryRoute: analysis.companyProfile.likelyDomain,
    actionText: analysis.nextAction,
    actionOwner: null,
    actionChannel: analysis.routeToMarket !== "UNKNOWN" ? analysis.routeToMarket : null,
    requiredDocuments: [],
  };
}

/** Build scorer inputs from a fresh (in-memory) analysis plus Stage B/C facts. */
export function inputsFromAnalysis(analysis: LeadAnalysis, ctx: AnalysisContext): LeadQualificationInputs {
  const source = assessSource(ctx.url, { verifiedOfficialDomain: ctx.verifiedOfficialDomain });
  const name = ctx.companyName ?? analysis.companyProfile.name;

  const rows = evidenceRowsFromAnalysis(analysis, ctx);
  const signals: ScoringSignal[] = rows.map(toScoringSignal);

  const window = analysis.procurementWindow;
  const deadline = normaliseDate(window.endEstimate).date;
  const officialConfirmed = Boolean(ctx.officialMatchAccepted) || source.role === "OFFICIAL";

  const routeFacts = withRouteFallbacks(ctx.salesRoute ?? defaultRouteFacts(analysis), {
    sourceUrl: ctx.url ?? null,
    sourceRole: source.role,
    hasVendorRegistrationSignal: analysis.evidenceSignals.some((s) => s.signalType === "VENDOR_REGISTRATION"),
    companyDomain: analysis.companyProfile.likelyDomain,
  });
  const chain = analysis.decisionChain.map((m) => ({
    role: m.role,
    personName: m.personName,
    orgName: m.orgName,
    influence: m.influence,
    identified: m.identified,
  }));

  const { route, action } = deriveRouteAndAction({
    facts: routeFacts,
    entityName: name,
    chain,
    hasEmail: ctx.hasEmail,
    hasPhone: ctx.hasPhone,
    deadline,
    actionIsEntitySpecific: null,
  });

  const opportunities = analysis.productOpportunities.map((o) => ({
    productCategory: o.productCategory,
    confidence: o.confidence,
    estValueBand: o.estValueBand,
    competitorBrand: o.competitorBrand,
    estQuantityText: o.estQuantityText,
  }));

  return {
    engineType: ctx.engineType,
    leadType: ctx.leadType,
    procurementWindow: window.window,
    projectStage: analysis.projectStage.stage,
    opportunitySizeBand: analysis.opportunityEstimate.sizeBand,
    geography: ctx.geography,
    asOfDate: ctx.asOfDate,
    signals,
    chain,
    opportunities,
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
    route,
    action,
    timing: {
      deadline,
      verifiedExtension: Boolean(ctx.timingVerifiedExtension),
      nextMilestone: window.startEstimate,
    },
    evidence: deriveEvidenceFlags({
      signals,
      opportunities,
      officialConfirmed,
      isReconstructed: !ctx.url,
    }),
  };
}

// ------------------------------------------------------------------ persisted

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
  overallConfidence: number;

  // v4 qualification columns.
  entityRole: string | null;
  entityCertainty: number | null;
  isReconstructed: boolean | null;
  verifiedOfficialDomain: boolean;
  hasOfficialConfirmation: boolean;
  salesRouteType: string | null;
  officialPortalUrl: string | null;
  epcRoute: string | null;
  registrationPath: string | null;
  enquiryRoute: string | null;
  actionOwner: string | null;
  actionChannel: string | null;
  actionDueDate: string | null;
  actionRequiredDocuments: string | null;
  actionIsEntitySpecific: boolean | null;
  timingVerifiedExtension: boolean;

  evidenceSignals: PersistedEvidenceRow[];
  decisionChain: { role: string; personName: string | null; orgName: string | null; influence: string; identified: boolean }[];
  productOpportunities: { productCategory: string; confidence: string; estValueBand: string; competitorBrand: string | null; estQuantityText: string | null }[];
  historicalRequirements: { isRecurring: boolean; productCategory: string | null }[];
  accountProfile: { accountType: string; repeatPotential: string; demandFrequency: string } | null;
  contacts: { email: string | null; phone: string | null }[];
  company: { name: string; domain: string | null } | null;
}

function parseJsonArray(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

/** Build scorer inputs from persisted rows. */
export function inputsFromPersisted(lead: PersistedLead, opts?: { asOfDate?: string }): LeadQualificationInputs {
  const sourceUrl: string | null = lead.sourceUrls ? (JSON.parse(lead.sourceUrls)[0] ?? null) : null;
  const source = assessSource(sourceUrl, { verifiedOfficialDomain: lead.verifiedOfficialDomain });
  const hasEmail = Boolean(lead.email || lead.contacts.some((c) => c.email));
  const hasPhone = Boolean(lead.phone || lead.contacts.some((c) => c.phone));
  const name = lead.company?.name ?? null;
  const deadline = normaliseDate(lead.windowEndEstimate).date;
  const signals = toScoringSignals(lead.evidenceSignals);

  const chain = lead.decisionChain;
  // The same fallbacks the fresh path applies, so a lead written under v4 finds
  // its columns already resolved and this is a no-op — while a row written
  // before the migration still derives what it can.
  const routeFacts = withRouteFallbacks(
    {
      type: lead.salesRouteType,
      portalUrl: lead.officialPortalUrl,
      epcRoute: lead.epcRoute,
      registrationPath: lead.registrationPath,
      enquiryRoute: lead.enquiryRoute,
      actionText: lead.nextAction,
      actionOwner: lead.actionOwner,
      actionChannel: lead.actionChannel ?? (lead.routeToMarket !== "UNKNOWN" ? lead.routeToMarket : null),
      requiredDocuments: parseJsonArray(lead.actionRequiredDocuments),
    },
    {
      sourceUrl,
      sourceRole: source.role,
      hasVendorRegistrationSignal: lead.evidenceSignals.some((s) => s.signalType === "VENDOR_REGISTRATION"),
      companyDomain: lead.company?.domain ?? null,
    }
  );

  const { route, action } = deriveRouteAndAction({
    facts: routeFacts,
    entityName: name,
    chain,
    hasEmail,
    hasPhone,
    // A stored due date wins; a lead written before this migration falls back to
    // the window's end, which is what the fresh path derives too.
    deadline: lead.actionDueDate ?? deadline,
    actionIsEntitySpecific: lead.actionIsEntitySpecific,
  });

  return {
    engineType: lead.engineType,
    leadType: lead.leadType,
    procurementWindow: lead.procurementWindow,
    projectStage: lead.projectStage,
    opportunitySizeBand: lead.opportunitySizeBand,
    geography: lead.leadType === "EXPORT" ? lead.country : lead.state,
    asOfDate: opts?.asOfDate,
    signals,
    chain,
    opportunities: lead.productOpportunities,
    historical: lead.historicalRequirements,
    accountProfile: lead.accountProfile,
    contacts: { hasEmail, hasPhone },
    engineData: { ...(lead.engineData ? JSON.parse(lead.engineData) : {}), duplicateConfidence: lead.duplicateConfidence },

    entity: {
      name,
      role: (lead.entityRole as EntityRole | null) ?? inferEntityRole(null, lead.accountProfile?.accountType),
      isNamedEntity: looksLikeNamedEntity(name, sourceUrl),
      certainty: lead.entityCertainty ?? (name ? 0.8 : 0.3),
    },
    route,
    action,
    timing: { deadline, verifiedExtension: lead.timingVerifiedExtension, nextMilestone: lead.windowStartEstimate },
    evidence: deriveEvidenceFlags({
      signals,
      opportunities: lead.productOpportunities,
      officialConfirmed: lead.hasOfficialConfirmation || source.role === "OFFICIAL",
      isReconstructed: lead.isReconstructed ?? !sourceUrl,
    }),
  };
}

// ----------------------------------------------------------------- persistence

/**
 * The DiscoveredLead columns that carry qualification inputs forward.
 *
 * Written by every path that scores a lead, so the next re-score reads back the
 * values that produced the stored score rather than re-deriving a different set.
 * This function is what makes `inputsFromPersisted` able to agree with
 * `inputsFromAnalysis`.
 */
export function qualificationColumns(inputs: LeadQualificationInputs, extra?: { salesRouteType?: string | null; verifiedOfficialDomain?: boolean }) {
  return {
    entityRole: inputs.entity?.role ?? "UNKNOWN",
    entityCertainty: inputs.entity?.certainty ?? null,
    isReconstructed: inputs.evidence?.isReconstructed ?? null,
    verifiedOfficialDomain: Boolean(extra?.verifiedOfficialDomain),
    hasOfficialConfirmation: Boolean(inputs.evidence?.hasOfficialConfirmation),
    salesRouteType: extra?.salesRouteType ?? null,
    officialPortalUrl: inputs.route?.officialPortalUrl ?? null,
    epcRoute: inputs.route?.epcOrContractorRoute ?? null,
    registrationPath: inputs.route?.registrationPath ?? null,
    enquiryRoute: inputs.route?.enquiryRoute ?? null,
    actionOwner: inputs.action?.owner ?? null,
    actionChannel: inputs.action?.channel ?? null,
    actionDueDate: inputs.action?.dueDate ?? null,
    actionRequiredDocuments: JSON.stringify(inputs.action?.requiredDocuments ?? []),
    actionIsEntitySpecific: inputs.action?.isEntitySpecific ?? null,
    timingVerifiedExtension: Boolean(inputs.timing?.verifiedExtension),
  };
}

export type { SourceRole };
