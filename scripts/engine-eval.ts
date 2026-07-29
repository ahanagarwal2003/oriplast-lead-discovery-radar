// Retrieval evaluation across every engine.
//
//   npm run eval:engines -- --dry-run          plan and cost, spends nothing
//   npm run eval:engines -- --yes              run it for real
//   npm run eval:engines -- --engines=PVCO,HDPE_MDPE --yes
//   npm run eval:engines -- --cleanup
//
// `scripts/live-eval.ts` answers "is the repaired pipeline correct" on two
// campaigns. This answers a different question, the one the audit's Phase 5
// asks and nothing here could yet report: *which of the fourteen engines
// actually returns live buying events, and where do the rest die?*
//
// Both are needed because they fail differently. Correctness is a property of
// the code and a fixture can prove it. Whether "PLB duct tender West Bengal"
// returns a real telecom procurement is a property of the internet, and only a
// live run can answer it.
//
// What it deliberately does NOT report: precision, recall, or any figure that
// requires knowing whether a lead was genuinely good. That needs human labels
// and there are none. Everything below is supply-side — how much each engine
// finds, how far it survives, what it cost — which is exactly the half that can
// be measured honestly today.

import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/lib/prisma";
import { runCampaign } from "../src/services/pipeline";
import { qualifyRunResults } from "../src/services/scheduler";
import { generateVariantsForCampaign, pickVariantsForRun, substituteRunTimePlaceholders } from "../src/services/queryVariants";
import { getSettingInt } from "../src/lib/settings";
import { scoreLead } from "../src/services/leadScoring";
import { inputsFromPersisted } from "../src/services/qualificationInputs";
import { SCORING_POLICY_VERSION } from "../src/lib/scoringPolicy";
import { LEAD_ENGINE_TYPES, LEAD_ENGINE_LABELS, type LeadEngineType } from "../src/lib/constants";
// The reporting logic lives in a module so it can be tested. Importing this
// script to test it would run it, and running it spends real credit.
import { hostOf, lostAt, parseList, rejectionCause, specFor, tally, type EngineSpec } from "../src/services/engineEvalMetrics";

const TAG = "ENGINE-EVAL";
const OUT = join("reports", "ENGINE_RETRIEVAL_EVAL.md");

/**
 * Per-engine budget. Small on purpose, and multiplied by fourteen.
 *
 * A campaign's `creditBudget` is NOT denominated in provider credits despite the
 * name — `campaignUsage` counts stored `RawSearchResult` rows for Tavily and
 * extracted `SourcePage` rows for Firecrawl. So `tavily: 6` means six stored
 * results, not six credits, and it also clamps `maxResults` (`pipeline.ts:124`
 * takes the lower of the two). They are set equal here so the cap is one number
 * rather than two that silently disagree.
 *
 * Actual provider credits are a different quantity — 2 per advanced Tavily
 * search, 1 per Firecrawl scrape — and are read back from `ConnectorLog` after
 * the run rather than predicted.
 */
const PER_ENGINE_BUDGET = { tavily: 6, firecrawl: 4, llm: 40 };
const MAX_RESULTS = 6;

async function ensureCampaign(spec: EngineSpec) {
  const name = `${TAG} — ${spec.engine}`;
  const data = {
    leadType: spec.leadType,
    engineType: spec.engine,
    geography: spec.geography,
    productCategory: spec.productCategory,
    customerType: spec.customerType,
    maxResults: MAX_RESULTS,
    creditBudget: JSON.stringify(PER_ENGINE_BUDGET),
    status: "ACTIVE",
  };
  const existing = await prisma.discoveryCampaign.findUnique({ where: { name } });
  if (existing) return prisma.discoveryCampaign.update({ where: { id: existing.id }, data });
  return prisma.discoveryCampaign.create({
    data: {
      ...data,
      name,
      queryTemplate: "{productCategory} {geography}",
      notes: "Created by scripts/engine-eval.ts. Safe to delete.",
    },
  });
}

// ------------------------------------------------------------------ measuring

interface Funnel {
  variantsGenerated: number;
  queriesIssued: number;
  rawResults: number;
  duplicatesSkipped: number;
  prequalified: number;
  prequalRejected: number;
  publicSectorSeen: number;
  publicSectorKept: number;
  extracted: number;
  extractionFailed: number;
  converted: number;
  conversionFailed: number;
}

