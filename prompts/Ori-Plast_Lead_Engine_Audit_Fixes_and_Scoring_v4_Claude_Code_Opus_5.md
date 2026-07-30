# Ori-Plast Lead Radar — Audit Fixes, Stronger Discovery and Scoring v4

## Recommended implementation plan

Use this sequence. Do not try to tune weights before fixing evidence flow and pipeline wiring.

### Phase 0 — Protect the working rebuild and establish a baseline

1. Work from the current `feat/lead-quality-rebuild` branch at or after commit `b2e0077`.
2. Create a new branch such as `fix/lead-quality-production-v4`; do not edit `main`.
3. Record the current outputs of tests, type checking, lint, Prisma validation, production build, benchmark evaluation and production dependency audit.
4. Map every API route, scheduler path, enrichment callback, scoring entry point and persistence path.
5. Preserve the current 299 passing tests and add regression tests before changing behaviour.

### Phase 1 — Fix the four merge blockers

1. Persist every evidence attribute so `convert → persist → reload → rescore` is identical.
2. Turn official-source recovery into a real, semantically matched `EvidenceSignal`, not a boolean.
3. Route relevant official government opportunities into tender qualification instead of rejecting them.
4. Enforce role permissions on every sensitive or mutating API route using a fail-closed central guard.

### Phase 2 — Repair live pipeline integration

1. Make v4/v3 scoring the only operational score; remove v2 from return values, enrichment priority, sorting and exports.
2. Re-score after asynchronous Clay callbacks and every material evidence/contact change.
3. Make scheduled campaigns run the complete pipeline: discover → verify → extract → deduplicate → score → classify → queue/deliver.
4. Validate all LLM-generated queries against engine, geography, product, freshness, negative-term and length rules.
5. Fix geography consistency, global result limits, atomic credit reservations and idempotent campaign locks.

### Phase 3 — Improve discovery quality across platforms

1. Search for buying events first and target accounts second.
2. Use official tender/project/import sources for evidence; treat directories and product pages as account-universe sources only.
3. Build a common platform-adapter contract so Tavily, Firecrawl, official tender feeds, trade/import data, uploaded directories, Scrapy/ParseHub files and approved Apollo/Clay enrichment produce traceable, comparable signals.
4. Add engine-specific intent query packs, official-source recovery searches and negative terms.
5. Do not automate restricted-platform scraping or bypass logins, CAPTCHAs or platform terms.

### Phase 4 — Release scoring policy v4

1. Keep account fit separate from opportunity intent.
2. Use deterministic scoring; use Claude only for extraction, classification and semantic matching.
3. Require all Tier-A gates and apply hard score ceilings to weak evidence patterns.
4. Add reason codes, missing-evidence fields and a specific “how to qualify this lead” action.
5. Create a human-labelled positive and negative benchmark. Do not claim precision or recall from negative-only fixtures.

### Phase 5 — Prove business performance

1. Run a live retrieval evaluation across every engine and source family.
2. Measure verified Tier-A precision, recall, evidence completeness, stale-lead rate, action-route coverage, duplicates, cost per verified lead and time to sales action.
3. Capture sales outcomes—contacted, connected, meeting, quotation, sample/trial, vendor registration, order, lost and rejection reason.
4. Tune only against human labels and actual outcomes. Never force a minimum Tier-A count by inflating scores.

### Phase 6 — Production hardening and rollout

1. Resolve or explicitly risk-assess production dependency advisories.
2. Move shared deployment from SQLite to PostgreSQL with migration, backup and rollback instructions.
3. Add CI gates for tests, type checking, lint, build, Prisma migrations, benchmark regressions, permissions and dependency audit.
4. Release behind a scoring-policy flag, re-score a sample first, compare old/new results, then backfill.

---

# Copy-paste master prompt for Claude Code Opus 5

## Role and mission

Act as the principal engineer, retrieval/search architect, applied-LLM engineer, data engineer, security engineer and industrial B2B sales-operations analyst for the **Ori-Plast Lead Discovery Radar**.

Repository:

`https://github.com/ahanagarwal2003/oriplast-lead-discovery-radar`

The current rebuild branch is:

`feat/lead-quality-rebuild`

The audited commit was:

`b2e0077`

Create a new feature/fix branch from the latest version of that rebuild. Do not work directly on `main`, do not discard good existing functionality, and do not push or merge without explicit approval.

Your mission is to:

1. Fix the remaining audit defects.
2. Make the live discovery engines find more genuine, current, actionable opportunities across multiple source types.
3. Replace score suppression alone with a scoring and verification system that can also promote real positive Tier-A leads.
4. Prove the result through round-trip integration tests, positive and negative benchmarks, live retrieval evaluation and clear business metrics.

Do not solve this by merely changing prompt wording, increasing search volume or loosening score thresholds. Trace and repair the full path:

`query generation → retrieval → prequalification → extraction → official-source recovery → evidence persistence → entity/opportunity deduplication → route construction → scoring → classification → enrichment → sales queue → outcome feedback`

The application must help an Ori-Plast salesperson answer:

