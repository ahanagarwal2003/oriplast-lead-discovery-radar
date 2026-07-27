import { NextRequest, NextResponse } from "next/server";
import { runDueCampaigns } from "@/services/scheduler";
import { withPermission } from "@/lib/routeGuard";

// External-cron entrypoint for autonomous discovery. Point a system cron,
// Vercel Cron, or a Claude Code /loop at this route. Idempotent: isDue()
// prevents a due campaign from being re-run within its interval, so an
// over-eager cron causes no extra credit spend.
//
// Guard: if CRON_SECRET is set, the request must send a matching
// `x-cron-secret` header. If it is unset (local dev), the route is open.
async function postHandler(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("x-cron-secret") !== secret) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const summary = await runDueCampaigns(new Date());
    return NextResponse.json(summary);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Scheduler tick failed" }, { status: 500 });
  }
}

export const POST = withPermission("cron/tick", "POST", postHandler);