// Diagnostics are counted rather than narrated. A per-engine list of eight
// diagnostic notes is unreadable across fourteen engines; what a decision needs
// is "this one loses everything at prequalification" versus "this one retrieves
// nothing at all", because those call for opposite fixes.

async function measureRun(runId: string, campaignId: string) {
  const raw = await prisma.rawSearchResult.findMany({ where: { runId } });
  const isPublic = (r: (typeof raw)[number]) => r.issuerType === "GOVERNMENT" || r.issuerType === "PSU";

  const leads = await prisma.discoveredLead.findMany({
    where: { rawResult: { runId } },
    include: { company: true, rawResult: true, evidenceSignals: true, decisionChain: true, productOpportunities: true, historicalRequirements: true, accountProfile: true, contacts: { where: { status: { not: "REJECTED" } } } },
  });

  const asOfDate = new Date().toISOString().slice(0, 10);
  const scored = leads.map((lead) => {
    // Rescored from persisted state rather than read off the row, so this run
    // re-proves the round-trip invariant on every engine as a side effect.
    const rescored = scoreLead(inputsFromPersisted(lead, { asOfDate }));
    return {
      entity: lead.company?.name ?? "(unnamed)",
      url: lead.rawResult?.url ?? "",
      storedPriority: lead.overallPriority,
      storedClass: lead.leadClass,
      priority: rescored.overallPriority,
      leadClass: rescored.leadClass,
      stable: lead.overallPriority === rescored.overallPriority && lead.leadClass === rescored.leadClass,
      failedGates: rescored.gates.filter((g) => !g.passed).map((g) => g.code),
      caps: rescored.caps.map((c) => c.code),
      evidenceRoles: lead.evidenceSignals.map((e) => e.sourceRole),
    };
  });

  const matches = await prisma.officialSourceMatch.findMany({ where: { lead: { rawResult: { runId } } } });
  const reservations = await prisma.creditReservation.findMany({ where: { campaignId } });

  return {
    raw: {
      count: raw.length,
      prequalified: raw.filter((r) => r.prequalified).length,
      publicSectorSeen: raw.filter(isPublic).length,
      publicSectorKept: raw.filter((r) => isPublic(r) && r.prequalified).length,
      /** Why prequalification said no — the reason that CAUSED it, which is not
       *  the first one in the log. See `rejectionCause`. */
      rejectionReasons: tally(raw.filter((r) => !r.prequalified).map((r) => rejectionCause(parseList(r.prequalReasons)))),
      sourceTiers: tally(raw.map((r) => `Tier ${r.sourceTier}`)),
      issuerTypes: tally(raw.map((r) => r.issuerType)),
      hosts: tally(raw.map((r) => hostOf(r.url))),
    },
    scored,
    /** Which gate blocks this engine most often — the single most actionable
     *  number here, because it names what evidence the engine cannot find. */
    gateFailures: tally(scored.flatMap((s) => s.failedGates)),
    caps: tally(scored.flatMap((s) => s.caps)),
    evidenceRoles: tally(scored.flatMap((s) => s.evidenceRoles)),
    officialMatches: { considered: matches.length, accepted: matches.filter((m) => m.accepted).length },
    reservations: tally(reservations.filter((r) => r.status !== "RELEASED").map((r) => r.tool)),
  };
}

type Measured = Awaited<ReturnType<typeof measureRun>>;

interface EngineResult {
  spec: EngineSpec;
  campaignId: string;
  funnel: Funnel;
  measured: Measured | null;
  queries: string[];
  queryNotes: string[];
  seconds: number;
  llmUsd: number;
  providerCredits: { tool: string; credits: number }[];
  error?: string;
}

// ------------------------------------------------------------- report only

/**
 * Rebuild the report from what the last run persisted, spending nothing.
 *
 * The point is that improving how the report READS must never cost another
 * fourteen live campaigns. Everything here comes out of the database, so the
 * renderer can be changed and re-run freely.
 *
 * Cost is recovered from the evaluation's own time window rather than dropped:
 * `ConnectorLog` carries no campaign, but `DiscoveryRun` is timestamped, so the
 * span from the first run's start to the last one's end bounds the spend. It is
 * an upper bound — anything else that called a provider in that window lands in
 * it too — and the report says so rather than presenting it as exact.
 *
 * Per-engine wall-clock time genuinely cannot be recovered and reads as zero.
 * Extraction and conversion counts can, from `SourcePage` status and the leads.
 */