1. Who is likely to buy?
2. What exact Ori-Plast product or system may they buy?
3. What current evidence proves a need or procurement event?
4. What is the relevant stage and timing?
5. Who or what official route can Ori-Plast approach?
6. What exact action must be taken in the next 24–72 hours?

If these questions cannot be answered with traceable evidence, the record must not be Tier A.

---

## Ori-Plast business context

Ori-Plast is an Indian manufacturer of:

- PVC, uPVC and CPVC pipes and fittings
- SWR, plumbing, drainage and water-management products
- HDPE, MDPE, PERT and PVCO/O-PVC pressure systems
- Siphonic roof-drainage systems
- PLB ducts and infrastructure piping
- Suction hose and other hose products
- Plastic tanks
- Injection-moulded, extruded, fabricated and rotomoulded plastic products
- Selected new products such as tea-sapling guards and specialty fittings

Target routes include:

- Dealers, distributors, stockists, wholesalers and importers
- EPC, civil, MEP, plumbing, irrigation and borewell contractors
- Consultants, architects, project-management consultants and specifiers
- Developers, builders, factories, warehouses, hospitals, malls, airports and institutions
- Government departments, PHED/PHE, water boards, municipal bodies, railways, PSUs and infrastructure authorities
- Project owners, awarded contractors, approved vendors and package subcontractors
- Export distributors, private-label/OEM buyers and project suppliers

Priority domestic markets:

- West Bengal, Odisha, Assam and the Northeast
- Jharkhand, Bihar, Uttar Pradesh
- Chhattisgarh, Madhya Pradesh, Rajasthan
- Andhra Pradesh and Telangana

Priority export markets:

- Bangladesh, Nepal, Bhutan and Sri Lanka
- UAE, Saudi Arabia, Oman and Qatar
- Kenya, Tanzania, Ghana, Nigeria, Uganda, Ethiopia, Rwanda and Mozambique
- Maldives, Bahrain, Kuwait, Mauritius and selected Southeast Asian markets

The goal is not a large database of relevant companies. The goal is a small, defensible queue that sales can convert into calls, meetings, registrations, quotations, trials and orders.

---

## Verified current state

The rebuild is substantial and should be preserved where correct:

- 14 product/signal engines
- Separate account-fit, intent, actionability and evidence concepts
- Eight Tier-A gates
- Score caps for weak-source and stale patterns
- Claim-level evidence schema
- Official tender ingestion
- Improved deduplication
- Authentication foundations
- Outcome capture and benchmark tooling
- CI foundations

At the audited commit:

- 299 of 299 tests passed
- TypeScript passed
- ESLint passed
- Prisma validation passed
- Production build passed
- The branch was 17 commits ahead of `main` with no divergence

However, the benchmark contained no confirmed positive Tier-A records. The new scorer produced:

- 0 Tier A
- 0 Tier B
- 51 strategic accounts
- 42 watchlist signals
- 40 rejected
- 17 research-only

This proves that false-positive suppression improved. It does **not** prove that live discovery, verification and promotion of genuine positive opportunities works.

The two historical workbooks also expose the earlier inflation:

### `oriplast_best_leads_so_far.xlsx`

In `Best_Leads_So_Far`:

- 114 rows
- 94 score at least 75
- Median score is about 82
- 75 rows use `Medium-Low` sources
- 64 high-scoring rows use `Medium-Low` sources
- Only 47 high-scoring rows have an email, phone or mobile
- At least 14 high-scoring rows already had passed deadlines as of 27 July 2026
- Expired aggregator listings, generic project news, product pages and competitor listings can appear near 100

### `Ori-Plast_Export_Lead_Master (2).xlsx`

In `All Export Leads`:

- 25 rows
- 24 score at least 75
- Scores are compressed between 73 and 94
- Many records prove only that a company distributes or imports the category
- A good target account is being confused with a current buying opportunity

Use these workbooks as calibration and false-positive evidence, not as automatic positive ground truth.

---

## Audit findings that must be fixed

### P0.1 — Official-source recovery does not become usable evidence

Current behaviour:

- Stage B can find an official-looking source.
- It records a boolean/diagnostic result.
- It may remove `CAP_AGGREGATOR_UNVERIFIED`.
- It does not reliably persist the recovered official source as claim-level evidence.
- `GATE_CREDIBLE_EVIDENCE` still evaluates the original weak discovery signals.
- The first official-looking search result may be accepted without proving it is the same procurement event.

Inspect at minimum:

- `src/services/verificationFunnel.ts`
- `src/services/pipeline.ts`
- `src/services/leadScoring.ts`
- `src/services/tenderPromotion.ts`
- evidence-related Prisma models and migrations

Required fix:

1. Build an opportunity/event fingerprint using available identifiers:
   - Issuing entity/buyer
   - Project or tender title
   - Tender/NIT/RFQ/reference number
   - Geography
   - Product/material/specification
   - Publication, closing and event dates
   - Project/package value where available
