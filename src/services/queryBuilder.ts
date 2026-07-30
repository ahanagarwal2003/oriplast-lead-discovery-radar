// Discovery query construction from signal-pack vocabulary.
//
// The gap this closes: signalPacks.ts holds every engine's real trade
// vocabulary — product aliases, standards, high-intent phrases, buyer personas,
// negative terms — but nothing in the discovery path ever read it. Queries came
// from the one-line `variantTemplates` in engines.ts, and `negativeQuerySuffix()`
// was never called from anywhere. So the richest asset in the repo was absent
// from the one step that decides what gets found.
//
// Measured consequence on the last 291 discovered results: 78% unknown-domain
// regional news, 9% official. Queries like
//   "Odisha construction contract awarded EPC project crore"
// name no product, no standard and exclude nothing.
//
// A query here is COMPOSED per variant class from the pack, so one campaign
// covers "PVC-O", "O-PVC" and "oriented PVC" rather than a single spelling, and
// every query carries its engine's exclusions.

import { signalPack, negativeQuerySuffix, type SignalPack } from "@/lib/signalPacks";
import { discoveryModeFor, type QueryVariantClass } from "@/lib/constants";
import { engineConfig } from "@/lib/engines";

export interface BuiltQuery {
  variantClass: QueryVariantClass;
  /** Position within the class, so several queries per class can be stored and
   *  their yield tracked separately. */
  slot: number;
  query: string;
  /** Which pack fields produced it — shown in the research trace. */
  basis: string;
}

/** How many queries a single (class × geography) may produce. */
const MAX_SLOTS_PER_CLASS = 3;

/** Trim to something a search engine handles well; overlong queries lose recall. */
const MAX_QUERY_CHARS = 220;

/**
 * A state name alone does not bind the search to India.
 * "Assam drilling contractor awarded tubewell 2026" returned Halliburton in
 * Greenland and Chevron in Malaysia; "Odisha fibre rollout contract awarded"
 * returned Zimbabwe and a Chennai-Singapore subsea cable. Naming the country
 * anchors the result set to the market Ori-Plast can actually serve.
 */
const DOMESTIC_ANCHOR = "India";

