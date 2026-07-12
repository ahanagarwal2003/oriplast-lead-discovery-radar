// Shared connector plumbing: every external call is logged to ConnectorLog
// (which drives the Credit Usage dashboard and daily limits) and returns a
// typed result instead of throwing, so a missing key or API failure surfaces
// as a UI warning rather than a crash.

import { prisma } from "@/lib/prisma";
import type { ConnectorTool } from "@/lib/constants";

export type ConnectorResult<T> =
  | { ok: true; data: T; mock: boolean }
  | { ok: false; error: string; notConfigured?: boolean };

export async function logConnectorCall(params: {
  tool: ConnectorTool;
  action: string;
  requestSummary?: string;
  success: boolean;
  error?: string;
  httpStatus?: number;
  durationMs?: number;
  creditCost?: number;
  mock?: boolean;
}) {
  try {
    await prisma.connectorLog.create({
      data: {
        tool: params.tool,
        action: params.action,
        requestSummary: params.requestSummary?.slice(0, 500),
        success: params.success,
        error: params.error?.slice(0, 1000),
        httpStatus: params.httpStatus,
        durationMs: params.durationMs,
        creditCost: params.creditCost ?? 1,
        mock: params.mock ?? false,
      },
    });
  } catch (e) {
    console.error("Failed to write ConnectorLog", e);
  }
}

export async function callJsonApi<T>(params: {
  tool: ConnectorTool;
  action: string;
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  requestSummary?: string;
  creditCost?: number;
  timeoutMs?: number;
}): Promise<ConnectorResult<T>> {
  const started = Date.now();
  try {
    const res = await fetch(params.url, {
      method: params.method ?? "POST",
      headers: { "Content-Type": "application/json", ...params.headers },
      body: params.body !== undefined ? JSON.stringify(params.body) : undefined,
      signal: AbortSignal.timeout(params.timeoutMs ?? 45000),
    });
    const durationMs = Date.now() - started;
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const error = `${params.tool} HTTP ${res.status}: ${text.slice(0, 300)}`;
      await logConnectorCall({ ...params, success: false, error, httpStatus: res.status, durationMs });
      return { ok: false, error };
    }
    const data = (await res.json()) as T;
    await logConnectorCall({ ...params, success: true, httpStatus: res.status, durationMs });
    return { ok: true, data, mock: false };
  } catch (e) {
    const durationMs = Date.now() - started;
    const error = e instanceof Error ? e.message : String(e);
    await logConnectorCall({ ...params, success: false, error, durationMs });
    return { ok: false, error };
  }
}

export function notConfigured(tool: ConnectorTool): ConnectorResult<never> {
  return {
    ok: false,
    notConfigured: true,
    error: `${tool} is not configured. Add the API key to .env (or set MOCK_CONNECTORS=true to test without credits).`,
  };
}