2. Match an official candidate to the discovered event using deterministic identifiers first and semantic matching second.
3. Require at least one unique strong identifier or two independent matching attributes. Reject matches with conflicting tender numbers, locations, dates or buyers.
4. Store match confidence, matched fields, conflicts and the reason for acceptance/rejection.
5. Persist an accepted official source as a new, distinct `EvidenceSignal`.
6. Populate all evidence attributes, including:
   - `claimText`
   - `title`
   - `description`
   - `sourceUrl`
   - `canonicalUrl`
   - `sourceDomain`
   - `sourceTier`
   - `sourceRole`
   - `publishedDate`
   - `eventDate`
   - `accessedDate`
   - `dateCertainty`
   - `contentHash`
   - `syndicationGroup`
   - `independentSignalGroup`
   - `factOrInference`
   - `contradicted`
   - product, company, timing and stage relevance
   - exact claims it proves
7. Re-score only after the official evidence is committed.
8. Do not lift the aggregator cap merely because an official domain appeared in search results.

Add positive and negative semantic-match fixtures, including similar tender titles from different states, years and authorities.

### P0.2 — Persistence and reanalysis are not score-stable

Current behaviour:

The initial analysis can include:

- `claimText`
- `eventDate`
- `dateCertainty`
- `sourceRole`
- `canonicalUrl`
- `syndicationGroup`
- `contradicted`

`applyAnalysis()` does not reliably persist every field. Later reload/rescore uses incomplete evidence and can change caps, gates and class even though the facts did not change.

Inspect at minimum:

- `src/services/llmInference.ts`
- `src/services/qualificationInputs.ts`
- `src/services/scoring.ts`
- `src/services/leadScoring.ts`
- `prisma/schema.prisma`

Required fix:

1. Create one canonical typed mapper for analysis evidence → Prisma create/update input.
2. Create one canonical mapper for persisted evidence → scorer input.
3. Avoid separate incomplete mappings in conversion, review, tender promotion and reanalysis paths.
4. Store evidence and score in a transaction when practical.
5. Preserve null versus unknown deliberately. Never replace unknown geography, date or role with a confident default.
6. Add the mandatory integration invariant:

`convert → persist → reload → rescore`

must produce the same:

- Dimension scores
- Uncapped priority
- Final priority
- Gates
- Caps
- Penalties
- Class
- Reason codes
- Missing fields
- Policy version

Also test:

- Reanalysis
- Manual evidence edit
- Official-source recovery
- Tender promotion
- Clay callback
- Apollo enrichment
- Import conversion

### P0.3 — Official government opportunities are still deleted

Current behaviour:

- The LLM prequalification prompt says government-only tenders are irrelevant without a private EPC route.
- The live pipeline categorically rejects the `GOVERNMENT` verdict.
- Real PHED, water-board, municipal, JJM, AMRUT, railway, PSU and infrastructure tenders can be deleted before tender qualification.

Inspect at minimum:

- `src/services/llmInference.ts`
- `src/services/pipeline.ts`
- `src/services/verification.ts`
- tender ingestion/promotion services

Required fix:

1. Separate `issuer/entity type` from `commercial relevance`.
2. A government issuer must not be a rejection reason.
3. Route official or plausibly official government results into the tender workflow.
4. Determine the addressable route:
   - Direct manufacturer bid
   - Approved-make/vendor registration
   - Awarded EPC/contractor supply
   - Subcontractor/package route
   - Consultant/specification route
   - Dealer/channel supply
5. Reject or demote only when:
   - Product/scope is irrelevant
   - Tender is expired/cancelled with no verified extension/rebid
   - Ori-Plast is ineligible and no practical indirect route exists
   - Evidence is insufficient
   - The result is a generic search/category page
6. Preserve government records even when the contractor is not known yet; classify them appropriately and generate an evidence-uplift task.

Add fixtures for:

- Live official PHED pipe tender
- Live tender with approved-make restriction
- Awarded EPC project with open material procurement
- Expired tender
- Unrelated civil tender
- Generic tender aggregator page

### P0.4 — Role permissions are not consistently enforced

Current behaviour:

- Authentication exists.
- Only a small minority of API route files call `requirePermission`.
- Campaigns, queries, paid extraction, conversions, imports, evidence changes, exports and propensity actions can bypass the intended role matrix.

Required fix:

1. Inventory every API endpoint with:
   - HTTP method
   - Read/write status
   - Credit-spending status
   - Data sensitivity
   - Required permission
2. Create or standardise a central fail-closed route guard such as `withPermission`.
3. Require explicit permission for every mutating or sensitive route.
4. Ensure newly added mutating routes fail tests if no permission is declared.
5. Enforce at least:

| Capability | Admin | Reviewer | Sales User |
|---|---:|---:|---:|
| Manage users, settings, secrets and credit caps | Yes | No | No |
| Create/run/schedule campaigns | Yes | Configurable | No |
| Spend Tavily/Firecrawl/LLM/Apollo/Clay credits | Yes | Only explicitly allowed actions | No |
| Verify/edit evidence and approve/reject leads | Yes | Yes | No |
| Approve paid enrichment | Yes | No by default | No |
| View assigned leads | Yes | Yes | Yes |
| Record contact status and sales outcomes | Yes | Yes | Yes for assigned leads |
| Export all contacts/leads | Yes | Configurable | Assigned records only or no |
| Train/activate scoring policy | Yes | Review only | No |