async function reportOnly(specs: EngineSpec[]) {
  const results: EngineResult[] = [];

  for (const spec of specs) {
    const campaign = await prisma.discoveryCampaign.findUnique({ where: { name: `${TAG} — ${spec.engine}` } });
    if (!campaign) continue;
    const run = await prisma.discoveryRun.findFirst({ where: { campaignId: campaign.id }, orderBy: { startedAt: "desc" } });
    if (!run) continue;

    const measured = await measureRun(run.id, campaign.id);
    const [pagesExtracted, pagesFailed, queries] = await Promise.all([
      prisma.sourcePage.count({ where: { status: "EXTRACTED", rawResult: { runId: run.id } } }),
      prisma.sourcePage.count({ where: { status: { not: "EXTRACTED" }, rawResult: { runId: run.id } } }),
      prisma.rawSearchResult.findMany({ where: { runId: run.id }, select: { query: true }, distinct: ["query"] }),
    ]);

    results.push({
      spec,
      campaignId: campaign.id,
      funnel: {
        variantsGenerated: await prisma.campaignQueryVariant.count({ where: { campaignId: campaign.id } }),
        queriesIssued: queries.length,
        rawResults: measured.raw.count,
        duplicatesSkipped: 0, // Counted in memory during the run; not persisted.
        prequalified: measured.raw.prequalified,
        prequalRejected: measured.raw.count - measured.raw.prequalified,
        publicSectorSeen: measured.raw.publicSectorSeen,
        publicSectorKept: measured.raw.publicSectorKept,
        extracted: pagesExtracted,
        extractionFailed: pagesFailed,
        converted: measured.scored.length,
        conversionFailed: Math.max(0, pagesExtracted - measured.scored.length),
      },
      measured,
      queries: queries.map((q) => q.query),
      queryNotes: [],
      seconds: 0,
      llmUsd: 0,
      providerCredits: [],
    });
  }

  // Bound the spend by the evaluation's own window. Attributed to the first
  // engine so the aggregate totals are right; per-engine cost was never shown.
  //
  // The window must not end at the last run's `finishedAt`: a DiscoveryRun closes
  // when discovery does, and extraction and analysis — the Firecrawl and Claude
  // spend — happen after that. Ending there under-counted them by a quarter. The
  // last page extracted is the real edge.
  const runs = await prisma.discoveryRun.aggregate({
    where: { campaign: { name: { contains: TAG } } },
    _min: { startedAt: true },
    _max: { finishedAt: true },
  });
  const lastPage = await prisma.sourcePage.aggregate({
    where: { rawResult: { run: { campaign: { name: { contains: TAG } } } } },
    _max: { extractedAt: true },
  });
  if (results.length && runs._min.startedAt) {
    const candidates = [runs._max.finishedAt, lastPage._max.extractedAt].filter((d): d is Date => d instanceof Date);
    const end = candidates.length ? new Date(Math.max(...candidates.map((d) => d.getTime()))) : new Date();
    const spend = await spendBetween(runs._min.startedAt, end);
    results[0].llmUsd = spend.llmUsd;
    results[0].providerCredits = spend.providerCredits;
  }

  mkdirSync("reports", { recursive: true });
  writeFileSync(OUT, renderReport({ startedAt: new Date(), seconds: 0, results, recovered: true }));
  console.log(`Rebuilt ${OUT} from ${results.length} persisted run(s). No credit spent.`);
  await prisma.$disconnect();
}

// ---------------------------------------------------------------- the run

