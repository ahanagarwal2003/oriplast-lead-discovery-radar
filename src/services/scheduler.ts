// Autonomous discovery scheduler.
//
// A campaign with a recurrence ("WEEKLY" | "MONTHLY") runs itself on an interval
// when /api/cron/tick is hit by an external cron.
//
// What this used to do: call runCampaign() and stop. That spends Tavily, fills
// the Source Review Queue, and leaves every result sitting there until a human
// clicks through them one at a time. A scheduled campaign produced raw search
// results, not leads — so "autonomous discovery" discovered nothing anyone could
// act on, and the verification, official-source recovery, scoring and
// classification the rebuild added never ran on scheduled work at all.
//
// What it does now: carries each due campaign through the whole funnel —
// discover, extract, verify, recover and match official sources, deduplicate,
// construct the route, persist evidence, score, classify, queue — and reports
// where each result stopped.
//
// Spend stays bounded and human-gated in the ways that matter. Every paid call
// still goes through its own reservation and campaign budget; extraction is
// still capped per run; and enrichment (Clay/Apollo/Nimble, the expensive part)
// is NEVER triggered here — it remains an explicit human approval.

import { prisma } from "@/lib/prisma";
import { ENGINES_WITHOUT_WEB_SUPPLY, RECURRENCE_INTERVAL_DAYS, RECURRENCE_VALUES, type LeadEngineType, type Recurrence } from "@/lib/constants";
import { getSettingInt } from "@/lib/settings";
import { runCampaign, extractSource, convertToLead } from "./pipeline";
import { withLock } from "./creditReservation";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function isRecurrence(value: string | null | undefined): value is Recurrence {
  return value != null && (RECURRENCE_VALUES as readonly string[]).includes(value);
}

// Pure: is a recurring campaign due to run at `now`?
//   - non-recurring / invalid recurrence → never due (one-off, manual only)
//   - never run before → due immediately
//   - otherwise → due once the interval has elapsed since lastRunAt
export function isDue(recurrence: string | null, lastRunAt: Date | null, now: Date): boolean {
  if (!isRecurrence(recurrence)) return false;
  if (!lastRunAt) return true;
  const elapsedDays = (now.getTime() - lastRunAt.getTime()) / MS_PER_DAY;
  return elapsedDays >= RECURRENCE_INTERVAL_DAYS[recurrence];
}

// Pure: is `now` inside the campaign's active [startDate, endDate] window?
// A null bound means "open" on that side.
export function withinWindow(startDate: Date | null, endDate: Date | null, now: Date): boolean {
  if (startDate && now.getTime() < startDate.getTime()) return false;
  if (endDate && now.getTime() > endDate.getTime()) return false;
  return true;
}

// The ACTIVE, recurring campaigns whose interval has elapsed and whose
// schedule window contains `now`.
export async function dueCampaigns(now: Date) {
  const campaigns = await prisma.discoveryCampaign.findMany({
    where: { status: "ACTIVE", recurrence: { in: [...RECURRENCE_VALUES] } },
    orderBy: { name: "asc" },
  });
  return campaigns.filter(
    (c) => withinWindow(c.startDate, c.endDate, now) && isDue(c.recurrence, c.lastRunAt, now)
  );
}

/** Where the results of one scheduled run ended up. */
export interface QualificationSummary {
  /** Raw results the discovery stage stored. */
  discovered: number;
  /** Results that cleared prequalification and were worth a page extraction. */
  extracted: number;
  extractionFailed: number;
  /** Results that became scored leads. */
  converted: number;
  conversionFailed: number;
  /** Leads by class, so a run reports what it actually produced. */
  tierA: number;
  tierB: number;
  strategicAccounts: number;
  watchlist: number;
  researchOnly: number;
  rejected: number;
  /** Leads whose class is held down by a liftable cap — the evidence-uplift
   *  queue. These are the ones worth a human's next hour. */
  evidenceUplift: number;
  /** Per-stage diagnostics: why results stopped where they did. */
  notes: string[];
}

function emptySummary(): QualificationSummary {
  return {
    discovered: 0,
    extracted: 0,
    extractionFailed: 0,
    converted: 0,
    conversionFailed: 0,
    tierA: 0,
    tierB: 0,
    strategicAccounts: 0,
    watchlist: 0,
    researchOnly: 0,
    rejected: 0,
    evidenceUplift: 0,
    notes: [],
  };
}

