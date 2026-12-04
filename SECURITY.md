# Security posture

## Authentication

Enforced when `SESSION_SECRET` is set (or `AUTH_ENABLED=true`). Configuring the
secret is the act of turning authentication on.

```bash
# generate a secret
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
# create the first admin (password comes from the environment, not argv)
PASSWORD='choose-a-long-one' npx tsx scripts/create-user.ts you@oriplast.com "Your Name" ADMIN
```

With no `SESSION_SECRET` the app runs open. That is the local-development
posture, it is reported on `/governance` rather than left invisible, and it must
not be used for a shared or internet-reachable deployment.

### Roles

| Permission | Admin | Reviewer | Sales user |
| --- | :-: | :-: | :-: |
| Read leads | ✅ | ✅ | ✅ |
| Review / approve leads | ✅ | ✅ | — |
| Record sales outcomes | ✅ | ✅ | ✅ |
| **Approve enrichment (spends credit)** | ✅ | — | — |
| Manage campaigns | ✅ | — | — |
| **Manage settings and scoring thresholds** | ✅ | — | — |
| Manage users | ✅ | — | — |
| Undo a merge | ✅ | ✅ | — |

Enrichment approval and settings are Admin-only because both cost money:
enrichment spends Clay/Apollo credit directly, and settings hold the scoring
thresholds and every credit cap, so a change there reclassifies the whole
pipeline or raises a spend limit.

Route protection is middleware-wide with an explicit public allowlist, so a newly
added route is protected by default. Forgetting a guard is the usual way an
authenticated app grows an unauthenticated hole.

## Webhooks

`POST /api/webhooks/clay` requires an HMAC-SHA256 signature over
`"<timestamp>.<rawBody>"`:

```
x-oriplast-signature: <hex hmac>
x-oriplast-timestamp: <unix seconds>
```

with the shared secret in `CLAY_WEBHOOK_SECRET`. Requests are rejected if the
signature is missing or wrong, the timestamp is more than 5 minutes from now, or
the signature has already been used (single-use replay guard). **An unset secret
fails closed** — "no secret configured" never means "no verification needed".

The endpoint additionally refuses any lead not in `PENDING_CALLBACK`, so even a
correctly signed request cannot mark an arbitrary lead enriched.

The replay guard is in-memory and therefore per-process. A multi-instance
deployment needs a shared store (Redis or a database table) before horizontal
scaling.

`POST /api/cron/tick` uses a shared secret in the `x-cron-secret` header.

## Credit safety

Daily caps are enforced by **reservation**, not by a read-only check. The
previous `checkDailyLimit` counted usage and returned "allowed" while nothing was
written until the call completed, so two concurrent requests both passed and both
spent — a cap of 5 could spend 6 or more. Reservations are inserted before the
external call under a unique constraint on `(tool, action, usageDate, slot)`, so
the database serialises concurrent attempts. A failed call releases its
reservation rather than burning the day's budget.

Human enrichment approval remains unconditional: no Clay/Apollo credit is spent
without an explicit `ENRICH_APPROVE` record, and there is deliberately no
off-switch for that rule.

## Scheduler

`runDueCampaigns` holds the `cron:tick` advisory lock. `lastRunAt` is only
written when a run finishes, so without the lock two overlapping ticks both saw
the same campaign as due and both started it, doubling Tavily spend. Locks carry
an expiry so a crashed process cannot wedge the scheduler permanently.

## Secrets

API keys and `SESSION_SECRET` live in `.env`, which is gitignored and untracked.
`/api/settings` returns key **presence booleans** only — raw keys never leave the
server. `benchmarks/raw/` is gitignored because the source workbooks contain
customer contact data; the derived `benchmarks/cases.json` reduces emails, phone
numbers and personal names to booleans before being committed.

## Dependency advisories

**Current state (2026-12-05): `npm audit --omit=dev` reports 4 high, 0 critical,
all in Prisma's own dependency chain and accepted below.**

