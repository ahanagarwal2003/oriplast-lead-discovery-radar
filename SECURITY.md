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

CI reports every advisory and fails on **critical**. The four remaining
high/moderate advisories are transitive, have no non-breaking fix, and were
assessed as not reachable in this application. They are listed here rather than
suppressed silently, and should be revisited whenever an upstream release makes
a clean fix available.

| Package | Via | Advisory | Assessment |
| --- | --- | --- | --- |
| `sharp` <0.35.0 | bundled by `next` | libvips CVEs | Used only by Next's Image Optimization API. This app serves no remote or user-supplied images. The offered "fix" downgrades Next to 9.3.3. |
| `postcss` 8.4.31 | bundled inside `next` | sourceMappingURL path traversal / XSS | Build-time only, over first-party CSS. The top-level `postcss` is already 8.5.23. |
| `brace-expansion` | `eslint` tooling, `exceljs` → `archiver` | DoS via pathological glob | No user-supplied glob patterns reach either path. Dev/build tooling. |
| `uuid` 8.3.2 | `exceljs` | missing buffer bounds check when `buf` is supplied | Requires calling `uuid` with a caller-provided buffer; `exceljs` does not. The offered fix downgrades `exceljs` to 3.4.0, breaking the XLSX export writer. |

**Fixed in this work:** Next.js 15.5.20 → 15.5.22, closing eight advisories
including SSRF in rewrites, cache confusion of response bodies, and unauthenticated
disclosure of internal Server Function endpoints.

## Known gaps

- No rate limiting on the login route. Add one before exposing the app publicly.
- Sessions are stateless signed cookies, so a session cannot be revoked before
  its 12-hour expiry other than by rotating `SESSION_SECRET` (which logs
  everyone out).
- The replay guard and scheduler lock are single-process, as noted above.
