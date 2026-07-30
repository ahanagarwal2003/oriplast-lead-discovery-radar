# Deployment

## Moving from SQLite to PostgreSQL

SQLite is a single-writer, single-file database. It is fine for the local-first
build, and wrong for a shared deployment: concurrent writes serialise on a
file lock, and the credit reservations and scheduler locks added in Phase 6
assume real concurrency to be worth anything.

Nothing in the application code is SQLite-specific — the two mechanisms that
could have been (reservations and locks) were deliberately built on plain unique
constraints rather than `SELECT … FOR UPDATE` or advisory-lock functions, so they
behave identically on both engines.

### 1. Point the datasource at PostgreSQL

```prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

```bash
DATABASE_URL="postgresql://user:pass@host:5432/oriplast?schema=public"
```

### 2. Regenerate the migration history

SQLite and PostgreSQL migrations are not interchangeable — the emitted DDL
differs. Do **not** try to replay `prisma/migrations` against PostgreSQL.

```bash
mv prisma/migrations prisma/migrations.sqlite   # keep for reference
npx prisma migrate dev --name init_postgres     # regenerate from schema.prisma
```

### 3. Enum-like columns

The schema comment at the top of `schema.prisma` explains that status fields are
`String` rather than Prisma enums *because SQLite does not support enums*. On
PostgreSQL they can become real enums, which moves a class of bad-value bug from
the `scripts/audit.ts` checks into the database itself. This is optional and
requires a data migration; the audit script covers it in the meantime.

### 4. Things to revisit once there is more than one instance

- **Webhook replay guard** (`clayNonceStore`) is in-memory, so each instance has
  its own view. Two instances would each accept the same replayed request once.
  Move it to a table or Redis.
- **Scheduler lock** already uses a database row, so it works across instances
  as-is.
- **Credit reservations** already use a unique constraint, so they work across
  instances as-is. Note the constraint is now
  `(tool, action, scope, scopeKey, slot)` — the scope distinguishes a daily
  provider cap from a per-campaign budget, which are separate ceilings a single
  spend can be subject to at once.

### 5. Backup, restore and rollback

**This procedure is documented, not executed.** No PostgreSQL instance was
available during the v4 work, so nothing below has been run against a real
server. Treat it as a plan to validate, not a verified runbook, and do not claim
SQLite is production-ready for shared multi-user deployment in the meantime.

Before migrating:

```bash
cp prisma/dev.db "backups/dev.db.$(date +%Y%m%d-%H%M%S)-pre-postgres.bak"
```

Backing up PostgreSQL:

```bash
pg_dump --format=custom --no-owner "$DATABASE_URL" > backups/oriplast-$(date +%Y%m%d-%H%M%S).dump
```

Restoring:

```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" backups/<file>.dump
```

Rolling back the migration itself: keep the SQLite file. Because the cutover is a
provider switch plus a fresh `migrate dev`, the rollback is to revert
`schema.prisma`, restore `DATABASE_URL` to the SQLite path and redeploy — the
SQLite database is untouched by the PostgreSQL work as long as no writes were
directed at it during the cutover window.

**Test against PostgreSQL before trusting it**, specifically the four things that
depend on database behaviour rather than application logic:

1. Concurrent campaign claims — two ticks against one due campaign.
2. Credit reservations under contention, including a released reservation
   followed by a new one *(this is the case that broke on SQLite: see
   `creditReservations.test.ts`)*.
3. Account and opportunity deduplication with the blocking keys.
4. A signed Clay callback delivered twice.

## Environment

See `.env.example`. The variables that change behaviour rather than just enabling
a connector:

| Variable | Effect if unset |
| --- | --- |
| `SESSION_SECRET` | **Authentication is off** — every route is open |
| `CLAY_WEBHOOK_SECRET` | Clay callbacks are rejected (fails closed) |
| `CRON_SECRET` | `/api/cron/tick` is open |
| `MOCK_CONNECTORS` | Real API calls are made and real credit is spent |

## Deploy

```bash
npx prisma migrate deploy
npx tsx scripts/backfill-keys.ts   # only needed once, after upgrading from pre-Phase-4
npm run build
npm start
```

`backfill-keys.ts` populates the entity-resolution blocking keys. Until an
account has one it is invisible to every duplicate check, because blocking
matches on shared keys and NULL shares nothing. It is safe to re-run.

## Rollback

Revert the branch and redeploy. Every v3 and v4 column was added additively with
a default, and `score` / `priorityBand` are kept populated throughout, so a
rolled-back application reads the old columns unchanged and needs no data repair.

To roll back a scoring-policy change specifically: bump
`SCORING_POLICY_VERSION` in `src/lib/scoringPolicy.ts` and re-run analysis. The
version is stamped on every score row, so mixed-policy data is always
identifiable and a partial re-score is never ambiguous.

### Rolling out v4.0.0

Expect scores to move **once** on the first re-score after deploy, then stay put.
A lead written before the `v4_qualification_inputs_and_official_match` migration
has empty qualification columns; its first re-score backfills them from the same
derivations that produce a fresh score, and the number may change because the
evidence feeding it is now complete rather than partially dropped. Subsequent
re-scores are stable — that is what `roundTrip.test.ts` guarantees.

Because of that, re-score a sample before backfilling:

```bash
npx tsx scripts/rescore-leads.ts --limit 25 --dry-run   # preview, writes nothing
npx tsx scripts/rescore-leads.ts --limit 25             # commit the sample
npx tsx scripts/rescore-leads.ts                        # then the rest
```

A representative preview from this branch:

```
  cms238vr  59 → 39  STRATEGIC_ACCOUNT_TO_QUALIFY → RESEARCH_ONLY
```

Downward movement of that shape is expected — the stricter concrete-action gate
plus evidence that no longer loses its claim text and dates on reload.

`scorePolicyVersion` on each row says which policy produced it, so a partial
backfill is always identifiable and can be resumed.

Two behaviour changes will be visible to reviewers immediately, and both are
intended:

- **Public-sector tenders now appear in the review queue.** They were previously
  deleted at prequalification.
- **Some leads lose `GATE_CONCRETE_ACTION`.** It used to pass on route type
  alone and now applies the entity-specificity test. This can only lower a
  lead's class, never raise it.

## Verification

```bash
npm run verify              # typecheck + lint + tests
npx prisma validate
npx tsx scripts/audit.ts    # data-integrity checks
npm run build
npm run benchmark:build     # rebuild the labelled corpus from benchmarks/raw/
npm run eval:leads          # regenerate reports/lead-quality-*.json
```

CI (`.github/workflows/ci.yml`) runs all of this on every push and pull request,
with authentication **enabled**, so the middleware and role guards are exercised
in their enforcing state rather than only in bypass.
