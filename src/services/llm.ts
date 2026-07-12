// LLM connector (Claude API). Thin and dumb by design: one structured-output
// call, ConnectorLog accounting with real dollar cost, mock mode, never throws.
// Domain logic (prompts, schema, persistence) lives in llmInference.ts.

import Anthropic from "@anthropic-ai/sdk";
import { apiKeyFor, isMocked } from "@/lib/env";
import { logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockLlmAnalysis } from "./mocks";

const DEFAULT_MODEL = "claude-haiku-4-5";
// USD per million tokens for the default model — used for ConnectorLog creditCost.
const INPUT_COST_PER_MTOK = 1.0;
const OUTPUT_COST_PER_MTOK = 5.0;

export async function llmAnalyzeStructured(params: {
  systemPrompt: string;
  userContent: string;
  schema: Record<string, unknown>;
  action: string;
  requestSummary?: string;
  maxTokens?: number;
}): Promise<ConnectorResult<unknown>> {
  if (isMocked("LLM")) {
    const data = mockLlmAnalysis(params.userContent);
    await logConnectorCall({
      tool: "LLM",
      action: params.action,
      requestSummary: params.requestSummary ?? params.userContent.slice(0, 200),
      success: true,
      creditCost: 0,
      mock: true,
    });
    return { ok: true, data, mock: true };
  }

  const apiKey = apiKeyFor("LLM");
  if (!apiKey) return notConfigured("LLM");

  const started = Date.now();
  try {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model: process.env.LLM_MODEL || DEFAULT_MODEL,
      max_tokens: params.maxTokens ?? 4096,
      system: params.systemPrompt,
      output_config: { format: { type: "json_schema", schema: params.schema } },
      messages: [{ role: "user", content: params.userContent }],
    });
    const durationMs = Date.now() - started;
    const creditCost =
      (res.usage.input_tokens / 1_000_000) * INPUT_COST_PER_MTOK +
      (res.usage.output_tokens / 1_000_000) * OUTPUT_COST_PER_MTOK;

    if (res.stop_reason === "refusal") {
      const error = "LLM refused to analyze this content.";
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }
    if (res.stop_reason === "max_tokens") {
      const error = "LLM output truncated (max_tokens) — analysis discarded.";
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }

    const text = res.content.find((b) => b.type === "text")?.text ?? "";
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      const error = "LLM returned non-JSON output despite structured format.";
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }

    await logConnectorCall({
      tool: "LLM",
      action: params.action,
      requestSummary: params.requestSummary ?? params.userContent.slice(0, 200),
      success: true,
      durationMs,
      creditCost,
    });
    return { ok: true, data, mock: false };
  } catch (e) {
    const durationMs = Date.now() - started;
    const error = e instanceof Error ? e.message : String(e);
    await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost: 0 });
    return { ok: false, error };
  }
}