async function runEngine(spec: EngineSpec): Promise<EngineResult> {
  const startedAt = new Date();
  const campaign = await ensureCampaign(spec);
  process.stdout.write(`  ${spec.engine.padEnd(18)} `);

  const variants = await generateVariantsForCampaign(campaign.id);
  const empty: Funnel = {
    variantsGenerated: variants.count,
    queriesIssued: 0,
    rawResults: 0,
    duplicatesSkipped: 0,
    prequalified: 0,
    prequalRejected: 0,
    publicSectorSeen: 0,
    publicSectorKept: 0,
    extracted: 0,
    extractionFailed: 0,
    converted: 0,
    conversionFailed: 0,
  };
  const base = { spec, campaignId: campaign.id, queries: [] as string[], queryNotes: [] as string[] };

  const run = await runCampaign(campaign.id);
  if (!run.ok) {
    console.log(`discovery failed: ${run.error}`);
    return { ...base, funnel: empty, measured: null, seconds: secondsSince(startedAt), llmUsd: 0, providerCredits: [], error: run.error };
  }

  const issued = await prisma.rawSearchResult.findMany({ where: { runId: run.runId }, select: { query: true }, distinct: ["query"] });
  const qualification = await qualifyRunResults(run.runId, { maxResults: PER_ENGINE_BUDGET.firecrawl });
  const measured = await measureRun(run.runId, campaign.id);
  const spend = await spendSince(startedAt);

  const funnel: Funnel = {
    variantsGenerated: variants.count,
    queriesIssued: run.queriesRun,
    rawResults: measured.raw.count,
    duplicatesSkipped: run.skippedDuplicates,
    prequalified: measured.raw.prequalified,
    prequalRejected: measured.raw.count - measured.raw.prequalified,
    publicSectorSeen: measured.raw.publicSectorSeen,
    publicSectorKept: measured.raw.publicSectorKept,
    extracted: qualification.extracted,
    extractionFailed: qualification.extractionFailed,
    converted: qualification.converted,
    conversionFailed: qualification.conversionFailed,
  };

  console.log(
    `${funnel.rawResults} raw → ${funnel.prequalified} prequal → ${funnel.extracted} extracted → ${funnel.converted} scored` +
      `  (A${countClass(measured, "TIER_A_LIVE_OPPORTUNITY")} B${countClass(measured, "TIER_B_QUALIFIED_OPPORTUNITY")}, ${secondsSince(startedAt)}s)`
  );

  return {
    ...base,
    funnel,
    measured,
    queries: issued.map((q) => q.query),
    queryNotes: run.queryNotes ?? [],
    seconds: secondsSince(startedAt),
    llmUsd: spend.llmUsd,
    providerCredits: spend.providerCredits,
  };
}

function countClass(m: Measured | null, cls: string): number {
  return m?.scored.filter((s) => s.leadClass === cls).length ?? 0;
}

function secondsSince(d: Date): number {
  return Math.round((Date.now() - d.getTime()) / 1000);
}

/**
 * Two different units, never added.
 *
 * `ConnectorLog.creditCost` holds real dollars for the LLM, computed from token
 * usage, but provider CREDITS for Tavily (2 per advanced search) and Firecrawl
 * (1 per scrape). Summing the column produces a confident-looking dollar figure
 * that is mostly credit counts — a mistake made once already in this project's
 * reporting, so the split is enforced here rather than left to the renderer.
 */
async function spendBetween(from: Date, to: Date) {
  const rows = await prisma.connectorLog.groupBy({
    by: ["tool"],
    where: { createdAt: { gte: from, lte: to } },
    _sum: { creditCost: true },
    _count: { _all: true },
  });
  return {
    llmUsd: rows.filter((r) => r.tool === "LLM").reduce((t, r) => t + (r._sum.creditCost ?? 0), 0),
    providerCredits: rows.filter((r) => r.tool !== "LLM").map((r) => ({ tool: r.tool, credits: r._sum.creditCost ?? 0 })),
  };
}

const spendSince = (since: Date) => spendBetween(since, new Date());

// ---------------------------------------------------------------- dry run

/**
 * Plan the run without spending anything.
 *
 * Query composition is deterministic, so the exact queries every engine would
 * issue can be shown for free. That is worth more than the cost estimate: a bad
 * query is visible here, before any credit is committed.
 */
