// Phase 6 security regressions. Each test pins a hole that was open.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  computeSignature,
  verifyWebhook,
  NonceStore,
  TIMESTAMP_TOLERANCE_SECONDS,
} from "@/lib/webhookAuth";
import { hashPassword, verifyPassword, passwordProblems } from "@/lib/password";
import {
  createSessionToken,
  readSessionToken,
  can,
  authEnabled,
  authStatus,
  isPublicPath,
} from "@/lib/auth";
import { usageDateFor } from "../creditReservation";

const SECRET = "test-secret-value";
const NOW = 1_800_000_000;

function signed(body: string, ts = String(NOW), secret = SECRET) {
  return { signature: computeSignature(secret, ts, body), timestamp: ts };
}

describe("webhook verification", () => {
  const body = JSON.stringify({ leadId: "lead_1", contacts: [] });

  it("accepts a correctly signed, fresh request", () => {
    const { signature, timestamp } = signed(body);
    expect(verifyWebhook({ secret: SECRET, signature, timestamp, rawBody: body, nowSeconds: NOW })).toEqual({ ok: true });
  });

  it("rejects an unsigned request — the original hole", () => {
    const r = verifyWebhook({ secret: SECRET, signature: null, timestamp: null, rawBody: body, nowSeconds: NOW });
    expect(r.ok).toBe(false);
  });

  it("fails closed when no secret is configured", () => {
    // "No secret" must never mean "no verification needed" — that is precisely
    // how the endpoint shipped unauthenticated.
    const { signature, timestamp } = signed(body);
    const r = verifyWebhook({ secret: undefined, signature, timestamp, rawBody: body, nowSeconds: NOW });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.status).toBe(403);
  });

  it("rejects a tampered body", () => {
    const { signature, timestamp } = signed(body);
    const tampered = JSON.stringify({ leadId: "someone_elses_lead", contacts: [] });
    expect(verifyWebhook({ secret: SECRET, signature, timestamp, rawBody: tampered, nowSeconds: NOW }).ok).toBe(false);
  });

  it("rejects a signature made with the wrong secret", () => {
    const { signature, timestamp } = signed(body, String(NOW), "wrong-secret");
    expect(verifyWebhook({ secret: SECRET, signature, timestamp, rawBody: body, nowSeconds: NOW }).ok).toBe(false);
  });

  it("rejects a stale timestamp", () => {
    const old = String(NOW - TIMESTAMP_TOLERANCE_SECONDS - 1);
    const { signature, timestamp } = signed(body, old);
    expect(verifyWebhook({ secret: SECRET, signature, timestamp, rawBody: body, nowSeconds: NOW }).ok).toBe(false);
  });

  it("rejects a future timestamp beyond tolerance", () => {
    const future = String(NOW + TIMESTAMP_TOLERANCE_SECONDS + 1);
    const { signature, timestamp } = signed(body, future);
    expect(verifyWebhook({ secret: SECRET, signature, timestamp, rawBody: body, nowSeconds: NOW }).ok).toBe(false);
  });

  it("rejects a replay of a previously accepted request", () => {
    const store = new NonceStore();
    const { signature, timestamp } = signed(body);
    const args = { secret: SECRET, signature, timestamp, rawBody: body, nowSeconds: NOW, seenNonces: store };
    expect(verifyWebhook(args).ok).toBe(true);
    // Same signature, still inside the time window — without replay protection
    // a captured request stays valid for the whole tolerance period.
    const second = verifyWebhook(args);
    expect(second.ok).toBe(false);
    if (!second.ok) expect(second.error).toMatch(/replay/i);
  });

  it("binds the timestamp into the signature", () => {
    // Signing only the body would let an attacker reuse a valid signature with
    // a fresh timestamp to defeat the freshness window.
    const { signature } = signed(body, String(NOW));
    const r = verifyWebhook({ secret: SECRET, signature, timestamp: String(NOW + 10), rawBody: body, nowSeconds: NOW + 10 });
    expect(r.ok).toBe(false);
  });
});