function clean(parts: (string | null | undefined)[]): string {
  return parts
    .filter((p): p is string => Boolean(p && p.trim()))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Take up to `n` items starting at `offset`, wrapping — so slots rotate through
 *  the vocabulary instead of every slot reusing the first alias. */
function pick<T>(list: readonly T[], offset: number, n = 1): T[] {
  if (list.length === 0) return [];
  return Array.from({ length: Math.min(n, list.length) }, (_, i) => list[(offset + i) % list.length]);
}

/**
 * A recipe composes one query for a class, given the pack, geography and slot.
 * Returning null means the class does not apply to this engine — a dealer-brand
 * query makes no sense for an EPC award hunt, and emitting one anyway is how the
 * old templates wasted search budget.
 */
type Recipe = (pack: SignalPack, geography: string, slot: number) => { query: string; basis: string } | null;

const RECIPES: Partial<Record<QueryVariantClass, Recipe>> = {
  // Someone has just won work — the fastest-converting signal there is.
  CONTRACTOR_AWARD: (pack, geo, slot) => {
    const phrase = pick(pack.highIntentPhrases.filter((p) => /award|won|wins|bags|order|contract|loa/i.test(p)), slot)[0]
      ?? pick(pack.highIntentPhrases, slot)[0];
    if (!phrase) return null;
    // Anchor the award to this engine's scope. "bags order worth crore" alone
    // returns every contract win in the state, most with no piping in them.
    const anchor = pick(pack.applications, slot)[0] ?? pick(pack.productAliases, slot)[0];
    return {
      query: clean([geo, phrase, anchor, "{year}"]),
      basis: `highIntentPhrase: ${phrase}${anchor ? ` + anchor: ${anchor}` : ""}`,
    };
  },

  // A live buying event with a deadline.
  PROCUREMENT: (pack, geo, slot) => {
    const alias = pick(pack.productAliases, slot)[0];
    const application = pick(pack.applications, slot)[0];
    if (!alias) return null;
    return {
      query: clean([geo, alias, application, "tender supply", "{year}"]),
      basis: `productAlias: ${alias}${application ? ` + application: ${application}` : ""}`,
    };
  },

  // Pre-BOQ, where specification can still be influenced.
  CONSULTANT_APPOINTMENT: (pack, geo, slot) => {
    const persona = pick(pack.buyerPersonas.filter((p) => /consultant|design|engineer/i.test(p)), slot)[0];
    const application = pick(pack.applications, slot)[0];
    if (!persona) return null;
    return { query: clean([geo, application, persona, "appointed", "{year}"]), basis: `buyerPersona: ${persona}` };
  },

  // A project reaching the stage where this product is actually bought.
  CONSTRUCTION_PROGRESS: (pack, geo, slot) => {
    const stage = pick(pack.stagePhrases.filter((p) => !/tender|bid|emd|corrigendum/i.test(p)), slot)[0];
    const sector = pick(pack.targetSectors, slot)[0];
    if (!stage) return null;
    return { query: clean([geo, sector, stage, "{year}"]), basis: `stagePhrase: ${stage}` };
  },

  // New capacity, new territory, new network.
  ANNOUNCEMENT: (pack, geo, slot) => {
    const sector = pick(pack.targetSectors, slot)[0];
    const application = pick(pack.applications, slot)[0];
    if (!sector && !application) return null;
    return { query: clean([geo, sector, application, "project announced sanctioned", "{year}"]), basis: `targetSector: ${sector}` };
  },

  APPROVAL: (pack, geo, slot) => {
    const application = pick(pack.applications, slot)[0];
    if (!application) return null;
    return { query: clean([geo, application, "DPR approved administrative approval scheme", "{year}"]), basis: `application: ${application}` };
  },

  // Getting on the approved-make list before the next package.
  VENDOR_REGISTRATION: (pack, geo, slot) => {
    const alias = pick(pack.productAliases, slot)[0];
    const persona = pick(pack.buyerPersonas, slot)[0];
    if (!alias) return null;
    return { query: clean([geo, alias, "approved vendor registration empanelment", persona]), basis: `productAlias: ${alias}` };
  },

  // The channel that resells this product.
  PRODUCT_LISTING: (pack, geo, slot) => {
    const alias = pick(pack.productAliases, slot)[0];
    if (!alias) return null;
    return { query: clean([geo, alias, "dealer distributor stockist"]), basis: `productAlias: ${alias}` };
  },

  // Accounts already carrying a rival — conversion targets.
  DISTRIBUTOR_BRANDS: (pack, geo, slot) => {
    const alias = pick(pack.productAliases, slot)[0];
    if (!alias) return null;
    return {
      query: clean([geo, alias, "dealer brands Supreme Astral Finolex Prince"]),
      basis: `productAlias: ${alias} + competitor brands`,
    };
  },

  MAINTENANCE: (pack, geo, slot) => {
    const application = pick(pack.applications, slot)[0];
    if (!application) return null;
    return { query: clean([geo, application, "replacement rehabilitation retrofit", "{year}"]), basis: `application: ${application}` };
  },

  EXPANSION: (pack, geo, slot) => {
    const sector = pick(pack.targetSectors, slot)[0];
    if (!sector) return null;
    return { query: clean([geo, sector, "expansion new branch capacity", "{year}"]), basis: `targetSector: ${sector}` };
  },

  HIRING: (pack, geo, slot) => {
    const persona = pick(pack.contactPersonas, slot)[0];
    const sector = pick(pack.targetSectors, slot)[0];
    if (!persona) return null;
    return { query: clean([geo, sector, "hiring", persona, "{year}"]), basis: `contactPersona: ${persona}` };
  },

  // Past work proves the account consumes this category.
  HISTORICAL: (pack, geo, slot) => {
    const application = pick(pack.applications, slot)[0];
    if (!application) return null;
    return { query: clean([geo, application, "completed projects portfolio contractor"]), basis: `application: ${application}` };
  },

  ROOFING_MEP: (pack, geo, slot) => {
    const alias = pick(pack.productAliases, slot)[0];
    if (!alias) return null;
    return { query: clean([geo, "MEP package tender", alias, "{year}"]), basis: `productAlias: ${alias}` };
  },
};

/**
 * Build the discovery queries for one engine and geography.
 *
 * Only classes the engine declares in `variantTemplates` are built, so each
 * engine keeps its own shape — a dealer-brand query for an EPC award hunt would
 * just burn budget.
 */
export function buildQueriesForEngine(
  engineType: string,
  geography: string,
  opts?: { classes?: QueryVariantClass[]; maxSlots?: number }
): BuiltQuery[] {
  const pack = signalPack(engineType);
  const config = engineConfig(engineType);
  const negatives = negativeQuerySuffix(engineType);
  const maxSlots = Math.max(1, Math.min(opts?.maxSlots ?? MAX_SLOTS_PER_CLASS, MAX_SLOTS_PER_CLASS));

  const declared = Object.keys(config.variantTemplates) as QueryVariantClass[];
  const classes = opts?.classes?.length ? opts.classes.filter((c) => declared.includes(c)) : declared;

  const out: BuiltQuery[] = [];
  const seen = new Set<string>();

  for (const variantClass of classes) {
    const recipe = RECIPES[variantClass];
    for (let slot = 0; slot < maxSlots; slot++) {
      // No recipe: fall back to the engine's own template rather than dropping
      // the class, so a newly added class still produces something.
      const built = recipe
        ? recipe(pack, geography, slot)
        : slot === 0
          ? { query: (config.variantTemplates[variantClass] ?? "").replace(/\{geography\}/g, geography), basis: "engine template" }
          : null;
      if (!built || !built.query) continue;

      // Lead with the engine's own buying language when the class is hunting an
      // EVENT. The recipes composed from product aliases and applications, and
      // only two of the fourteen touched `highIntentPhrases` — so the packs'
      // most specific vocabulary ("approved make PVC-O", "AMRUT 2.0 package",
      // "rising main procurement") was sitting unused while queries asked for
      // "water supply scheme", which matches status reports and budget
      // documents as readily as tenders. The last live run returned exactly
      // those two things.
      //
      // Target-account classes are left alone: forcing a buying phrase into a
      // distributor search finds the wrong companies and then invites their
      // results to be read as demand.
      const intentLed =
        discoveryModeFor(variantClass) === "OPPORTUNITY" && pack.highIntentPhrases.length
          ? clean([pick(pack.highIntentPhrases, slot)[0], built.query])
          : built.query;

      // Anchor domestic searches to India. Export engines are excluded: their
      // whole purpose is finding buyers outside it.
      const anchor = config.leadType === "EXPORT" ? "" : DOMESTIC_ANCHOR;

      // Everything that must survive the length cap, reserved before anything
      // is trimmed. Slicing the assembled string instead — which is what this
      // did — silently drops whatever sits at the end, and what sits at the end
      // is the anchor and the exclusions. One composed PVCO query came out
      // without its India anchor, which is the defect the anchor exists to fix.
      const suffix = clean([anchor, negatives]);
      const budget = MAX_QUERY_CHARS - suffix.length - 1;
      const body = intentLed.length > budget ? intentLed.slice(0, budget).replace(/\s+\S*$/, "") : intentLed;
      const full = clean([body, suffix]);

      // Rotation can land on the same vocabulary twice when a pack list is
      // short; storing both would pay twice for one search.
      const dedupeKey = full.toLowerCase();
      if (seen.has(dedupeKey)) continue;
      seen.add(dedupeKey);

      out.push({
        variantClass,
        slot,
        query: full,
        basis: intentLed === built.query ? built.basis : `intent: ${pick(pack.highIntentPhrases, slot)[0]} + ${built.basis}`,
      });
    }
  }

  return out;
}

/** Every class that has a composed recipe rather than falling back to a template. */
export function classesWithRecipes(): QueryVariantClass[] {
  return Object.keys(RECIPES) as QueryVariantClass[];
}