6. Keep middleware and server runtime compatibility safe.
7. Add route-by-route authorization tests for anonymous, Sales User, Reviewer and Admin.
8. Verify Clay callbacks with HMAC signature, timestamp freshness, replay protection and idempotency. Fail closed when secrets are missing in production.

---

## P1 integration defects that must also be fixed

### 1. Make the latest scorer the sole operational source of truth

Current conversion can persist the new score while returning v2 and using v2 for enrichment priority.

Required:

- Introduce scoring policy `v4.0.0` after the fixes.
- Use one score/class object in API responses, persistence, sorting, campaign output, enrichment priority, review queues and exports.
- Keep legacy values only for migration/rollback display, clearly named as legacy.
- Add contract tests proving the returned score equals the persisted score.

### 2. Re-score after asynchronous enrichment

Clay callback data can improve contact route and actionability but does not consistently trigger a score refresh.

Required:

- Make callback handling idempotent.
- Store contacts first.
- Validate contact provenance and verification status.
- Recompute actionability, missing fields, next action and class.
- Write a score history event showing why the score changed.
- Do the same for Apollo and manual contact/evidence changes.
- Never let contactability alone create buying intent or Tier A.

### 3. Complete scheduled campaigns

Current scheduled campaigns can stop at raw Tavily/source review.

Required end-to-end scheduler:

1. Claim a due campaign atomically.
2. Generate and validate queries.
3. Retrieve within global result and credit budgets.
4. Prequalify without deleting valid government/tender routes.
5. Extract evidence.
6. Recover and match official sources.
7. Resolve entity and opportunity duplicates.
8. Construct the sales/registration/tender route.
9. Persist evidence.
10. Score and classify.
11. Queue Tier A, Tier B and evidence-uplift work separately.
12. Deliver a concise run summary and failure diagnostics.
13. Release/complete the run lock.

Retries must be idempotent. A retry must not double-spend credits or duplicate leads.

### 4. Govern LLM-generated queries

Current deterministic queries receive safeguards; LLM-generated searches can bypass them.

Create a common query validator/normaliser applied to every query source:

- Correct engine/product vocabulary
- Required geography or explicit export market
- Intent terms where opportunity discovery is intended
- Freshness/date constraints
- Negative terms for jobs, training, PDFs with no procurement context, generic definitions, retail listings, competitor catalogues and irrelevant materials
- Length and token limits
- Duplicate/near-duplicate removal
- Unsupported operator removal
- Source-domain allow/deny handling
- No accidental India anchoring for export campaigns
- No unrestricted queries that only ask for “PVC companies” or “pipe suppliers”

Store the query, source, engine, validation changes and retrieval outcome for later evaluation.

### 5. Fix geography consistency

Required:

- Create one canonical geography resolution service.
- Keep `company headquarters`, `project location`, `delivery location`, `tender authority location` and `market/country` as separate fields.
- Never silently default unknown geography to India.
- Ensure `Account`, `DiscoveredLead`, evidence, filters and exports agree or explicitly show different field meanings.
- Add domestic/export regression tests.

### 6. Make all credit reservations atomic

Cover Tavily, Firecrawl, Claude/LLM, Nimble, Apollo, Clay and campaign-level budgets.

Required:

- Reserve before spend.
- Commit actual cost after completion.
- Release or reconcile failed/partial requests.
- Use idempotency keys.
- Prevent simultaneous requests from exceeding user, campaign, provider and daily caps.
- Record provider, operation, estimated units, actual units, status and linked campaign/run.

### 7. Enforce one global campaign result ceiling

The per-query minimum must not exceed `maxResults`.

Required:

- Allocate a remaining-result budget before each query.
- Stop retrieval/storage when the global cap is reached.
- Deduplicate before consuming the final stored-result allowance where possible.
- Test small caps, many queries, retries and parallel runs.

### 8. Complete shared-deployment readiness

Required:

- Migrate production/shared deployment to PostgreSQL.
- Keep a documented local/test strategy.
- Add migrations, indexes, backup, restore and rollback instructions.
- Test concurrent campaign claims, credit reservations, deduplication and callbacks against PostgreSQL.
- Do not claim SQLite is production-ready for shared multi-user deployment.

### 9. Resolve dependency audit drift

The audited production chain reported 15 advisories: 14 high and 1 moderate, while documentation described fewer.

Required:

- Re-run `npm audit --omit=dev`.
- Trace every advisory to the actual dependency path.
- Upgrade, replace or isolate vulnerable packages without using `--force` blindly.
- If no safe fix exists, document exploitability, exposure, compensating control, owner and review/expiry date.
- Make CI compare current audit output to the documented risk register.
- Fail CI on new critical/high production advisories unless explicitly time-bound and approved.

---

## Discovery architecture: find actual buying events across platforms

### Core principle

Use two separate discovery modes:

1. **Opportunity discovery** — find a current buying event.
2. **Target-account discovery** — find structurally attractive organisations to qualify or canvass.

Never allow target-account evidence alone to become a live Tier-A opportunity.

### Unified platform adapter

Create a typed `RawSignal`/`SourceCandidate` contract that every connector or import path must populate:

- Provider/platform
- Retrieval method
- Query/campaign/run
- Original URL and canonical URL
- Title and raw snippet
- Retrieved/accessed date
- Published date and certainty
- Event date/deadline and certainty
- Named entity
- Geography fields
- Product/material/application claims
- Source role and source tier
- Expected evidence type
- Content hash
- Syndication group
- Provider result ID
- Cost/credit record
- Extraction status
- Compliance/permission provenance

Adapters should include, where already available or legally/contractually allowed:

- Tavily search
- Firecrawl extraction
- Official tender/notice feeds and uploaded official data
- Public project/award/clearance sources
- Trade/import data supplied by the user or authorised provider
- Public company and procurement pages
- Uploaded CSV/XLSX directories
- Scrapy/ParseHub files supplied by the user
- Trade-fair/exhibitor/visitor files supplied by the user
- Apollo and Clay enrichment only after human approval
- LinkedIn Sales Navigator and UpLead exports/imports through approved user workflows

Do not:

- Scrape behind authentication without an approved integration
- Bypass CAPTCHAs or technical restrictions
- Pretend a manual/import-based source is live automation
- Treat Apollo/Clay contact enrichment as proof of buying intent

### Source roles

Use source roles explicitly:

| Source family | Main use | Can independently prove Tier-A intent? |
|---|---|---:|
| Official tender/NIT/BOQ/RFQ/award | Opportunity evidence | Yes, if matched and current |
| Buyer/owner/EPC procurement page | Opportunity or route evidence | Yes |
| Recent verified import shipment pattern | Opportunity-intent evidence | Yes, subject to recency and entity match |
| Owner/EPC/consultant project announcement | Project-stage evidence | Sometimes; must prove addressable scope/stage |
| Reputable trade publication | Discovery/corroboration | Usually not alone |
| Tender aggregator | Discovery | No, until official/corroborated |
| Company product/catalogue page | Account fit | No |
| Directory/marketplace/Maps listing | Account universe/contact route | No |
| Social/LinkedIn post | Discovery/corroboration | No alone, except an explicit verified buyer request |
| Apollo/Clay contact | Action route | No buying intent |
| LLM inference | Extraction/classification hypothesis | Never evidence |

### Intent-first query packs

For each engine, create query families around buying signals—not merely product nouns.

Examples:

- `"PVC-O" OR PVCO OR "oriented PVC" AND (tender OR BOQ OR RFQ OR approved make OR transmission main)`
- `(CPVC OR uPVC OR SWR) AND (MEP tender OR plumbing package OR vendor registration OR material procurement)`
- `(HDPE OR MDPE) AND (water supply OR gas distribution OR irrigation) AND (award OR contractor OR procurement OR BOQ)`
- `"siphonic drainage" AND (warehouse OR airport OR industrial shed OR high-rise) AND (consultant OR contractor OR tender OR package)`
- `("suction hose" OR layflat OR lapeta) AND (importer OR distributor) AND (shipment OR sourcing OR private label OR RFQ)`
- `(new plant OR capacity expansion OR industrial project) AND (water system OR drainage OR process piping) AND (EPC OR package OR procurement)`
- Export: `(buyer/importer/distributor name or category) AND (recent shipment OR sourcing OR supplier registration OR new branch OR product expansion)`

Every engine must define:

- Positive trigger terms
- Product/material/specification aliases
- Target buyer/route terms
- Official-source domains
- Negative terms
- Freshness window
- Geography rules
- Expected evidence types
- Extraction schema
- Disqualifiers
- Escalation/verification searches

### Engine-specific trigger packs

At minimum cover:

1. PVCO/O-PVC water transmission
2. uPVC/PVC pressure and plumbing
3. CPVC hot/cold plumbing
4. SWR and silent drainage
5. HDPE/MDPE water, irrigation and gas
6. PLB telecom duct
7. Siphonic roof drainage
8. Industrial/project piping
9. Dealers/distributors/stockists
10. Export importers/private-label buyers
11. Irrigation/borewell/agri
12. Hoses, suction hose and layflat/lapeta
13. Tanks/water management
14. New/specialty products

Do not use identical weights, triggers or freshness assumptions for every engine.

Examples:

- A government tender may be fresh if its submission deadline is open.
- A project award may remain actionable while material procurement is pending.
- Import intent should depend on shipment recency, frequency, supplier concentration and product match.
- A distributor opening a new branch/category can be a current trigger.
- A product listing without a sourcing event remains only account-fit evidence.

---

## Scoring policy v4

### Design rules

1. The final score must be deterministic, versioned and fully traceable.
2. Claude may extract facts, classify text and compare source/event semantics. Claude must not directly assign the final score or Tier.
3. Missing evidence scores zero or unknown; it must not receive a favourable default.
4. Independent evidence means independent origin, not six websites syndicating one story.
5. The lowest applicable hard cap wins.
6. Gates decide eligibility; score ranks eligible records.
7. Account fit must never compensate for absent buying intent.
8. A named contact improves route/actionability, not intent.
9. A large project value improves commercial attractiveness only after product scope and procurement stage are proven.
10. Keep opportunity scoring separate from strategic-account propensity.

### Recommended dimensions

Store every dimension on a 0–100 scale:

| Dimension | Weight | Meaning |
|---|---:|---|
| Account Fit | 15% | Structural match with Ori-Plast products, market and buyer type |
| Opportunity Intent | 30% | Strength of the current buying/procurement trigger |
| Evidence Confidence | 20% | Authority, independence, completeness and consistency of proof |
| Timing/Freshness | 10% | Whether Ori-Plast can still influence or supply |
| Actionability/Route | 15% | Practical route, owner and next action |
| Commercial Attractiveness | 10% | Addressable volume/value, repeatability, logistics and strategic fit |

Suggested uncapped formula:

`0.15 × Fit + 0.30 × Intent + 0.20 × Evidence + 0.10 × Timing + 0.15 × Actionability + 0.10 × Commercial`

Validate these weights against labelled data. Keep them in a central policy file—not scattered magic numbers.

### Opportunity intent anchors

Use explicit anchors rather than vague LLM scores:

- 90–100: Live, matched official RFQ/NIT/BOQ or explicit buyer request with exact addressable product
- 75–89: Current project/package procurement or repeated recent imports with strong product/entity match
- 55–74: Credible upcoming procurement signal but one material timing/route detail needs confirmation
- 30–54: Early project/account signal with plausible future need
- 1–29: Category relevance, stocking/importing history or generic expansion without a current buying event
- 0: No buying signal or contradicted/irrelevant

### Evidence-confidence anchors

- 90–100: Matched official/primary source with complete identifiers and no contradiction
- 75–89: Authoritative primary source plus independent corroboration
- 60–74: Two credible independent sources with no accessible primary source
- 35–59: One credible secondary source or official source missing material fields
- 15–34: Aggregator, social post, directory or unverified trade-data claim
- 0–14: Unknown source, reconstructed claim, LLM inference or contradiction

### Timing anchors

Evaluate influenceability, not only publication date:

- Open tender/RFQ with at least a practical response window
- Awarded project with material procurement not yet closed
- Future vendor-registration/specification milestone
- Recent, recurring import activity
- Verified extension/rebid

Expired, completed or cancelled events must not receive freshness points unless a new official event exists.

### Actionability anchors

High actionability requires:

- A verified official bid/registration route, or
- A named decision-maker/department with a verified channel, or
- A clearly identified awarded EPC/contractor/consultant route

Also require:

- Assigned sales owner
- Specific next action
- Required document/catalogue/quote/registration pack
- Due date
- Reason the action is appropriate

“Contact the company” is not an acceptable next action.

### Mandatory Tier-A gates

A `TIER_A_LIVE_OPPORTUNITY` must pass all:

1. `GATE_NAMED_ENTITY`
2. `GATE_CURRENT_TRIGGER`
3. `GATE_PRODUCT_FIT`
4. `GATE_FRESHNESS`
5. `GATE_CREDIBLE_EVIDENCE`
6. `GATE_COMMERCIAL_ROUTE`
7. `GATE_CONCRETE_ACTION`
8. `GATE_NO_DISQUALIFIER`

Recommended Tier-A threshold:

- Final priority `>= 80`
- All eight gates passed
- Opportunity Intent `>= 70`
- Evidence Confidence `>= 70`
- Timing `>= 60`
- Actionability `>= 60`

Do not promote a lead merely to meet a daily quota.

### Tier B

`TIER_B_QUALIFIED_OPPORTUNITY` should require:

- A real current trigger
- Product fit
- At least credible evidence
- No hard disqualifier
- Final priority generally `65–79`
- At most one recoverable missing element such as named contact or exact quantity

A record lacking a current trigger is not Tier B. It belongs in strategic account, watchlist or research.

### Separate strategic account score

Create or preserve a separate `StrategicAccountScore`/propensity score for:

- Category fit
- Market size
- Geographic fit
- Channel reach
- Import/distribution history
- Product breadth
- Competitive position
- Reachability

This score is used for canvassing and enrichment queues. It must not be merged into live-opportunity Tier A/B.

### Hard caps

Apply the lowest relevant ceiling:

| Pattern | Maximum final priority |
|---|---:|
| Product/catalogue/stockist listing with no buying event | 35 |
| Generic directory/Maps/marketplace company listing | 30 |
| Generic project/news/social post without product package and procurement stage | 45 |
| Only a tender aggregator/category/search page | 55 |
| Only one weak/unverified source | 49 |
| Unknown event date and no stage evidence | 59 |
| No commercial route | 64 |
| No addressable product evidence | 39 |
| Expired/cancelled tender with no official extension/rebid | 25 |
| Competitor/manufacturer with no OEM/private-label demand | 30 |
| Reconstructed or “not preserved” evidence | 35 |
| Contradicted entity/event match | 20 or reject |
| Duplicate opportunity | Reject/merge |

Do not treat these caps as arbitrary deductions. Persist the reason, evidence needed to lift the cap and the policy version.

### Score explanations

Every result must expose:

- Dimension scores
- Uncapped score
- Applied cap and final score
- Passed/failed gates
- Evidence used for each claim
- Missing or uncertain fields
- Contradictions
- Class
- Why it is or is not Tier A
- Exact uplift action
- Scoring policy version
- Score history

---

## Evidence and entity rules

### Claim-level evidence

Represent claims separately:

- Entity identity
- Product/material requirement
- Buying/procurement trigger
- Project/tender stage
- Timing/deadline
- Value/quantity
- Commercial route
- Contact identity and role

Each claim must reference one or more evidence signals. Do not allow a single generic URL to prove every claim.

### Source independence

Normalise:

- Canonical URL
- Content hash
- Publisher/origin
- Syndication group
- Tender/reference number

Multiple mirrors of the same notice count once.

### Date certainty

Keep separate:

- Published date
- Event date
- Tender closing date
- Project milestone date
- Accessed date

Do not use “accessed today” as evidence that the underlying event is current.

### Account versus opportunity deduplication

- One account may have multiple legitimate opportunities.
- One procurement event mirrored across sources is one opportunity.
- Use domain, official IDs, phone/email, normalised names and geography for account blocking.
- Use tender/reference number, project/package, buyer, product and dates for opportunity fingerprints.
- Merges must be auditable and reversible.

---

## Benchmark and evaluation requirements

### Historical benchmark

Retain the current 150-case benchmark and provenance.

The current label file has only a partial set of negative/rule labels and no confirmed positive Tier-A cases. Do not report production precision, recall or false-positive rate from this set alone.

Required improvements:

1. Preserve workbook, sheet and row provenance.
2. Keep LLM/scorer outputs separate from human labels.
3. Never auto-label a case using the same rules being tested.
4. Add a manual labelling workflow or export with:
   - Correct class
   - Is there a live buying event?
   - Product fit
   - Evidence authority
   - Freshness
   - Actionable route
   - Correct reject/demotion reason
   - Reviewer
   - Review date
   - Notes
5. Build a balanced evaluation set containing:
   - At least 25 human-confirmed positive Tier-A/Tier-B opportunities
   - At least 75 negatives/borderline/strategic-account cases
   - Coverage across domestic tenders, private projects, export/import signals, dealers and product engines
6. Until human positives exist, synthetic positive fixtures may test code paths but must be labelled `SYNTHETIC_TEST_ONLY` and must not be used for business-performance claims.

### Live retrieval evaluation

Create a repeatable evaluation script that runs a controlled sample across all engines and records:

- Queries issued
- Source/platform
- Raw results
- Extraction success
- Official-source recovery success
- Entity/event match confidence
- Duplicates
- Score/class
- Credits/cost
- Latency
- Human review label

Do not expose secrets or paid-provider content in committed fixtures.

### Acceptance metrics

The implementation is ready for review only when:

#### Correctness

- `convert → persist → reload → rescore` stability is 100%
- Returned score equals persisted score in every flow
- Zero official, relevant government opportunities are rejected merely for being government-issued
- Zero expired/unverified tenders in Tier A
- Zero product/catalogue/directory pages in Tier A
- Zero aggregator-only pages in Tier A
- Zero Tier-A records without a commercial route and concrete next action
- Every score is reproducible with the same `asOfDate` and policy version

#### Retrieval quality

On a human-reviewed live sample:

- Tier-A precision `>= 80%`
- Tier-A/Tier-B recall `>= 70%` on the labelled positive set
- Evidence citation completeness `= 100%` for Tier A
- Actionable route coverage `>= 90%` for Tier A
- Stale/cancelled rate in Tier A `= 0%`
- Duplicate opportunity rate `< 3%`
- Unknown event date in Tier A `< 5%`

Do not require a fixed number of Tier-A leads per day. Genuine opportunity supply varies. Report zero when none qualify and show which verification stages failed.

#### Security and operations

- Every sensitive/mutating API route has an explicit permission test
- Paid-provider credits cannot exceed caps under concurrent requests
- Scheduler overlap does not duplicate runs or spend
- Clay callback is signed, fresh, replay-safe, idempotent and re-scores
- Production build and migrations pass against PostgreSQL
- CI reports dependency risks accurately

#### Business tracking

Dashboard must show by engine/platform:

- Raw results
- Verified opportunities
- Tier A and Tier B
- Precision after human review
- Evidence-recovery rate
- Contact/route coverage
- Time to first sales action
- Meeting, quotation, trial, registration and order conversion
- Cost per verified opportunity
- Revenue and gross margin where available
- Top rejection reasons

---

## Outcome learning and scoring calibration

Use outcome data only after it is sufficiently complete.

Required:

1. Capture immutable funnel transitions:
   - Approved
   - Assigned
   - Contact attempted
   - Connected
   - Meeting
   - RFQ received
   - Quotation
   - Sample/trial
   - Vendor registration
   - Negotiation
   - Order won
   - Lost
   - Rejected
2. Require structured rejection/loss reasons.
3. Keep human labels and sales outcomes separate from model predictions.
4. Do not train on the old inflated score.
5. Do not automatically activate learned weights.
6. When enough labelled outcomes exist:
   - Use time-based train/validation splits
   - Evaluate calibration and precision by engine
   - Detect leakage
   - Compare against deterministic v4 baseline
   - Require Admin approval before activating a new policy
7. Show scoring-policy version on every lead and outcome report.

---

## Required tests

Add or update tests for at least:

### Evidence

- Official source accepted for the same event
- Official source rejected for a similar but different event
- Conflicting tender number
- Conflicting state/buyer/date
- Syndicated mirrors count once
- Contradicted evidence applies disqualifier/cap
- Exact claim-to-evidence trace