describe("passwords", () => {
  it("round-trips a password without storing it", () => {
    const { hash, salt } = hashPassword("Correct-Horse-1234");
    expect(hash).not.toContain("Correct");
    expect(verifyPassword("Correct-Horse-1234", hash, salt)).toBe(true);
    expect(verifyPassword("wrong", hash, salt)).toBe(false);
  });

  it("salts, so identical passwords hash differently", () => {
    const a = hashPassword("Correct-Horse-1234");
    const b = hashPassword("Correct-Horse-1234");
    expect(a.hash).not.toBe(b.hash);
  });

  it("rejects weak passwords", () => {
    expect(passwordProblems("short")).not.toHaveLength(0);
    expect(passwordProblems("alllowercaseletters")).not.toHaveLength(0);
    expect(passwordProblems("Correct-Horse-1234")).toHaveLength(0);
  });
});

describe("sessions", () => {
  const original = process.env.SESSION_SECRET;
  beforeEach(() => {
    process.env.SESSION_SECRET = "session-secret-for-tests";
  });
  afterEach(() => {
    if (original === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = original;
  });

  it("round-trips a session", async () => {
    const token = (await createSessionToken({ userId: "u1", email: "a@b.com", role: "REVIEWER" }))!;
    await expect(readSessionToken(token)).resolves.toMatchObject({ userId: "u1", role: "REVIEWER" });
  });

  it("refuses a token whose payload was edited to escalate the role", async () => {
    const token = (await createSessionToken({ userId: "u1", email: "a@b.com", role: "SALES_USER" }))!;
    const [body, sig] = token.split(".");
    const decoded = JSON.parse(Buffer.from(body, "base64url").toString());
    decoded.role = "ADMIN";
    const forged = `${Buffer.from(JSON.stringify(decoded)).toString("base64url")}.${sig}`;
    await expect(readSessionToken(forged)).resolves.toBeNull();
  });

  it("refuses an expired session", async () => {
    const token = (await createSessionToken({ userId: "u1", email: "a@b.com", role: "ADMIN" }, 60, Date.now()))!;
    await expect(readSessionToken(token, Date.now() + 61_000)).resolves.toBeNull();
  });

  it("refuses a token signed with a different secret", async () => {
    const token = (await createSessionToken({ userId: "u1", email: "a@b.com", role: "ADMIN" }))!;
    process.env.SESSION_SECRET = "a-different-secret";
    await expect(readSessionToken(token)).resolves.toBeNull();
  });

  it("treats a configured session secret as enabling auth", () => {
    delete process.env.AUTH_ENABLED;
    expect(authEnabled()).toBe(true);
    expect(authStatus().enabled).toBe(true);
  });

  it("reports plainly when auth is off", () => {
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_ENABLED;
    expect(authEnabled()).toBe(false);
    expect(authStatus().reason).toMatch(/reachable without a login/i);
  });
});

describe("role permissions", () => {
  it("lets only an admin approve enrichment", () => {
    // Enrichment approval is the spend decision, so it must not be reachable by
    // the roles that merely read or qualify leads.
    expect(can("ADMIN", "enrichment:approve")).toBe(true);
    expect(can("REVIEWER", "enrichment:approve")).toBe(false);
    expect(can("SALES_USER", "enrichment:approve")).toBe(false);
  });

  it("lets only an admin change settings and thresholds", () => {
    expect(can("ADMIN", "settings:manage")).toBe(true);
    expect(can("REVIEWER", "settings:manage")).toBe(false);
  });

  it("lets reviewers qualify and sales users record outcomes", () => {
    expect(can("REVIEWER", "lead:approve")).toBe(true);
    expect(can("SALES_USER", "lead:approve")).toBe(false);
    expect(can("SALES_USER", "outcome:record")).toBe(true);
  });

  it("grants nothing without a role", () => {
    expect(can(null, "lead:read")).toBe(false);
  });

  it("exempts only machine-authenticated routes from the session gate", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/api/webhooks/clay")).toBe(true);
    expect(isPublicPath("/api/cron/tick")).toBe(true);
    expect(isPublicPath("/api/leads/abc/enrich")).toBe(false);
    expect(isPublicPath("/settings")).toBe(false);
  });
});

describe("credit reservation dates", () => {
  it("uses the local calendar date, since a daily cap is a business-day concept", () => {
    expect(usageDateFor(new Date(2026, 6, 26, 23, 30))).toBe("2026-07-26");
    expect(usageDateFor(new Date(2026, 0, 1, 0, 5))).toBe("2026-01-01");
  });
});
