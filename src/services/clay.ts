// Clay — primary enrichment layer. Clay has no general "enrich this company"
// REST endpoint: enrichment runs inside Clay tables. Integration model:
//   1. We POST the lead payload to a Clay table webhook (CLAY_WEBHOOK_URL).
//   2. The Clay table enriches it and calls back POST /api/webhooks/clay
//      with { leadId, company, contacts } via an HTTP API column.
// In mock mode the round-trip is simulated synchronously so the whole flow
// can be tested without a Clay workspace.
// Gated at verified score >= minScoreForClay AND explicit user approval.

import { apiKeyFor, clayWebhookUrl, isMocked } from "@/lib/env";
import { callJsonApi, logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockClayContacts } from "./mocks";

export interface ClayEnrichmentOutput {
  status: "ENRICHED" | "PENDING_CALLBACK";
  company?: {
    name: string;
    industry?: string;
    employeeRange?: string;
    linkedinUrl?: string;
  };
  contacts: {
    name: string;
    title?: string;
    email?: string;
    emailConfidence?: string;
    phone?: string | null;
    linkedinUrl?: string | null;
  }[];
  raw: unknown;
}

export async function clayEnrich(params: {
  leadId: string;
  companyName: string;
  domain?: string;
  country?: string;
  targetPersonas: string[];
}): Promise<ConnectorResult<ClayEnrichmentOutput>> {
  if (isMocked("CLAY")) {
    const data = mockClayContacts(params.companyName);
    await logConnectorCall({
      tool: "CLAY",
      action: "enrich",
      requestSummary: `${params.companyName} (${params.domain ?? "no domain"})`,
      success: true,
      mock: true,
    });
    return {
      ok: true,
      mock: true,
      data: { status: "ENRICHED", company: data.company, contacts: data.contacts, raw: data },
    };
  }

  const key = apiKeyFor("CLAY");
  const webhook = clayWebhookUrl();
  if (!key || !webhook) return notConfigured("CLAY");

  const res = await callJsonApi<unknown>({
    tool: "CLAY",
    action: "enrich",
    url: webhook,
    headers: { "x-clay-webhook-auth": key },
    body: {
      leadId: params.leadId,
      companyName: params.companyName,
      domain: params.domain,
      country: params.country,
      targetPersonas: params.targetPersonas,
    },
    requestSummary: `${params.companyName} (${params.domain ?? "no domain"})`,
  });
  if (!res.ok) return res;

  // Live Clay enriches asynchronously; contacts arrive on /api/webhooks/clay.
  return { ok: true, mock: false, data: { status: "PENDING_CALLBACK", contacts: [], raw: res.data } };
}