async function dryRun(specs: EngineSpec[]) {
  console.log(`\nDry run — ${specs.length} engine(s). Nothing is fetched and no credit is spent.\n`);
  const maxVariants = await getSettingInt("maxQueryVariantsPerRun");
  let searches = 0;
  let scrapes = 0;

  for (const spec of specs) {
    const campaign = await ensureCampaign(spec);
    const { count } = await generateVariantsForCampaign(campaign.id);
    // The same picker `runCampaign` uses, in the same order, so what prints here
    // is what would actually be issued rather than a plausible-looking guess.
    const picked = await pickVariantsForRun(campaign.id, maxVariants);

    // Worst case: every picked query runs. In practice the loop stops early once
    // MAX_RESULTS results are stored, so this over-estimates rather than under.
    searches += picked.length;
    scrapes += PER_ENGINE_BUDGET.firecrawl;

    console.log(`${spec.engine} — ${spec.geography}, ${spec.leadType}, stale after ${spec.staleAfterDays}d`);
    console.log(`  ${count} variants generated, ${picked.length} picked for this run`);
    // Substituted, because `{year}` is resolved at run time and printing the
    // stored template would show a query that is never actually issued.
    for (const v of picked) console.log(`    → [${v.variantClass}] ${substituteRunTimePlaceholders(v.query)}`);
    console.log();
  }

  console.log(`Ceiling if every picked query runs and every extraction is spent:`);
  console.log(`  Tavily     ${searches} searches → ${searches * 2} credits (2 per advanced search)`);
  console.log(`  Firecrawl  ${scrapes} scrapes → ${scrapes} credits`);
  console.log(`  Claude     the two-campaign live run cost $0.034; expect well under $1 here`);
  console.log(`\nActual spend will be lower: each engine stops at ${MAX_RESULTS} stored results.`);
  console.log(`Re-run with --yes to spend it. --engines=A,B narrows the set.`);
  await prisma.$disconnect();
}

// ---------------------------------------------------------------- report

function renderReport(d: { startedAt: Date; seconds: number; results: EngineResult[]; recovered?: boolean }): string {
  const r = d.results;
  const withRuns = r.filter((e) => e.measured);
  const allScored = withRuns.flatMap((e) => e.measured!.scored);
  const unstable = allScored.filter((s) => !s.stable);
  const totalLlm = r.reduce((t, e) => t + e.llmUsd, 0);
  const credits = new Map<string, number>();
  for (const e of r) for (const p of e.providerCredits) credits.set(p.tool, (credits.get(p.tool) ?? 0) + p.credits);

  const sum = (f: (e: EngineResult) => number) => r.reduce((t, e) => t + f(e), 0);
  const rawTotal = sum((e) => e.funnel.rawResults);
  const scoredTotal = sum((e) => e.funnel.converted);

  return `# Engine retrieval evaluation — scoring policy ${SCORING_POLICY_VERSION}

${
  d.recovered
    ? `Rebuilt ${d.startedAt.toISOString()} from ${r.length} persisted run(s) — see \`--report-only\`.
Every count is read from the database and cost is recovered from the run window.
Per-engine wall-clock time is the one thing a rebuild cannot know, and reads as
zero. Per-engine budget \`${JSON.stringify(PER_ENGINE_BUDGET)}\`, \`maxResults\` ${MAX_RESULTS}.`
    : `Run ${d.startedAt.toISOString()}, ${d.seconds}s wall clock, ${r.length} engine(s)
against live Tavily, Firecrawl and Claude. Per-engine budget
\`${JSON.stringify(PER_ENGINE_BUDGET)}\`, \`maxResults\` ${MAX_RESULTS}.`
}

## What this measures, and what it does not

Supply, survival and cost per engine: how many results each engine's own
vocabulary retrieves, how far they get through prequalification, extraction and
scoring, which gate stops them, and what it cost.

**No precision or recall figure appears anywhere below.** Both are defined
against human labels and there are none (0 of the 25 confirmed positives the
benchmark requires). A Tier-A count is a count of leads that passed the gates,
which is a statement about the rules, not about whether the lead was any good.
Reporting the first as the second is the substitution this rebuild exists to
stop.

A few queries per engine is also too thin to rank engines with confidence. It is
enough to separate *retrieves nothing* from *retrieves plenty and loses it all*,
which is the distinction that decides what to fix.

${censorNote(d.results)}

## Cross-engine funnel

| Engine | Queries | Raw | Prequal | Extracted | Scored | A | B | Strategic | Watch | Lost at | s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
${r.map(funnelRow).join("\n")}
| **Total** | **${sum((e) => e.funnel.queriesIssued)}** | **${rawTotal}** | **${sum((e) => e.funnel.prequalified)}** | **${sum((e) => e.funnel.extracted)}** | **${scoredTotal}** | **${withRuns.reduce((t, e) => t + countClass(e.measured, "TIER_A_LIVE_OPPORTUNITY"), 0)}** | **${withRuns.reduce((t, e) => t + countClass(e.measured, "TIER_B_QUALIFIED_OPPORTUNITY"), 0)}** | **${withRuns.reduce((t, e) => t + countClass(e.measured, "STRATEGIC_ACCOUNT_TO_QUALIFY"), 0)}** | **${withRuns.reduce((t, e) => t + countClass(e.measured, "WATCHLIST_SIGNAL"), 0)}** | | **${d.seconds}** |