Since the last review, new advisories appeared against packages already
installed. Next.js 15.5.22 → **15.5.29** closed the critical ones:
unauthenticated RCE through the Image Optimization API with AVIF or SVG files
(GHSA-2xp9-vwfh-vxw4, GHSA-2464-fhr4-w9xw) and on Windows hosts
(GHSA-p293-qw3h-jr36). It also closed an App Router Server Actions DoS,
SSG/ISR cache poisoning, and a cookie exposure on Edge routes. A non-forced
`npm audit fix` moved `sharp` (libheif), `source-map-js`, `nanoid` and
`brace-expansion` to patched versions within the existing override ranges.

**Accepted: the Prisma 6 chain** (`prisma`, `@prisma/config`, `effect` ReDoS in
`Schema.TemplateLiteral`, `deepmerge-ts` stack exhaustion). npm's only fix is
Prisma 7, a major upgrade. Prisma is pinned to v6 on purpose: v7 drops `url`
from the datasource block, so moving means rewriting the datasource and
re-validating every migration. All four packages run in the Prisma CLI and
config loader at build and migrate time, on schema and config files this repo
controls. None of them receives request data. Revisit together with the
SQLite → Postgres move in DEPLOYMENT.md, since that touches the datasource
anyway.

The production chain previously carried 13 advisories (12 high, 1 moderate). All
were transitive and all were resolved by pinning the fixed versions through
`overrides` in `package.json` — no package was downgraded, and `npm audit fix
--force` was not used. Its proposed "fix" was to install `next@9.3.3` and
`exceljs@3.4.0`, which would have replaced four reachable advisories with six
years of unpatched ones and broken the XLSX export writer.

| Override | Was | Now | Advisories closed |
| --- | --- | --- | --- |
| `postcss` | 8.4.31 bundled inside `next` | ^8.5.23 | XSS via unescaped `</style>`, arbitrary file read and path traversal via `sourceMappingURL` |
| `sharp` | 0.34.5 | ^0.35.3 | 4 inherited libvips CVEs (GHSA-f88m-g3jw-g9cj) |
| `brace-expansion` | ≤5.0.7 via `exceljs` → `archiver` → `glob` → `minimatch` | ^5.0.8 | DoS via unbounded expansion, plus the 6 dependent advisories it cascaded into (`minimatch`, `glob`, `archiver`, `archiver-utils`, `zip-stream`, `readdir-glob`, `rimraf`) |
| `uuid` | 8.3.2 via `exceljs` | ^11.1.1 | Missing buffer bounds check in v3/v5/v6 |

Two of these cross a major version, so they were verified rather than assumed:
the full test suite, the type check and the production build all pass, and
ExcelJS was smoke-tested end to end (write a workbook, read it back) because
`uuid` v11 changed its module shape and no unit test exercises the export writer
at runtime.

**Standing risk:** an `overrides` block pins a transitive version its parent did
not choose. If a future `next` or `exceljs` release depends on an API these
versions do not have, the failure appears at build or run time rather than at
install time. Re-check this table on every upgrade of either package, and remove
an override once the parent ships a fixed version of its own.

**Owner:** repository maintainer. **Review by:** 2026-10-28, or at the next
`next`/`exceljs` major upgrade, whichever comes first.

**Previously fixed:** Next.js 15.5.20 → 15.5.22, closing eight advisories
including SSRF in rewrites, cache confusion of response bodies, and unauthenticated
disclosure of internal Server Function endpoints.

## Known gaps

- **Per-lead ownership does not exist.** The audit's role matrix marks a Sales
  user's export as "assigned records only", and a Reviewer's campaign management
  and export as "configurable". There is no assignment on `DiscoveredLead`, so
  "assigned only" cannot be enforced — and an unenforceable rule must deny
  rather than allow. Reviewers and Sales users therefore have no `export:all`
  and no `campaign:manage`. Revisit when lead ownership is modelled.
- No rate limiting on the login route. Add one before exposing the app publicly.
- Sessions are stateless signed cookies, so a session cannot be revoked before
  its 12-hour expiry other than by rotating `SESSION_SECRET` (which logs
  everyone out).
- The replay guard and scheduler lock are single-process, as noted above.
