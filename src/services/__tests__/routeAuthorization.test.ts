// Route-by-route authorisation, for all four principals.
//
// The audit found five of forty-three route files calling requirePermission.
// Campaigns, query generation, paid extraction, conversion, imports, evidence
// edits, exports and propensity training were reachable by any signed-in role,
// including a Sales user and including the routes that spend money.
//
// Two things are pinned here. First, exhaustiveness: the registry is compared
// against the route files on disk in both directions, so adding an endpoint
// without deciding who may call it fails the build rather than shipping a hole.
// Second, the matrix itself: for every route and method, exactly which roles get
// through.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ROLES, can, type Permission, type Role } from "@/lib/auth";
import { ROUTE_PERMISSIONS, creditSpendingRoutes, type HttpMethod } from "@/lib/routePermissions";
import { checkAccess, withPermission } from "@/lib/routeGuard";

const API_DIR = join(process.cwd(), "src/app/api");
const METHODS: HttpMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE"];

/** Every route file on disk, with the methods it actually exports. */
function discoverRoutes(): { key: string; methods: HttpMethod[] }[] {
  const out: { key: string; methods: HttpMethod[] }[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir)) {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) {
        walk(full);
        continue;
      }
      if (entry !== "route.ts") continue;
      const source = readFileSync(full, "utf8");
      const key = full.slice(API_DIR.length + 1).replace(/\/route\.ts$/, "");
      const methods = METHODS.filter((m) => new RegExp(`export\\s+const\\s+${m}\\s*=`).test(source) || new RegExp(`export\\s+(async\\s+)?function\\s+${m}\\s*\\(`).test(source));
      out.push({ key, methods });
    }
  };
  walk(API_DIR);
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

const routes = discoverRoutes();

describe("every endpoint declares who may call it", () => {
  it("finds the full API surface", () => {
    // A guard against the discovery itself silently breaking and making every
    // other assertion in this file vacuous.
    expect(routes.length).toBeGreaterThanOrEqual(43);
  });

  it.each(routes)("$key declares a permission for each of its methods", ({ key, methods }) => {
    expect(methods.length, `${key} exports no HTTP method`).toBeGreaterThan(0);
    for (const method of methods) {
      expect(ROUTE_PERMISSIONS[key]?.[method], `${method} /api/${key} has no ROUTE_PERMISSIONS entry`).toBeDefined();
    }
  });

  it("every route goes through withPermission rather than checking inline", () => {
    for (const { key, methods } of routes) {
      const source = readFileSync(join(API_DIR, key, "route.ts"), "utf8");
      for (const method of methods) {
        expect(source, `${method} /api/${key} is exported without withPermission`).toMatch(
          new RegExp(`export\\s+const\\s+${method}\\s*=\\s*withPermission\\(`)
        );
      }
    }
  });

  it("has no registry entry for a route that does not exist", () => {
    const onDisk = new Map(routes.map((r) => [r.key, r.methods]));
    for (const [key, methods] of Object.entries(ROUTE_PERMISSIONS)) {
      expect(onDisk.has(key), `ROUTE_PERMISSIONS has a stale entry for ${key}`).toBe(true);
      for (const method of Object.keys(methods)) {
        expect(onDisk.get(key), `${key} declares ${method} but does not export it`).toContain(method as HttpMethod);
      }
    }
  });
});

