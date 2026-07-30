# Ori-Plast Lead Discovery Radar

A local-first **demand-signal opportunity engine** that discovers, analyzes, verifies, enriches, scores and approves leads across **9 lead engines** — domestic live projects, recurring-demand accounts, export buyers, hydroponics, plant guards, siphonic roof drainage, suction hose, water tanks and PVCO/O-PVC — then exports qualified leads to the Ori-Plast **Lead Execution Command Center**.

> This is **not** a CRM and not the follow-up dashboard. It is the upstream lead factory:
> **Discover (query variants) → Prequalify (free rules) → Extract → Analyze (LLM) → Evidence/Stage/Window → Score → Human review → Enrich → Approve → Export.**

## v2: demand signals, not keywords

A search hit is never a lead just because it contains keywords. Every qualified lead carries:
**why-now**, product fit with evidence, project stage (21 stages), procurement window
(immediate → 12 m+ / recurring), evidence signals with source tiers (1–4) and independence
groups, opportunity size, decision chain (Owner → … → Procurement contact), route to market,
and an enrichment recommendation.

- **LLM analysis** (Claude `claude-haiku-4-5`, `ANTHROPIC_API_KEY`): one structured-output call
  per extracted lead produces the full analysis document (~$0.02/lead, hard daily cap, logged
  with real dollar cost in ConnectorLog). Without a key the pipeline falls back to conservative
  keyword rules — rules-only leads structurally cannot reach Hot.
- **Score = code, not LLM**: Need Likelihood /35 + Procurement Timing /25 + Commercial /20 +
  Actionability /20, plus a bounded per-engine modifier (±8, cannot push a weak lead Hot).
  Bands: 85+ Immediate Hot · 75+ Hot · 60+ Qualified/Nurture · 45+ Watchlist · <45 Reject.
- **Hot gates**: ≥2 independent evidence signals, ≥1 Tier-1/2 source, confirmed product fit,
  known window, no unresolved duplicate — otherwise the band demotes to Qualified/Nurture.
- **Weak results never export**: research results / historical evidence are shelved as
  dispositions, and the export has a hard disposition filter.

Engine playbooks (query variant templates, prequal keywords, LLM briefings, scoring modifiers)
live in `src/lib/engines.ts`. Run `npm test` for the scoring/gate regression suite and
`npx tsx scripts/audit.ts` for a data-integrity audit. `MOCK_CONNECTORS=true npx tsx
scripts/e2e-mock.ts <ENGINE> [geography]` exercises the full pipeline with zero credits.

## Core principle: credit control

**Discover broadly, verify cheaply, enrich selectively.**

| Stage | Tool | Gate |
|---|---|---|
| 1. Discovery | Tavily | Query variants per run (default 4), max results per campaign (default 20) |
| 2. Prequalify + pre-score | free (rules) | junk → rejected; no demand signal → research result |
| 3. Extraction | Firecrawl | Prequalified + pre-score ≥ 25, not duplicate, page cap 8/run |
| 4. Analysis | Claude LLM | Extracted page + pre-score ≥ 30, daily cap 25, rules fallback |
| 5. Enrichment | Clay | Score ≥ 75, ≥2 independent signals + window known + product fit, daily cap 5, **user approval required** |
| 6. Person contacts | Apollo | Score ≥ 85, Clay ran first & decision-maker still missing, daily cap 3, **user approval required** |
| 7. Optional | Nimble | Manual only, stubbed in MVP |

A lead can never consume Clay/Apollo/Nimble credits without passing relevance, product-fit, geography and duplicate checks **and** an explicit Approve click in the Enrichment Approval Queue.

No auto-outreach: message drafts (emails, WhatsApp notes) are generated copy-only.

## Getting started

```bash
npm install
npx prisma migrate dev        # creates SQLite db + runs seed (20 default campaigns)
npm run dev                   # http://localhost:3000
```

### Environment (.env)

```
DATABASE_URL="file:./dev.db"
TAVILY_API_KEY=
FIRECRAWL_API_KEY=
CLAY_API_KEY=
CLAY_WEBHOOK_URL=             # Clay table webhook URL (see Clay section)
APOLLO_API_KEY=
NIMBLE_API_KEY=
MOCK_CONNECTORS=true          # test the full pipeline with zero credit spend
```

Keys are never hardcoded or displayed — the Settings page shows presence only. With `MOCK_CONNECTORS=true` every connector returns realistic sample data; override per tool with `MOCK_TAVILY=false` etc.

## Manual v1 workflow

