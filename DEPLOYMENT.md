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
  instances as-is.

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

Revert the branch and redeploy. The v3 columns were added additively with
defaults, and `score` / `priorityBand` were kept populated throughout, so a
rolled-back application reads the old columns unchanged and needs no data repair.

To roll back a scoring-policy change specifically: bump
`SCORING_POLICY_VERSION` in `src/lib/scoringPolicy.ts` and re-run analysis. The
version is stamped on every score row, so mixed-policy data is always
identifiable and a partial re-score is never ambiguous.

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
