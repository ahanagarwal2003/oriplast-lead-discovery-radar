// Maps an agent-recommended (queue, action) to the EXISTING human decision
// endpoint. Confirming a suggestion routes through exactly the same route the
// manual button uses — so every current gate, guardrail and audit row still
// fires. The agent never calls these; only a human confirm does.

import type { AgentQueue, AgentAction } from "./constants";

export type ConfirmRoute = { url: string; method: "POST" | "PATCH"; body?: Record<string, unknown> };

export function confirmRouteFor(queue: AgentQueue, action: AgentAction, targetId: string): ConfirmRoute | null {
  switch (queue) {
    case "SOURCE_REVIEW":
      if (action === "EXTRACT") return { url: `/api/results/${targetId}/extract`, method: "POST" };
      if (action === "CONVERT") return { url: `/api/results/${targetId}/convert`, method: "POST" };
      if (action === "REJECT") return { url: `/api/results/${targetId}`, method: "PATCH", body: { processingStatus: "REJECTED" } };
      if (action === "WATCHLIST") return { url: `/api/results/${targetId}`, method: "PATCH", body: { processingStatus: "WATCHLIST" } };
      return null;
    case "DUPLICATE":
      if (action === "MERGE") return { url: `/api/duplicates/${targetId}`, method: "POST", body: { resolution: "MERGED" } };
      if (action === "DISMISS") return { url: `/api/duplicates/${targetId}`, method: "POST", body: { resolution: "DISMISSED" } };
      return null;
    case "ENRICHMENT":
      // Confirming spends the credit — this is the human's Approve click, which
      // writes ENRICH_APPROVE and re-checks every gate. The agent never gets here.
      if (action === "ENRICH_CLAY") return { url: `/api/leads/${targetId}/enrich`, method: "POST", body: { tool: "CLAY" } };
      if (action === "ENRICH_APOLLO") return { url: `/api/leads/${targetId}/enrich`, method: "POST", body: { tool: "APOLLO" } };
      if (action === "SKIP_ENRICH") return { url: `/api/leads/${targetId}/skip-enrichment`, method: "POST" };
      return null;
    case "CONTACT":
      if (action === "KEEP") return { url: `/api/contacts/${targetId}`, method: "PATCH", body: { status: "KEPT" } };
      if (action === "REJECT") return { url: `/api/contacts/${targetId}`, method: "PATCH", body: { status: "REJECTED" } };
      return null;
    case "LEAD_DECISION":
      if (["APPROVE", "REJECT", "WATCHLIST", "QUALIFY"].includes(action)) {
        return { url: `/api/leads/${targetId}/decision`, method: "POST", body: { decision: action } };
      }
      return null;
  }
}
