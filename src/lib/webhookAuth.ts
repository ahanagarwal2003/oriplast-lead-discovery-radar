// HMAC verification for inbound webhooks.
//
// The Clay callback previously accepted any POST carrying a `leadId`. Anyone who
// could reach the endpoint could inject contacts into any lead, flip it to
// ENRICHED, and — because enrichment status gates downstream spend and review —
// push fabricated data into the sales queue. There was no signature, no
// timestamp check and no replay protection.

import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

export const SIGNATURE_HEADER = "x-oriplast-signature";
export const TIMESTAMP_HEADER = "x-oriplast-timestamp";

/** How far a request's timestamp may drift from now. Five minutes tolerates
 *  clock skew and network delay without leaving a wide replay window. */
export const TIMESTAMP_TOLERANCE_SECONDS = 300;

export type VerifyResult =
  | { ok: true }
  | { ok: false; status: 401 | 403 | 400; error: string };

/**
 * Compute the signature for a payload. Exported so tests and the sending side
 * derive it the same way: `HMAC-SHA256(secret, "<timestamp>.<rawBody>")`.
 *
 * The timestamp is inside the signed material deliberately — signing only the
 * body would let an attacker replay a valid signature with a fresh timestamp.
 */
export function computeSignature(secret: string, timestamp: string, rawBody: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  // timingSafeEqual throws on length mismatch, which would itself leak length.
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Verify a webhook request.
 *
 * `seenNonces` is the replay guard: a signature is single-use. Without it a
 * captured request stays valid for the whole tolerance window.
 */
export function verifyWebhook(params: {
  secret: string | undefined;
  signature: string | null;
  timestamp: string | null;
  rawBody: string;
  nowSeconds?: number;
  seenNonces?: NonceStore;
}): VerifyResult {
  // An unset secret must FAIL CLOSED. Treating "no secret configured" as
  // "no verification needed" is how an endpoint ships unauthenticated.
  if (!params.secret) {
    return { ok: false, status: 403, error: "Webhook secret is not configured — refusing unverified callbacks." };
  }
  if (!params.signature || !params.timestamp) {
    return { ok: false, status: 401, error: `Missing ${SIGNATURE_HEADER} or ${TIMESTAMP_HEADER}.` };
  }

  const ts = Number(params.timestamp);
  if (!Number.isFinite(ts)) return { ok: false, status: 400, error: "Malformed timestamp." };

  const now = params.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(now - ts) > TIMESTAMP_TOLERANCE_SECONDS) {
    return { ok: false, status: 401, error: "Timestamp outside the accepted window." };
  }

  const expected = computeSignature(params.secret, params.timestamp, params.rawBody);
  if (!safeEqual(expected, params.signature)) {
    return { ok: false, status: 401, error: "Signature mismatch." };
  }

  if (params.seenNonces) {
    if (params.seenNonces.has(params.signature)) {
      return { ok: false, status: 401, error: "Replayed request — this signature has already been used." };
    }
    params.seenNonces.add(params.signature, now);
  }

  return { ok: true };
}

/**
 * In-memory replay guard.
 *
 * Entries expire after the timestamp tolerance, because a request older than
 * that is already rejected on its timestamp — so the store never needs to grow
 * beyond one window's traffic. Single-process only; a multi-instance deployment
 * needs a shared store, which is noted in the deployment docs.
 */
export class NonceStore {
  private seen = new Map<string, number>();

  constructor(private ttlSeconds = TIMESTAMP_TOLERANCE_SECONDS) {}

  has(nonce: string): boolean {
    this.prune();
    return this.seen.has(nonce);
  }

  add(nonce: string, atSeconds: number): void {
    this.seen.set(nonce, atSeconds);
    this.prune();
  }

  private prune(nowSeconds = Math.floor(Date.now() / 1000)): void {
    for (const [nonce, at] of this.seen) {
      if (nowSeconds - at > this.ttlSeconds) this.seen.delete(nonce);
    }
  }

  get size(): number {
    return this.seen.size;
  }
}

/** Process-wide store for the Clay callback. */
export const clayNonceStore = new NonceStore();

/** Helper for generating a secret during setup. */
export function generateWebhookSecret(): string {
  return randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
}
