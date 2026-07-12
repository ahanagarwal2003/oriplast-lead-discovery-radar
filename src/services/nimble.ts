// Nimble — optional contact-intelligence layer. Deliberately a stub in MVP:
// never auto-runs, only fires when the user explicitly selects it AND a key
// is configured. The interface mirrors the other enrichers so wiring in the
// real Nimble API later is a drop-in change.

import { apiKeyFor, isMocked } from "@/lib/env";
import { logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";

export interface NimbleEnrichmentOutput {
  contacts: {
    name: string;
    title?: string;
    email?: string;
    phone?: string | null;
  }[];
  raw: unknown;
}

export async function nimbleEnrich(params: {
  companyName: string;
  domain?: string;
}): Promise<ConnectorResult<NimbleEnrichmentOutput>> {
  if (isMocked("NIMBLE")) {
    await logConnectorCall({
      tool: "NIMBLE",
      action: "enrich",
      requestSummary: params.companyName,
      success: true,
      mock: true,
    });
    return {
      ok: true,
      mock: true,
      data: {
        contacts: [{ name: "Mock Nimble Contact", title: "Sales Director", email: "contact@example.com", phone: null }],
        raw: { mock: true },
      },
    };
  }

  const key = apiKeyFor("NIMBLE");
  if (!key) return notConfigured("NIMBLE");

  // Live Nimble integration is intentionally not implemented in MVP.
  await logConnectorCall({
    tool: "NIMBLE",
    action: "enrich",
    requestSummary: params.companyName,
    success: false,
    error: "Nimble live integration is stubbed in MVP",
  });
  return {
    ok: false,
    error: "Nimble live integration is a stub in this MVP. Use mock mode to preview the flow, or enable it in a later version.",
  };
}
