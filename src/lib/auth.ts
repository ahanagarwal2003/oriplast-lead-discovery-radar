// Authentication and role-based authorisation.
//
// The app shipped with none: every page and API route was reachable by anyone
// who could open the port — including the routes that spend Clay/Apollo credit
// and the one that records the enrichment approval those routes require.
//
// Deliberately dependency-free: sessions are HMAC-signed cookies, so there is
// no new supply-chain surface for what is a small internal tool.

// Web Crypto, not node:crypto: this module is imported by middleware, which
// runs in the Edge Runtime. Importing node:crypto here made session
// verification throw in production, silently breaking authentication.
// Password hashing (scrypt, Node-only) lives in ./password.

export const ROLES = ["ADMIN", "REVIEWER", "SALES_USER"] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  REVIEWER: "Reviewer",
  SALES_USER: "Sales user",
};

/**
 * What each role may do.
 *
 * The important separation is SPEND: only an Admin may approve enrichment or
 * change settings and thresholds, because those decisions cost money or change
 * how every lead is scored. A Reviewer qualifies leads; a Sales user works the
 * approved queue and records outcomes.
 */
export const PERMISSIONS = [
  "lead:read",
  "lead:review",
  "lead:approve",
  "outcome:record",
  /** Add, correct or dismiss claim-level evidence. Separate from lead:review
   *  because editing evidence changes what every future score is computed from. */
  "evidence:write",
  "enrichment:approve",
  /** Trigger any call that consumes a paid provider: Tavily, Firecrawl, Claude,
   *  Nimble, Apollo or Clay. The permission is about money, not about the
   *  feature — which is why extraction, analysis and message generation all
   *  need it even though they look like ordinary review actions. */
  "credit:spend",
  "campaign:manage",
  /** Bulk ingestion — directories, collectors, events, lookalike uploads. One
   *  request can create thousands of account rows. */
  "import:manage",
  /** Export contacts or leads beyond the caller's own records. */
  "export:all",
  /** Train or activate a scoring policy. Changes how every lead is ranked. */
  "policy:activate",
  "settings:manage",
  "user:manage",
  "merge:undo",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

/**
 * The role matrix from the audit, with every "configurable" cell resolved to
 * its restrictive side.
 *
 * The audit's table marks a Reviewer as "configurable" for running campaigns
 * and exporting, and a Sales user as "assigned records only" for export. There
 * is no per-lead assignment in the data model yet, so "assigned only" cannot be
 * enforced — and an unenforceable rule must deny rather than allow. Reviewers
 * and Sales users therefore have no export:all and no campaign:manage until
 * lead ownership exists; SECURITY.md records this as a known gap rather than
 * leaving it implied.
 */
const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  ADMIN: [...PERMISSIONS],
  REVIEWER: ["lead:read", "lead:review", "lead:approve", "outcome:record", "evidence:write", "merge:undo"],
  SALES_USER: ["lead:read", "outcome:record"],
};

export function can(role: Role | null | undefined, permission: Permission): boolean {
  if (!role) return false;
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}

export function isRole(value: string | null | undefined): value is Role {
  return Boolean(value && (ROLES as readonly string[]).includes(value));
}

// -------------------------------------------------------------- sessions

export const SESSION_COOKIE = "oriplast_session";
export const SESSION_TTL_SECONDS = 12 * 60 * 60;

export interface SessionPayload {
  userId: string;
  email: string;
  role: Role;
  /** Unix seconds. */
  exp: number;
}

function sessionSecret(): string | undefined {
  return process.env.SESSION_SECRET;
}

function base64url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(value: string): string {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/");
  return atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

async function sign(data: string, secret: string): Promise<string> {
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(data));
  return base64url(new Uint8Array(signature));
}

/** Constant-time comparison; Edge has no timingSafeEqual. */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function createSessionToken(
  payload: Omit<SessionPayload, "exp">,
  ttlSeconds = SESSION_TTL_SECONDS,
  now = Date.now()
): Promise<string | null> {
  const secret = sessionSecret();
  if (!secret) return null;
  const full: SessionPayload = { ...payload, exp: Math.floor(now / 1000) + ttlSeconds };
  const body = base64url(new TextEncoder().encode(JSON.stringify(full)));
  return `${body}.${await sign(body, secret)}`;
}

/**
 * Verify and decode a session cookie.
 *
 * Returns null for anything that is not a valid, unexpired, correctly-signed
 * token — a tampered payload cannot escalate its own role, because the role is
 * inside the signed body.
 */
export async function readSessionToken(token: string | null | undefined, now = Date.now()): Promise<SessionPayload | null> {
  const secret = sessionSecret();
  if (!secret || !token) return null;

  const [body, signature] = token.split(".");
  if (!body || !signature) return null;

  const expected = await sign(body, secret);
  if (!safeEqual(expected, signature)) return null;

  try {
    const payload = JSON.parse(fromBase64url(body)) as SessionPayload;
    if (!isRole(payload.role)) return null;
    if (typeof payload.exp !== "number" || payload.exp * 1000 < now) return null;
    return payload;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- policy

/**
 * Whether authentication is enforced.
 *
 * Enforced when AUTH_ENABLED is explicitly true, or whenever a SESSION_SECRET is
 * configured — configuring the secret is the act of turning it on. A local
 * install with neither runs open, which is why `authStatus()` exists and the
 * governance page reports it rather than leaving it invisible.
 */
export function authEnabled(): boolean {
  if (process.env.AUTH_ENABLED === "true") return true;
  if (process.env.AUTH_ENABLED === "false") return false;
  return Boolean(sessionSecret());
}

export function authStatus(): { enabled: boolean; reason: string } {
  if (process.env.AUTH_ENABLED === "false") {
    return { enabled: false, reason: "AUTH_ENABLED=false — authentication is explicitly disabled." };
  }
  if (!sessionSecret()) {
    return {
      enabled: false,
      reason: "SESSION_SECRET is not set. Every page and API route is reachable without a login, including the routes that spend enrichment credit.",
    };
  }
  return { enabled: true, reason: "Session secret configured; requests require a valid signed session." };
}

/** Routes reachable without a session, so login itself is not locked behind login. */
export const PUBLIC_PATHS = ["/login", "/api/auth/login", "/api/cron/tick", "/api/webhooks"];

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