"Lost at" names the stage where the engine lost the largest share of what it had.

## Public-sector routing

| Engine | Public-sector results | Kept through prequalification |
| --- | ---: | ---: |
${r.filter((e) => e.funnel.publicSectorSeen > 0).map((e) => `| ${e.spec.engine} | ${e.funnel.publicSectorSeen} | ${e.funnel.publicSectorKept} |`).join("\n") || "| _none surfaced_ | 0 | 0 |"}

Every public-sector result kept here would have been deleted by the pre-fix
predicate \`v.role === "GOVERNMENT"\`, before tender qualification saw it.

## Round-trip stability

${
  allScored.length === 0
    ? "_No lead reached the database, so the invariant was not exercised here. It is covered by `roundTrip.test.ts` against the production mappers._"
    : unstable.length === 0
      ? `**${allScored.length}/${allScored.length} leads reload with an identical score and class**, across ${withRuns.length} engines and real persisted rows. Every lead in this run was rescored from its stored state rather than read off the row, so this is re-proved per engine rather than asserted once.`
      : `**${unstable.length} of ${allScored.length} drifted on reload** — a P0.2 regression:\n\n${unstable.map((s) => `- ${s.entity}: stored ${s.storedPriority}/${s.storedClass}, reloaded ${s.priority}/${s.leadClass}`).join("\n")}`
}

## Cost

${
  d.recovered
    ? `Recovered from the evaluation's time window — the first run's start to the last
page extracted. \`ConnectorLog\` carries no campaign, so this is **approximate in
both directions**: it counts anything else that called a provider inside that
window, and misses any of this evaluation's own calls that fell outside it. The
figures from the live run were 168 Tavily, 12 Firecrawl and $0.1636.

| Provider | Amount | Unit |
| --- | ---: | --- |
${[...credits.entries()].map(([tool, c]) => `| ${tool} | ${c} | provider credits |`).join("\n") || "| — | 0 | — |"}
| LLM | $${totalLlm.toFixed(4)} | USD |

${scoredTotal > 0 ? `Model cost per scored lead: **$${(totalLlm / scoredTotal).toFixed(4)}**. ` : ""}Tavily and
Firecrawl dollar cost depends on the plan and is not derivable from a credit
count, so it is not asserted. Cost per *verified* opportunity is not computed
either — that needs the human review that has not happened.`
    : `| Provider | Amount | Unit |
| --- | ---: | --- |
${[...credits.entries()].map(([tool, c]) => `| ${tool} | ${c} | provider credits |`).join("\n") || "| — | 0 | — |"}
| LLM | $${totalLlm.toFixed(4)} | USD |

${scoredTotal > 0 ? `Model cost per scored lead: **$${(totalLlm / scoredTotal).toFixed(4)}**. ` : ""}Tavily and
Firecrawl dollar cost depends on the plan and is not derivable from a credit
count, so it is not asserted. Cost per *verified* opportunity is not computed
either — that needs the human review that has not happened.`
}

## Per-engine detail

${r.map(renderEngine).join("\n\n---\n\n")}

## Clean-up

\`npm run eval:engines -- --cleanup\` removes every campaign tagged \`${TAG}\`
and its runs, results, leads, evidence, matches and reservations.
`;
}

/**
 * Say so when the result count is the cap rather than the supply.
 *
 * Every engine here stops at MAX_RESULTS. If they all hit it, the Raw column is
 * censored at that value and says nothing about how much each engine could have
 * found — a reader comparing "6 and 6" would conclude the two engines retrieve
 * equally well, when neither was allowed to finish. The survival rate downstream
 * is still comparable; the volume is not.
 */
function censorNote(results: EngineResult[]): string {
  const ran = results.filter((e) => !e.error);
  const atCap = ran.filter((e) => e.funnel.rawResults >= MAX_RESULTS);
  if (ran.length === 0 || atCap.length === 0) return "";
  if (atCap.length === ran.length) {
    return `**The Raw column is censored.** All ${ran.length} engines hit the ${MAX_RESULTS}-result cap, so that column measures the cap, not the supply — no engine here is short of raw results, and none can be ranked above another on volume. What remains comparable is the *survival rate* through each later stage, which is what the funnel below is for.`;
  }
  return `**${atCap.length} of ${ran.length} engines hit the ${MAX_RESULTS}-result cap** (${atCap.map((e) => e.spec.engine).join(", ")}), so their Raw figure is a floor rather than a count. The engines below the cap genuinely found less.`;
}

