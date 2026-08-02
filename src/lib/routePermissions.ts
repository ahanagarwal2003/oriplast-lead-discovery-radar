// The API surface, declared: every route, every method, what it costs and what
// it takes to call it.
//
// The audit found five of forty-three route files calling `requirePermission`.
// Campaigns, query generation, paid extraction, conversion, imports, evidence
// edits, exports and propensity training were all reachable by any signed-in
// role — including a Sales user, and including the routes that spend money.
//
// A registry rather than per-file checks, for one reason: a check you have to
// remember to add is a check that will eventually be forgotten. This table is
// the inventory, `routeGuard` enforces it, and `routeAuthorization.test.ts`
// fails the build when a route file exists with no entry here. Adding an
// endpoint without deciding who may call it is not possible.

import type { Permission } from "./auth";

/** PUBLIC means deliberately unauthenticated, with its own separate proof of
 *  origin — a webhook signature or the cron shared secret. It is never "we did
 *  not get round to it". */
export type RouteAccess = Permission[] | "PUBLIC";

export interface RouteRule {
  /** Which permissions the caller needs. ALL of them, not any. */
  access: RouteAccess;
  /** True when the route consumes a paid provider credit. Documentation for
   *  reviewers, and the reason `credit:spend` appears where it does. */
  spendsCredits?: boolean;
  /** Why this route is classified the way it is, when that is not obvious. */
  note?: string;
}

/**
 * Keyed by the route's path under `/api`, exactly as it appears on disk
 * (dynamic segments included, e.g. `leads/[id]/enrich`).
 */
export const ROUTE_PERMISSIONS: Record<string, Partial<Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE", RouteRule>>> = {
  // ---- Deliberately public, each with its own proof of origin -------------
  "auth/login": { POST: { access: "PUBLIC", note: "Login cannot sit behind login." } },
  "auth/logout": { POST: { access: "PUBLIC", note: "Clearing a cookie needs no permission." } },
  "cron/tick": { POST: { access: "PUBLIC", note: "Authenticated by the CRON_SECRET header, not a session." } },
  "webhooks/clay": { POST: { access: "PUBLIC", note: "Authenticated by HMAC signature, timestamp and nonce." } },

  // ---- Reading ------------------------------------------------------------
  campaigns: { GET: { access: ["lead:read"] }, POST: { access: ["campaign:manage"] } },
  "campaigns/[id]": { PATCH: { access: ["campaign:manage"] } },
  "campaigns/[id]/variants": {
    GET: { access: ["lead:read"] },
    POST: { access: ["campaign:manage", "credit:spend"], spendsCredits: true, note: "LLM-authored query variants cost tokens." },
  },
  "campaigns/[id]/run": {
    POST: { access: ["campaign:manage", "credit:spend"], spendsCredits: true, note: "Spends Tavily and LLM prequalification credit." },
  },

  // ---- Qualification: a Reviewer's day job --------------------------------
  "agent/rec/[id]": { PATCH: { access: ["lead:review"] } },
  "agent/triage": {
    POST: { access: ["lead:review", "credit:spend"], spendsCredits: true, note: "Runs the LLM copilot over a queue." },
  },
  "competitors/[id]/profile": { PATCH: { access: ["lead:review"] } },
  "contacts/[id]": { PATCH: { access: ["lead:review"] } },
  "decision-chain/[leadId]": { POST: { access: ["lead:review"] }, DELETE: { access: ["lead:review"] } },
  "collectors/record/[id]/promote": { POST: { access: ["lead:review"] } },
  "directories/[id]/promote": { POST: { access: ["lead:review"] } },
  "duplicates/[id]": { POST: { access: ["merge:undo"], note: "Merges two leads; the merge is auditable and reversible." } },
  "evidence/[id]": { PATCH: { access: ["evidence:write"] } },
  "leads/[id]/decision": { POST: { access: ["lead:approve"] } },
  "leads/[id]/skip-enrichment": { POST: { access: ["lead:review"] } },
  "network/relationship": { POST: { access: ["lead:review"] } },
  "propensity/recompute": { POST: { access: ["lead:review"], note: "Deterministic recompute; no model is activated." } },
  "results/[id]": { PATCH: { access: ["lead:review"] } },
  "results/[id]/convert": { POST: { access: ["lead:review"] } },
  "roi/refresh": { POST: { access: ["lead:review"] } },
  "tenders/[id]/promote": { POST: { access: ["lead:review"] } },
  "triggers/[id]": { PATCH: { access: ["lead:review"] } },

  // ---- Spending money -----------------------------------------------------
  "results/[id]/extract": {
    POST: { access: ["lead:review", "credit:spend"], spendsCredits: true, note: "Firecrawl page extraction." },
  },
  "leads/[id]/analyze": {
    POST: { access: ["lead:review", "credit:spend"], spendsCredits: true, note: "Re-runs the LLM analysis." },
  },
  "leads/[id]/messages": {
    POST: { access: ["lead:review", "credit:spend"], spendsCredits: true, note: "LLM message drafting." },
  },
  "field/generate": {
    POST: { access: ["lead:review", "credit:spend"], spendsCredits: true, note: "LLM field-plan generation." },
  },
  "leads/[id]/enrich": {
    POST: { access: ["enrichment:approve"], spendsCredits: true, note: "Clay/Apollo contact enrichment — Admin only by default." },
  },
  "tenders/sync": {
    POST: { access: ["campaign:manage"], spendsCredits: true, note: "Pulls from tender portals." },
  },

  // ---- Sales work ---------------------------------------------------------
  "leads/[id]/outcome": { POST: { access: ["outcome:record"] } },
  "field/visit/[id]": { PATCH: { access: ["outcome:record"] } },

  // ---- Bulk ingestion -----------------------------------------------------
  "collectors/create": { POST: { access: ["import:manage"] } },
  "collectors/[id]/ingest": { POST: { access: ["import:manage"] } },
  "directories/import": { POST: { access: ["import:manage"] } },
  "events/create": { POST: { access: ["import:manage"] } },
  "events/[id]/import": { POST: { access: ["import:manage"] } },
  "lookalike/upload": { POST: { access: ["import:manage"] } },

  // ---- Data out, and the rules themselves ---------------------------------
  export: { POST: { access: ["export:all"], note: "No per-lead ownership exists yet, so any export is a full export." } },
  "source-review/export": {
    POST: {
      access: ["export:all"],
      note: "Read-only report of the review queue. Same permission as any other export: it carries every discovered URL and snippet, which is the whole pipeline's output regardless of who reviewed it.",
    },
  },
  "propensity/train": { POST: { access: ["policy:activate"] } },
  settings: { GET: { access: ["settings:manage"] }, PUT: { access: ["settings:manage"] } },
};

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export function ruleFor(routeKey: string, method: HttpMethod): RouteRule | undefined {
  return ROUTE_PERMISSIONS[routeKey]?.[method];
}

/** Every route that spends a paid credit, for the governance page and the
 *  security documentation. */
export function creditSpendingRoutes(): { route: string; method: string; note?: string }[] {
  const out: { route: string; method: string; note?: string }[] = [];
  for (const [route, methods] of Object.entries(ROUTE_PERMISSIONS)) {
    for (const [method, rule] of Object.entries(methods)) {
      if (rule?.spendsCredits) out.push({ route, method, note: rule.note });
    }
  }
  return out;
}