### Persistence

- Full evidence field round trip
- Convert/persist/reload/rescore stability
- Reanalysis stability
- Tender promotion stability
- Manual edit rescore
- Clay callback rescore
- Apollo/manual enrichment rescore

### Government routes

- Live official tender retained
- Government issuer with direct bid route
- Government issuer with awarded EPC route
- Approved-make restriction
- Ineligible direct bid but valid contractor route
- Expired/cancelled tender demoted
- Irrelevant civil tender rejected

### Scoring

- Positive Tier-A fixture passes all gates
- Product listing cannot pass Tier A
- Strategic distributor with no trigger is not Tier A/B
- Recent repeated import pattern can become qualified
- Contact alone does not add intent
- High project value cannot compensate for no product scope
- Weak source cannot be promoted by high account fit
- Lowest cap wins
- Same inputs and `asOfDate` produce identical output
- v4 returned score equals persisted/operational score

### Queries

- LLM and deterministic queries use the same validator
- Domestic geography is present
- Export queries do not default to India
- Negative terms enforced
- Duplicate variants removed
- Engine/product vocabulary enforced

### Scheduler and budgets

- Full end-to-end scheduled run
- Overlap lock
- Retry idempotency
- Global `maxResults`
- Atomic reservations for every paid provider
- Failed reservation reconciliation

### Security

- Anonymous access
- Sales User permissions
- Reviewer permissions
- Admin permissions
- Missing permission declaration fails
- Signed/unsigned/stale/replayed Clay callbacks
- Assigned-record export restrictions

### Geography and deduplication

- Export importer not stored as India
- Project and company geographies remain distinct
- Same account with two opportunities remains two
- Same tender from multiple sources becomes one
- Reversible merge audit

---

## Working procedure

### Step 1 — Inspect and report

Before editing:

1. Confirm current branch, commit and working-tree status.
2. Inspect the current implementations and verify whether line locations have moved.
3. Run:

```bash
npm ci
npm run typecheck
npm run lint
npm test
npx prisma validate
npm run build
npm run eval:leads
npm audit --omit=dev
```

4. Produce a concise implementation map:
   - Root cause
   - Files/modules
   - Schema change
   - Test
   - Risk
   - Rollback

Then continue implementing. Do not stop after the plan unless blocked by missing credentials, required human labels or an irreversible choice.

### Step 2 — Implement in reviewable commits

Suggested commit order:

1. `fix: preserve evidence fields and score round trips`
2. `fix: persist semantically matched official evidence`
3. `fix: route official government opportunities`
4. `fix: enforce API permissions and callback security`
5. `fix: unify operational scoring and enrichment rescoring`
6. `feat: complete scheduled verification and qualification pipeline`
7. `feat: govern multi-platform queries and source adapters`
8. `feat: release deterministic scoring policy v4`
9. `test: add positive benchmark and live retrieval evaluation`
10. `chore: postgres deployment and dependency hardening`

Do not make commits if the user has not authorised commits. If commits are allowed, keep each logical and independently reviewable.

### Step 3 — Validate after every phase

Run targeted tests during development. Before handoff, run the entire suite and the production build.

Do not state “fixed” unless the relevant integration path is exercised.

### Step 4 — Produce review artifacts

Create:

1. `reports/LEAD_QUALITY_V4_IMPLEMENTATION.md`
2. `reports/LEAD_QUALITY_V4_BEFORE_AFTER.md`
3. `reports/LEAD_QUALITY_V4_LIVE_EVAL.md`
4. Updated security and deployment documentation
5. Migration/rollback instructions

The before/after report must distinguish:

- Historical negative benchmark performance
- Synthetic code-path fixtures
- Human-labelled positive/negative performance
- Live retrieval performance

Never combine these into one misleading precision figure.

---

## Required final response

At completion, report:

1. Branch and commit(s)
2. Exact files changed
3. Schema/migration changes
4. Audit finding → fix mapping
5. Tests and commands run with results
6. Historical benchmark results
7. Positive benchmark results
8. Live retrieval evaluation results
9. Remaining dependency/security risks
10. Deployment and rollback steps
11. Any missing credentials or human labels that prevented real-provider validation
12. Whether the branch is ready to merge, ready only for staging, or blocked

Lead with business outcome:

- Are more genuine, current, actionable leads being found?
- What percentage of Tier A survived human review?
- How many had credible evidence, current timing and a usable route?
- Which engines/platforms performed best?
- What is the cost per verified actionable opportunity?

Do not:

- Claim success because unit tests pass
- Claim precision from a negative-only benchmark
- Inflate scores to manufacture Tier-A volume
- Treat a product listing, contact record or company profile as current demand
- Treat LLM output as source evidence
- Delete government opportunities solely because the buyer is public-sector
- Mark an official source as matched without proving event identity
- bypass authentication, permissions, credit caps or human enrichment approval
- push or merge to `main` without explicit approval

The final standard is not “fewer false positives.” It is:

> **A repeatable system that discovers, verifies, ranks and hands sales a small number of current opportunities that can be acted on immediately—and can prove why each one deserves attention.**
