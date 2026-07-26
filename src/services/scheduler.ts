// Autonomous discovery scheduler (v3).
//   A campaign with a recurrence ("WEEKLY" | "MONTHLY") runs itself on an
//   interval when /api/cron/tick is hit by an external cron. This layer ONLY
//   triggers runCampaign() — which spends Tavily and stops at the Source Review
//   Queue. It never calls Firecrawl / Clay / Apollo, so autonomous runs spend
//   no enrichment credit. Everything downstream stays human-gated.

import { prisma } from "@/lib/prisma";
import { RECURRENCE_INTERVAL_DAYS, RECURRENCE_VALUES, type Recurrence } from "@/lib/constants";
import { runCampaign } from "./pipeline";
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

export type ScheduledRunResult = {
  campaignId: string;
  name: string;
  runId: string;
  ok: boolean;
  resultCount: number;
  error: string | null;
};

// Run every due campaign through runCampaign(). One failure never aborts the
// batch. runCampaign already sets lastRunAt + recomputes CampaignMetric, so
// there is no extra bookkeeping here.
export async function runDueCampaigns(now: Date, holder = `tick-${now.toISOString()}`) {
  // Mutual exclusion across overlapping ticks. `lastRunAt` is only written when
  // a run FINISHES, so without this two ticks a minute apart both see the same
  // campaign as due and both start it, doubling Tavily spend.
  const result = await withLock("cron:tick", holder, () => runDueCampaignsUnlocked(now));
  if (result === null) {
    return { ok: true as const, ranAt: now.toISOString(), dueCount: 0, ranCount: 0, results: [], skipped: "Another scheduler tick is already running." };
  }
  return result;
}

async function runDueCampaignsUnlocked(now: Date) {
  const due = await dueCampaigns(now);
  const results: ScheduledRunResult[] = [];
  for (const c of due) {
    try {
      const r = await runCampaign(c.id);
      results.push({
        campaignId: c.id,
        name: c.name,
        runId: r.runId,
        ok: r.ok,
        resultCount: r.ok ? r.resultCount : 0,
        error: r.ok ? null : r.error ?? "run failed",
      });
    } catch (e) {
      results.push({
        campaignId: c.id,
        name: c.name,
        runId: "",
        ok: false,
        resultCount: 0,
        error: e instanceof Error ? e.message : "run threw",
      });
    }
  }
  return {
    ok: true as const,
    ranAt: now.toISOString(),
    dueCount: due.length,
    ranCount: results.filter((r) => r.ok).length,
    results,
  };
}