/** Caps lifted by finding better evidence rather than by the lead changing. */
const LIFTABLE_CAPS = ["CAP_AGGREGATOR_UNVERIFIED", "CAP_UNKNOWN_SIGNAL_DATE", "CAP_SINGLE_WEAK_SOURCE", "CAP_NO_ACTION_ROUTE"];

/**
 * Carry one campaign's fresh results through extraction, conversion and
 * classification.
 *
 * Every result is independent: one bad page must not abort the batch, so each
 * failure is recorded and the loop continues. The per-run extraction cap and
 * each provider's budget still apply — when they are exhausted, the remaining
 * results stay in the review queue exactly as before, which is a pause rather
 * than a loss.
 */
export async function qualifyRunResults(runId: string, opts?: { maxResults?: number }): Promise<QualificationSummary> {
  const summary = emptySummary();

  const fresh = await prisma.rawSearchResult.findMany({
    where: { runId, processingStatus: "NEW", prequalified: true },
    orderBy: { preScore: "desc" },
    take: opts?.maxResults ?? 50,
  });
  summary.discovered = fresh.length;
  if (fresh.length === 0) {
    summary.notes.push("No prequalified results to qualify — nothing cleared the discovery filters.");
    return summary;
  }

  for (const raw of fresh) {
    const extraction = await extractSource(raw.id);
    if (!extraction.ok) {
      summary.extractionFailed++;
      summary.notes.push(`Extract failed (${raw.url.slice(0, 60)}): ${extraction.error}`);
      // A budget or cap refusal applies to everything after it too; stopping
      // saves a run's worth of pointless attempts and identical notes.
      if (/budget|cap reached|limit/i.test(extraction.error)) {
        summary.notes.push("Stopping qualification: the extraction budget for this run is exhausted.");
        break;
      }
      continue;
    }
    summary.extracted++;

    // convertToLead is the whole rest of the funnel: analysis, evidence
    // verification, official-source matching, deduplication, route
    // construction, persistence, scoring and classification.
    const conversion = await convertToLead(raw.id);
    if (!conversion.ok) {
      summary.conversionFailed++;
      summary.notes.push(`Convert failed (${raw.url.slice(0, 60)}): ${conversion.error}`);
      continue;
    }
    summary.converted++;

    switch (conversion.leadClass) {
      case "TIER_A_LIVE_OPPORTUNITY":
        summary.tierA++;
        break;
      case "TIER_B_QUALIFIED_OPPORTUNITY":
        summary.tierB++;
        break;
      case "STRATEGIC_ACCOUNT_TO_QUALIFY":
        summary.strategicAccounts++;
        break;
      case "WATCHLIST_SIGNAL":
        summary.watchlist++;
        break;
      case "RESEARCH_ONLY":
        summary.researchOnly++;
        break;
      default:
        summary.rejected++;
    }
  }

  // The evidence-uplift queue: leads held down by a cap that better evidence
  // would lift. Queued separately from Tier A/B because the work is different —
  // one is a sales action, the other is a research action.
  const converted = await prisma.discoveredLead.findMany({
    where: { rawResult: { runId } },
    select: { capsApplied: true, leadClass: true },
  });
  for (const lead of converted) {
    if (lead.leadClass === "TIER_A_LIVE_OPPORTUNITY") continue;
    const caps: { code?: string }[] = lead.capsApplied ? JSON.parse(lead.capsApplied) : [];
    if (caps.some((c) => c.code && LIFTABLE_CAPS.includes(c.code))) summary.evidenceUplift++;
  }

  return summary;
}

export type ScheduledRunResult = {
  campaignId: string;
  name: string;
  runId: string;
  ok: boolean;
  resultCount: number;
  error: string | null;
  qualification: QualificationSummary | null;
  /** Set when the campaign was due but deliberately not run. Distinct from a
   *  failure: nothing went wrong and nothing needs fixing. */
  skipped?: string;
};