describe("the role matrix", () => {
  /** Which roles clear a route's requirement. Anonymous is handled separately:
   *  with auth enabled and no session, every non-public route is a 401. */
  function rolesAllowed(access: Permission[] | "PUBLIC"): Role[] {
    if (access === "PUBLIC") return [...ROLES];
    return ROLES.filter((role) => access.every((permission) => can(role, permission)));
  }

  const expected: Record<string, Role[]> = {
    // Sales users work their queue and record what happened. Nothing else.
    "leads/[id]/outcome:POST": ["ADMIN", "REVIEWER", "SALES_USER"],
    "field/visit/[id]:PATCH": ["ADMIN", "REVIEWER", "SALES_USER"],
    "campaigns:GET": ["ADMIN", "REVIEWER", "SALES_USER"],

    // Reviewers qualify leads and correct evidence.
    "results/[id]/convert:POST": ["ADMIN", "REVIEWER"],
    "evidence/[id]:PATCH": ["ADMIN", "REVIEWER"],
    "leads/[id]/decision:POST": ["ADMIN", "REVIEWER"],
    "duplicates/[id]:POST": ["ADMIN", "REVIEWER"],
    "tenders/[id]/promote:POST": ["ADMIN", "REVIEWER"],

    // Spending money is an Admin decision, even when the action looks like
    // ordinary review work.
    "results/[id]/extract:POST": ["ADMIN"],
    "leads/[id]/analyze:POST": ["ADMIN"],
    "leads/[id]/messages:POST": ["ADMIN"],
    "leads/[id]/enrich:POST": ["ADMIN"],
    "campaigns/[id]/run:POST": ["ADMIN"],
    "campaigns/[id]/variants:POST": ["ADMIN"],
    "agent/triage:POST": ["ADMIN"],
    "field/generate:POST": ["ADMIN"],
    "tenders/sync:POST": ["ADMIN"],

    // Configuration, bulk ingestion, export and the scoring policy itself.
    "settings:GET": ["ADMIN"],
    "settings:PUT": ["ADMIN"],
    "campaigns:POST": ["ADMIN"],
    "directories/import:POST": ["ADMIN"],
    "lookalike/upload:POST": ["ADMIN"],
    "export:POST": ["ADMIN"],
    "propensity/train:POST": ["ADMIN"],

    // Public, each with its own proof of origin.
    "auth/login:POST": [...ROLES],
    "cron/tick:POST": [...ROLES],
    "webhooks/clay:POST": [...ROLES],
  };

  it.each(Object.entries(expected))("%s admits exactly the expected roles", (routeMethod, roles) => {
    const [key, method] = routeMethod.split(":");
    const rule = ROUTE_PERMISSIONS[key]?.[method as HttpMethod];
    expect(rule, `${routeMethod} is not in the registry`).toBeDefined();
    expect(rolesAllowed(rule!.access).sort()).toEqual([...roles].sort());
  });

  it("gives a Sales user no route that spends money", () => {
    for (const { route, method } of creditSpendingRoutes()) {
      const rule = ROUTE_PERMISSIONS[route]?.[method as HttpMethod];
      expect(rolesAllowed(rule!.access), `${method} /api/${route}`).not.toContain("SALES_USER");
    }
  });

  it("gives a Reviewer no route that spends money", () => {
    // The audit's matrix allows "only explicitly allowed actions" for a
    // Reviewer. Nothing is explicitly allowed yet, so the answer is none.
    for (const { route, method } of creditSpendingRoutes()) {
      const rule = ROUTE_PERMISSIONS[route]?.[method as HttpMethod];
      expect(rolesAllowed(rule!.access), `${method} /api/${route}`).not.toContain("REVIEWER");
    }
  });

  it("lets no non-Admin change settings, export, or activate a scoring policy", () => {
    for (const routeMethod of ["settings:PUT", "export:POST", "propensity/train:POST"]) {
      const [key, method] = routeMethod.split(":");
      expect(rolesAllowed(ROUTE_PERMISSIONS[key]![method as HttpMethod]!.access)).toEqual(["ADMIN"]);
    }
  });

  it("marks every paid-provider route as credit-spending", () => {
    const spending = new Set(creditSpendingRoutes().map((r) => `${r.route}:${r.method}`));
    for (const routeMethod of [
      "results/[id]/extract:POST",
      "leads/[id]/analyze:POST",
      "leads/[id]/enrich:POST",
      "campaigns/[id]/run:POST",
      "campaigns/[id]/variants:POST",
      "agent/triage:POST",
      "field/generate:POST",
      "leads/[id]/messages:POST",
      "tenders/sync:POST",
    ]) {
      expect(spending, routeMethod).toContain(routeMethod);
    }
  });
});

describe("open mode is a local convenience, not a production posture", () => {
  const env = { ...process.env };
  // NODE_ENV is typed readonly; the guard reads it at call time, so the test
  // has to change the actual value rather than a copy.
  const setNodeEnv = (value: string) => {
    (process.env as Record<string, string | undefined>).NODE_ENV = value;
  };
  afterEach(() => {
    process.env = { ...env };
  });

  it("serves protected routes when auth is off outside production", async () => {
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_ENABLED;
    setNodeEnv("development");
    await expect(checkAccess(["settings:manage"])).resolves.toEqual({ ok: true });
  });

  it("refuses protected routes when auth is off IN production", async () => {
    // The original behaviour: requirePermission returned "allowed" whenever
    // authentication was disabled. A deploy that forgot SESSION_SECRET served
    // every route — including the ones that spend money — to anyone who could
    // reach the port. A misconfiguration must stop serving, not serve
    // everything.
    delete process.env.SESSION_SECRET;
    delete process.env.AUTH_ENABLED;
    setNodeEnv("production");
    const verdict = await checkAccess(["settings:manage"]);
    expect(verdict.ok).toBe(false);
    expect(verdict).toMatchObject({ status: 503 });
  });

  it("still serves genuinely public routes in that state", async () => {
    delete process.env.SESSION_SECRET;
    setNodeEnv("production");
    await expect(checkAccess("PUBLIC")).resolves.toEqual({ ok: true });
  });
});

describe("an undeclared route is refused, not waved through", () => {
  it("returns 500 rather than calling the handler", async () => {
    let handlerRan = false;
    const guarded = withPermission("does/not/exist", "POST", async () => {
      handlerRan = true;
      return new Response("ok");
    });
    const response = await guarded();
    expect(response.status).toBe(500);
    expect(handlerRan).toBe(false);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining("declares no permission") });
  });
});

describe("public routes are public on purpose", () => {
  it("names only the four that carry their own proof of origin", () => {
    const publicRoutes = Object.entries(ROUTE_PERMISSIONS)
      .flatMap(([key, methods]) => Object.entries(methods).map(([method, rule]) => ({ key, method, rule })))
      .filter((r) => r.rule?.access === "PUBLIC")
      .map((r) => `${r.key}:${r.method}`)
      .sort();
    expect(publicRoutes).toEqual(["auth/login:POST", "auth/logout:POST", "cron/tick:POST", "webhooks/clay:POST"]);
  });

  it("explains why each one is unauthenticated", () => {
    for (const key of ["auth/login", "auth/logout", "cron/tick", "webhooks/clay"]) {
      expect(ROUTE_PERMISSIONS[key].POST?.note, `${key} has no justification`).toBeTruthy();
    }
  });
});
