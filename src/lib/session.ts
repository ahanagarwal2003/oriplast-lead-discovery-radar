// Server-side session access for route handlers and pages.
//
// Middleware guarantees a valid session exists on protected routes, but it
// cannot express "which role" — a Sales user must not be able to approve
// enrichment just because they are signed in. These helpers put that check next
// to the action that spends the money.

import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE, readSessionToken, authEnabled, can, type Permission, type SessionPayload } from "./auth";

export async function currentSession(): Promise<SessionPayload | null> {
  const store = await cookies();
  return readSessionToken(store.get(SESSION_COOKIE)?.value);
}

/**
 * Require a permission inside an API route.
 *
 * Returns a response to return early, or null to proceed. When auth is disabled
 * everything is permitted — that is the documented local-dev posture, and
 * `authStatus()` surfaces it on the governance page rather than hiding it.
 */
export async function requirePermission(permission: Permission): Promise<NextResponse | null> {
  if (!authEnabled()) return null;

  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Authentication required." }, { status: 401 });

  if (!can(session.role, permission)) {
    return NextResponse.json(
      { error: `Your role (${session.role}) is not permitted to ${permission.replace(":", " ")}.` },
      { status: 403 }
    );
  }
  return null;
}

/** The acting user for audit fields, falling back to a marker when auth is off. */
export async function actingUser(): Promise<string> {
  const session = await currentSession();
  return session?.email ?? "UNAUTHENTICATED";
}