// Run every due campaign end to end. One failure never aborts the batch.
export async function runDueCampaigns(now: Date, holder = `tick-${now.toISOString()}`) {
  // Mutual exclusion across overlapping ticks. `lastRunAt` is only written when
  // a run FINISHES, so without this two ticks a minute apart both see the same
  // campaign as due and both start it, doubling Tavily spend.
  const result = await withLock("cron:tick", holder, () => runDueCampaignsUnlocked(now, holder));
  if (result === null) {
    return { ok: true as const, ranAt: now.toISOString(), dueCount: 0, ranCount: 0, results: [], skipped: "Another scheduler tick is already running." };
  }
  return result;
}

async function runDueCampaignsUnlocked(now: Date, holder: string) {
  const due = await dueCampaigns(now);
  const results: ScheduledRunResult[] = [];
  const qualifyLimit = await getSettingInt("maxFirecrawlPagesPerCampaign");

  for (const c of due) {
    // Four engines return nothing the indexed web can supply — measured, see
    // ENGINES_WITHOUT_WEB_SUPPLY. Running them unattended buys competitors' own
    // catalogues at ~2 Tavily credits a search. Skipping is announced rather
    // than silent, and per campaign rather than as a total, so a campaign that
    // stopped producing is visible instead of merely absent.
    //
    // `lastRunAt` is deliberately NOT advanced: the campaign stays due, so
    // re-enabling the engine resumes it immediately rather than after an
    // interval of silence.
    const noWebSupply = ENGINES_WITHOUT_WEB_SUPPLY[c.engineType as LeadEngineType];
    if (noWebSupply) {
      results.push({
        campaignId: c.id,
        name: c.name,
        runId: "",
        ok: true,
        resultCount: 0,
        error: null,
        qualification: null,
        skipped: `${c.engineType} is not run on a schedule: ${noWebSupply} Run it by hand if you want to check again.`,
      });
      continue;
    }

    // A second lock per campaign. The tick lock stops two ticks overlapping;
    // this stops a tick colliding with a manual run of the same campaign,
    // which the tick lock knows nothing about.
    const outcome = await withLock(`campaign:${c.id}`, holder, async (): Promise<ScheduledRunResult> => {
      try {
        const r = await runCampaign(c.id);
        if (!r.ok) {
          return { campaignId: c.id, name: c.name, runId: r.runId, ok: false, resultCount: 0, error: r.error ?? "run failed", qualification: null };
        }

        // Discovery is only the first stage. Carrying on through extraction,
        // verification, scoring and classification is what makes a scheduled
        // campaign produce leads rather than a queue of pages.
        const qualification = await qualifyRunResults(r.runId, { maxResults: qualifyLimit });
        if (r.queryNotes?.length) qualification.notes.unshift(...r.queryNotes);

        return {
          campaignId: c.id,
          name: c.name,
          runId: r.runId,
          ok: true,
          resultCount: r.resultCount,
          error: null,
          qualification,
        };
      } catch (e) {
        return {
          campaignId: c.id,
          name: c.name,
          runId: "",
          ok: false,
          resultCount: 0,
          error: e instanceof Error ? e.message : "run threw",
          qualification: null,
        };
      }
    });

    results.push(
      outcome ?? {
        campaignId: c.id,
        name: c.name,
        runId: "",
        ok: false,
        resultCount: 0,
        error: "Campaign is already running (lock held elsewhere).",
        qualification: null,
      }
    );
  }

  const totals = results.reduce(
    (acc, r) => {
      if (!r.qualification) return acc;
      acc.converted += r.qualification.converted;
      acc.tierA += r.qualification.tierA;
      acc.tierB += r.qualification.tierB;
      acc.evidenceUplift += r.qualification.evidenceUplift;
      return acc;
    },
    { converted: 0, tierA: 0, tierB: 0, evidenceUplift: 0 }
  );

  return {
    ok: true as const,
    ranAt: now.toISOString(),
    dueCount: due.length,
    // A skipped campaign carries ok:true because nothing went wrong, so it must
    // be excluded here — counting it as a run would report spend and coverage
    // that never happened.
    ranCount: results.filter((r) => r.ok && !r.skipped).length,
    skippedCount: results.filter((r) => r.skipped).length,
    results,
    // Leading with the business outcome, not the row count. Zero Tier A is a
    // legitimate and common answer; the per-stage notes say where things
    // stopped so it can be read as a finding rather than a failure.
    totals,
  };
}
