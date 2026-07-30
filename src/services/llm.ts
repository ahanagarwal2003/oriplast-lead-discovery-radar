// LLM connector (Claude API). Thin and dumb by design: one structured-output
// call, ConnectorLog accounting with real dollar cost, mock mode, never throws.
// Domain logic (prompts, schema, persistence) lives in llmInference.ts.

import Anthropic from "@anthropic-ai/sdk";
import { apiKeyFor, isMocked } from "@/lib/env";
import { logConnectorCall, notConfigured, type ConnectorResult } from "./connectorBase";
import { mockLlmAnalysis } from "./mocks";

const DEFAULT_MODEL = "claude-haiku-4-5";

// Pull the outermost {...} JSON object out of a model response that may include a
// ```json fence or surrounding prose (non-strict mode has no grammar guarantee).
function extractJsonObject(text: string): string {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return start >= 0 && end > start ? body.slice(start, end + 1) : body.trim();
}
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
  // Optional mock factory so callers that don't produce a LeadAnalysis (e.g. the
  // prequalification prefilter) can supply their own mock shape. Defaults to the
  // full lead-analysis mock for backward compatibility.
  mock?: () => unknown;
  /** What the call is about, recorded on the credit reservation. */
  subjectId?: string | null;
  // strict=true (default) uses grammar-constrained structured output. strict=false
  // is for schemas too large to compile into a grammar ("compiled grammar is too
  // large"): the schema is NOT sent to the API — the caller documents the shape in
  // the prompt — and the JSON text response is parsed (markdown fences stripped)
  // and validated by the caller. Used only for the big lead-analysis call.
  strict?: boolean;
}): Promise<ConnectorResult<unknown>> {
  if (isMocked("LLM")) {
    const data = params.mock ? params.mock() : mockLlmAnalysis(params.userContent);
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

  // Reserve the daily LLM allowance BEFORE the call. Callers upstream do a
  // read-only `checkDailyLimit`, which two concurrent requests both pass — so a
  // cap of 200 could spend 210 under a batch. Reserving here, at the single
  // point every LLM call funnels through, makes the cap hold whatever the
  // caller does. A reservation that is never settled is released below.
  const { reserveDailyCredit, settleCredit } = await import("./creditControl");
  const reservation = await reserveDailyCredit("LLM", { action: params.action, subjectId: params.subjectId ?? null });
  if (!reservation.allowed) {
    await logConnectorCall({ tool: "LLM", action: params.action, success: false, error: reservation.reason, creditCost: 0 });
    return { ok: false, error: reservation.reason };
  }
  const settle = (spent: boolean) => settleCredit(reservation.reservationId, spent);

  const started = Date.now();
  const strict = params.strict !== false;
  try {
    const client = new Anthropic({ apiKey });
    const res = await client.messages.create({
      model: process.env.LLM_MODEL || DEFAULT_MODEL,
      max_tokens: params.maxTokens ?? 4096,
      system: params.systemPrompt,
      // Grammar-constrained output for schemas that compile; omitted in non-strict
      // mode where the caller documents the shape in the prompt instead.
      ...(strict ? { output_config: { format: { type: "json_schema" as const, schema: params.schema } } } : {}),
      messages: [{ role: "user", content: params.userContent }],
    });
    const durationMs = Date.now() - started;
    const creditCost =
      (res.usage.input_tokens / 1_000_000) * INPUT_COST_PER_MTOK +
      (res.usage.output_tokens / 1_000_000) * OUTPUT_COST_PER_MTOK;

    if (res.stop_reason === "refusal") {
      const error = "LLM refused to analyze this content.";
      await settle(true); // The refusal still consumed tokens.
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }
    if (res.stop_reason === "max_tokens") {
      const error = "LLM output truncated (max_tokens) — analysis discarded.";
      await settle(true); // Truncated output was still generated and billed.
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }

    const rawText = res.content.find((b) => b.type === "text")?.text ?? "";
    // Non-strict responses may wrap JSON in a ```json fence or add stray prose;
    // extract the outermost JSON object before parsing.
    const text = strict ? rawText : extractJsonObject(rawText);
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      const error = "LLM returned non-JSON output despite structured format.";
      await settle(true);
      await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost });
      return { ok: false, error };
    }

    await settle(true);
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
    // The request never landed, so the allowance goes back.
    await settle(false);
    const durationMs = Date.now() - started;
    const error = e instanceof Error ? e.message : String(e);
    await logConnectorCall({ tool: "LLM", action: params.action, success: false, error, durationMs, creditCost: 0 });
    return { ok: false, error };
  }
}