function funnelRow(e: EngineResult): string {
  const f = e.funnel;
  const m = e.measured;
  return `| ${e.spec.engine} | ${f.queriesIssued} | ${f.rawResults} | ${f.prequalified} | ${f.extracted} | ${f.converted} | ${countClass(m, "TIER_A_LIVE_OPPORTUNITY")} | ${countClass(m, "TIER_B_QUALIFIED_OPPORTUNITY")} | ${countClass(m, "STRATEGIC_ACCOUNT_TO_QUALIFY")} | ${countClass(m, "WATCHLIST_SIGNAL")} | ${e.error ? `error: ${e.error.slice(0, 40)}` : lostAt(f)} | ${e.seconds} |`;
}

function renderEngine(e: EngineResult): string {
  const m = e.measured;
  const list = (t: { label: string; count: number }[], limit = 6) =>
    t.length ? t.slice(0, limit).map((x) => `\`${x.label}\` ×${x.count}`).join(", ") : "_none_";

  return `### ${e.spec.engine} — ${LEAD_ENGINE_LABELS[e.spec.engine]}

${e.spec.leadType}, ${e.spec.geography}. Product \`${e.spec.productCategory}\`, buyer
\`${e.spec.customerType}\`. Signals go stale after ${e.spec.staleAfterDays} days.
Tier-A-capable source roles: ${e.spec.validSourceRoles.join(", ")}.

${e.error ? `**Discovery failed:** ${e.error}\n` : ""}Queries issued (${e.queries.length}):

${e.queries.map((q) => `- \`${q}\``).join("\n") || "_none_"}
${e.queryNotes.length ? `\nValidator notes:\n\n${e.queryNotes.map((n) => `- ${n}`).join("\n")}\n` : ""}
| Stage | Count |
| --- | ---: |
| Raw results stored | ${e.funnel.rawResults} |
| Duplicates skipped before spend | ${e.funnel.duplicatesSkipped} |
| Passed prequalification | ${e.funnel.prequalified} |
| Rejected at prequalification | ${e.funnel.prequalRejected} |
| Extraction succeeded | ${e.funnel.extracted} |
| Extraction failed | ${e.funnel.extractionFailed} |
| Scored leads | ${e.funnel.converted} |
| Conversion failed | ${e.funnel.conversionFailed} |