1. **Search Campaigns** → pick a campaign (10 domestic + 10 export are pre-seeded) → **Run now**.
2. **Source Review Queue** → raw Tavily results appear pre-scored. For promising ones (score ≥ 50): **Extract (Firecrawl)** → then **Approve → Lead**. Reject/Watchlist the rest.
3. **Domestic / Export Leads pages** → review converted leads with verified scores, product fit and priority bands (80+ Hot, 60–79 Warm, 40–59 Research More, <40 Reject/Watchlist).
4. **Duplicate Review** → merge or dismiss fuzzy-matched duplicates (merge unions contacts and preserves all source URLs).
5. **Enrichment Queue** → the approval queue shows why enrichment is recommended, the suggested tool and credit impact. **Approve Clay** (or Apollo for top leads) — respecting daily caps.
6. **Contact Review** → keep or reject the contacts enrichment found.
7. Approve leads (lead pages or lead detail) → message drafts are auto-generated (copy-only).
8. **Approved Leads Export** → download the 23-column CSV/Excel compatible with the Lead Command Center. Exported leads flip to "Exported" status.

## Autonomous runs (scheduler)

Discovery can run itself. Give a campaign a **Weekly** or **Monthly** recurrence on the
Search Campaigns page (the Schedule column), then drive the scheduler from any external cron:

```bash
curl -XPOST http://localhost:3000/api/cron/tick -H "x-cron-secret: $CRON_SECRET"
```

Each tick runs every campaign whose interval has elapsed (`isDue`) and whose `[startDate, endDate]`
window is open. It is **idempotent** — a campaign is never re-run within its interval, so an
over-eager cron costs nothing. Drive it from system `cron`, Vercel Cron, or a Claude Code `/loop`.

**Only discovery is automated.** A tick calls `runCampaign` (Tavily → prequalify → pre-score → Source
Review Queue) and nothing downstream: Firecrawl, Clay, and Apollo credits are never spent
autonomously. Enrichment stays 100% human-approved. Leave `CRON_SECRET` blank for open local access;
set it in production so only your cron can trigger runs.

## Evaluation

Four scripts, answering four different questions. They are separate because they
fail separately, and because only two of them are free to run.

| Command | Question | Cost |
|---|---|---|
| `npm run eval:leads` | Does scoring behave on the historical benchmark? | free |
| `npm run benchmark:label` | How many human labels exist, and export/import them | free |
| `npm run eval:live` | Is the repaired pipeline *correct* end to end — does a lead reload with the score it was given? | real credit, 2 campaigns |
| `npm run eval:engines` | Which of the 14 engines actually *finds* live buying events, and where do the rest die? | real credit, 14 campaigns |

```bash
npm run eval:engines -- --dry-run                      # exact queries + cost ceiling, spends nothing
npm run eval:engines -- --yes                          # run all 14
npm run eval:engines -- --engines=PVCO,HDPE_MDPE --yes # narrow the set
npm run eval:engines -- --cleanup                      # delete everything it created
```

`--yes` is required: fourteen engines against live providers is a decision, not a
side effect of running a script. `--dry-run` prints the exact query every engine
would issue, which is where a bad query is cheapest to catch.

**No precision or recall figure comes out of any of these.** Both are defined
against human labels, and `npm run benchmark:label status` will tell you there
are none (0 of the 25 confirmed positives required). A Tier-A count is a count of
leads that passed the gates — a statement about the rules, not about whether the
lead was any good. Reporting the first as the second is the substitution this
rebuild exists to stop.

## What is live vs stubbed

| Connector | Status |
|---|---|
| **Tavily** | Live API implemented (`POST api.tavily.com/search`) + mock. Needs API-key smoke test. |
| **Firecrawl** | Live API implemented (`POST api.firecrawl.dev/v1/scrape`) + mock. Needs API-key smoke test. |
| **Clay** | Webhook-push integration (Clay has no general REST enrich endpoint). Outbound: POST to your Clay table webhook. Inbound: Clay HTTP-API column posts enriched contacts back to `/api/webhooks/clay` with `{ leadId, contacts: [...] }`. Fully working in mock; live needs a Clay table set up. |
| **Apollo** | Live people-search implemented (`mixed_people/search`, restricted to the 8 target personas) + mock. Needs API-key test. |
| **Nimble** | Deliberate stub — interface ready, manual-only, returns "not implemented" in live mode. |

## Architecture

- **Next.js 15 (App Router) + TypeScript + Tailwind 4**, SQLite via **Prisma 6**.
- `src/services/` — connector layer (tavily, firecrawl, clay, apollo, nimble) + pipeline logic (scoring, productMatching, verification, deduplication, creditControl, messageGeneration, export, pipeline orchestrator).
- `src/lib/constants.ts` — product-fit rules, priority geographies, statuses, personas, catalogue mapping.
- Every connector call is logged to `ConnectorLog` (drives the credit dashboard and daily limits). Raw API responses are preserved on `RawSearchResult`, `SourcePage`, `EnrichmentRun` for audit.
- Scheduling is intentionally absent in v1; campaign runs are one POST (`/api/campaigns/:id/run`), so a cron/queue can be added later without refactoring.
