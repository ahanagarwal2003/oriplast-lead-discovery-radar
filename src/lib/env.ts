// Central env access — API keys are never exposed to the client.
// Settings UI only receives boolean "configured" flags from here.

import type { ConnectorTool } from "./constants";

export function apiKeyFor(tool: ConnectorTool): string | undefined {
  switch (tool) {
    case "TAVILY":
      return process.env.TAVILY_API_KEY || undefined;
    case "FIRECRAWL":
      return process.env.FIRECRAWL_API_KEY || undefined;
    case "LLM":
      return process.env.ANTHROPIC_API_KEY || undefined;
    case "TENDER_PORTAL":
      // data.gov.in is the only tender source needing a key; the import
      // adapters need none.
      return process.env.DATA_GOV_IN_API_KEY || undefined;
    case "CLAY":
      return process.env.CLAY_API_KEY || undefined;
    case "APOLLO":
      return process.env.APOLLO_API_KEY || undefined;
    case "NIMBLE":
      return process.env.NIMBLE_API_KEY || undefined;
  }
}

export function clayWebhookUrl(): string | undefined {
  return process.env.CLAY_WEBHOOK_URL || undefined;
}

// Mock mode: MOCK_CONNECTORS=true mocks everything; MOCK_<TOOL>=true/false overrides per tool.
export function isMocked(tool: ConnectorTool): boolean {
  const perTool = process.env[`MOCK_${tool}`];
  if (perTool === "true") return true;
  if (perTool === "false") return false;
  return process.env.MOCK_CONNECTORS === "true";
}

export function isConfigured(tool: ConnectorTool): boolean {
  if (isMocked(tool)) return true;
  if (tool === "CLAY") return Boolean(apiKeyFor("CLAY") && clayWebhookUrl());
  return Boolean(apiKeyFor(tool));
}

export function keyPresence(): Record<ConnectorTool, boolean> {
  return {
    TAVILY: Boolean(process.env.TAVILY_API_KEY),
    FIRECRAWL: Boolean(process.env.FIRECRAWL_API_KEY),
    LLM: Boolean(process.env.ANTHROPIC_API_KEY),
    CLAY: Boolean(process.env.CLAY_API_KEY),
    APOLLO: Boolean(process.env.APOLLO_API_KEY),
    NIMBLE: Boolean(process.env.NIMBLE_API_KEY),
    TENDER_PORTAL: Boolean(process.env.DATA_GOV_IN_API_KEY),
  };
}
