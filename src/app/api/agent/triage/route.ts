import { NextRequest, NextResponse } from "next/server";
import { runTriage } from "@/services/agentTriage";
import { AGENT_QUEUES, type AgentQueue } from "@/lib/constants";
import { withPermission } from "@/lib/routeGuard";

// Run the copilot over one review queue: produce advisory AgentRecommendations.
// This mutates no domain rows — a human confirms each suggestion separately.
async function postHandler(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const queue = body.queue as string;
  if (!(AGENT_QUEUES as readonly string[]).includes(queue)) {
    return NextResponse.json({ error: `queue must be one of ${AGENT_QUEUES.join(", ")}` }, { status: 400 });
  }
  const limit = Math.max(1, Math.min(100, Number(body.limit) || 25));
  const outcome = await runTriage(queue as AgentQueue, limit);
  if (!outcome.ok) {
    return NextResponse.json({ error: outcome.error }, { status: 400 });
  }
  return NextResponse.json(outcome);
}

export const POST = withPermission("agent/triage", "POST", postHandler);
