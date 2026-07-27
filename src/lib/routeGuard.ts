// Fail-closed permission enforcement for API routes.
//
// `requirePermission` already existed and was called by five of forty-three
// routes. Two things were wrong with relying on it: it had to be remembered,
// and it returned "allowed" whenever authentication was disabled — which is a
// reasonable local-dev posture and an unacceptable production one. A deploy that
// forgot SESSION_SECRET served every route, including the ones that spend money,
// to anyone who could reach the port.
//
// `withPermission` wraps a handler and reads its requirement from the registry,
// so the decision lives in one reviewable table rather than in forty-three
// files. Anything the registry does not cover is refused.

import { NextResponse } from "next/server";
import { authEnabled, can, type Permission } from "./auth";
import { currentSession } from "./session";
import { ruleFor, type HttpMethod, type RouteAccess } from "./routePermissions";

/** Production means a real deployment, where an open API is never intended. */
function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * The one place "may this request proceed?" is answered.
 *
 * Exported so route-level tests can interrogate the decision without spinning up
 * Next.js request plumbing.
 */
export async function checkAccess(access: RouteAccess): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (access === "PUBLIC") return { ok: true };

  if (!authEnabled()) {
    // Open mode is a local convenience. In production it is a misconfiguration,
    // and the safe response to a misconfiguration is to stop serving, not to
    // serve everything.
    if (isProduction()) {
      return {
        ok: false,
        status: 503,
        error: "Authentication is not configured on this deployment. Set SESSION_SECRET; protected routes stay closed until it is.",
      };
    }
    return { ok: true };
  }

  const session = await currentSession();
  if (!session) return { ok: false, status: 401, error: "Authentication required." };

  const missing = access.filter((permission) => !can(session.role, permission));
  if (missing.length > 0) {
    return {
      ok: false,
      status: 403,
      error: `Your role (${session.role}) is not permitted to ${missing.map((p) => p.replace(":", " ")).join(" and ")}.`,
    };
  }
  return { ok: true };
}

type Handler<Args extends unknown[]> = (...args: Args) => Promise<Response> | Response;

/**
 * Guard a route handler using the registry entry for `routeKey` + `method`.
 *
 * A missing registry entry is a hard refusal, not a pass. That is what makes
 * "someone added a route and forgot the permission" a visible failure rather
 * than a silent hole — and `routeAuthorization.test.ts` turns it into a build
 * failure before it can ever reach a request.
 */
export function withPermission<Args extends unknown[]>(
  routeKey: string,
  method: HttpMethod,
  handler: Handler<Args>
): (...args: Args) => Promise<Response> {
  return async (...args: Args): Promise<Response> => {
    const rule = ruleFor(routeKey, method);
    if (!rule) {
      return NextResponse.json(
        { error: `Route ${method} /api/${routeKey} declares no permission. Add it to ROUTE_PERMISSIONS.` },
        { status: 500 }
      );
    }

    const verdict = await checkAccess(rule.access);
    if (!verdict.ok) {
      return NextResponse.json({ error: verdict.error }, { status: verdict.status });
    }
    return handler(...args);
  };
}

export type { Permission };