${
  m
    ? `**Hosts returned:** ${list(m.raw.hosts, 8)}

**Source tiers:** ${list(m.raw.sourceTiers)}   **Issuers:** ${list(m.raw.issuerTypes)}

**Prequalification rejected for:** ${list(m.raw.rejectionReasons)}

**Gates failed:** ${list(m.gateFailures)}

**Caps applied:** ${list(m.caps)}

**Evidence source roles:** ${list(m.evidenceRoles)}

**Official-source recovery:** ${m.officialMatches.considered} candidate(s) considered, ${m.officialMatches.accepted} accepted.

${
  m.scored.length
    ? `Leads:\n\n${m.scored.map((s) => `- **${s.entity}** — ${s.leadClass} (${s.priority})${s.stable ? "" : " ⚠️ **drifted on reload**"}\n  - ${hostOf(s.url)}\n  - Failed gates: ${s.failedGates.join(", ") || "none"}\n  - Caps: ${s.caps.join(", ") || "none"}`).join("\n")}`
    : "_No lead reached scoring._"
}`
    : "_No run to measure._"
}`;
}

// ---------------------------------------------------------------- entry

function parseEngines(): LeadEngineType[] {
  const arg = process.argv.find((a) => a.startsWith("--engines="));
  if (!arg) return [...LEAD_ENGINE_TYPES];
  const wanted = arg.slice("--engines=".length).split(",").map((s) => s.trim().toUpperCase());
  const unknown = wanted.filter((w) => !(LEAD_ENGINE_TYPES as readonly string[]).includes(w));
  if (unknown.length) {
    console.error(`Unknown engine(s): ${unknown.join(", ")}\nKnown: ${LEAD_ENGINE_TYPES.join(", ")}`);
    process.exit(1);
  }
  return wanted as LeadEngineType[];
}

async function main() {
  const specs = parseEngines().map(specFor);

  if (process.argv.includes("--dry-run")) return dryRun(specs);
  if (process.argv.includes("--report-only")) return reportOnly(specs);

  // Real credit, fourteen engines at once. An explicit --yes is required so the
  // spend is always a decision rather than a side effect of running a script.
  if (!process.argv.includes("--yes")) {
    console.error(
      `This spends real Tavily, Firecrawl and Claude credit across ${specs.length} engine(s):\n` +
        `  up to ${specs.length * PER_ENGINE_BUDGET.tavily} stored results and ${specs.length * PER_ENGINE_BUDGET.firecrawl} extractions.\n\n` +
        `  --dry-run      show the exact queries and the ceiling, spend nothing\n` +
        `  --report-only  rebuild the report from the last run, spend nothing\n` +
        `  --yes          run it\n`
    );
    process.exit(1);
  }

  const startedAt = new Date();
  console.log(`\nEngine retrieval evaluation — ${specs.length} engine(s), budget ${JSON.stringify(PER_ENGINE_BUDGET)} each\n`);

  const results: EngineResult[] = [];
  for (const spec of specs) {
    try {
      results.push(await runEngine(spec));
    } catch (e) {
      // One engine failing must not lose the other thirteen engines' data.
      const message = e instanceof Error ? e.message : String(e);
      console.log(`threw: ${message}`);
      results.push({
        spec,
        campaignId: "",
        funnel: { variantsGenerated: 0, queriesIssued: 0, rawResults: 0, duplicatesSkipped: 0, prequalified: 0, prequalRejected: 0, publicSectorSeen: 0, publicSectorKept: 0, extracted: 0, extractionFailed: 0, converted: 0, conversionFailed: 0 },
        measured: null,
        queries: [],
        queryNotes: [],
        seconds: 0,
        llmUsd: 0,
        providerCredits: [],
        error: message,
      });
    }
  }

  mkdirSync("reports", { recursive: true });
  writeFileSync(OUT, renderReport({ startedAt, seconds: secondsSince(startedAt), results }));
  console.log(`\nWrote ${OUT}`);
  await prisma.$disconnect();
}

async function cleanup() {
  const campaigns = await prisma.discoveryCampaign.findMany({ where: { name: { contains: TAG } } });
  for (const c of campaigns) {
    const runs = await prisma.discoveryRun.findMany({ where: { campaignId: c.id }, select: { id: true } });
    const runIds = runs.map((r) => r.id);
    const leads = await prisma.discoveredLead.findMany({ where: { rawResult: { runId: { in: runIds } } }, select: { id: true } });
    const leadIds = leads.map((l) => l.id);

    await prisma.officialSourceMatch.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.evidenceSignal.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.leadScore.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.decisionChainMember.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.productOpportunity.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.historicalRequirement.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.triggerEvent.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.accountDemandProfile.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.projectStageHistory.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.pilotOpportunity.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.duplicateCandidate.deleteMany({ where: { OR: [{ leadAId: { in: leadIds } }, { leadBId: { in: leadIds } }] } });
    await prisma.contact.deleteMany({ where: { leadId: { in: leadIds } } });
    await prisma.discoveredLead.deleteMany({ where: { id: { in: leadIds } } });
    await prisma.sourcePage.deleteMany({ where: { rawResult: { runId: { in: runIds } } } });
    await prisma.rawSearchResult.deleteMany({ where: { runId: { in: runIds } } });
    await prisma.discoveryRun.deleteMany({ where: { campaignId: c.id } });
    await prisma.campaignQueryVariant.deleteMany({ where: { campaignId: c.id } });
    await prisma.campaignMetric.deleteMany({ where: { campaignId: c.id } });
    await prisma.creditReservation.deleteMany({ where: { campaignId: c.id } });
    await prisma.discoveryCampaign.delete({ where: { id: c.id } });
    console.log(`Removed ${c.name} and ${leadIds.length} lead(s).`);
  }
  await prisma.$disconnect();
}

const entry = process.argv.includes("--cleanup") ? cleanup : main;
entry().catch((e) => {
  console.error(e);
  process.exit(1);
});
