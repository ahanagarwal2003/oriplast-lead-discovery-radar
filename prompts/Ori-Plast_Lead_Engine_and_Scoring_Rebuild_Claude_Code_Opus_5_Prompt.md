# Claude Code Opus 5 Prompt — Rebuild Ori-Plast Lead Discovery, Qualification and Scoring

## Mission

Act as the principal engineer, search/retrieval architect, applied-LLM engineer, data engineer, and B2B industrial-sales analyst for the **Ori-Plast Lead Discovery Radar**.

Your task is to inspect the current repository, diagnose why its nine lead engines are producing weak or falsely high-scored results, and implement a production-grade rebuild that reliably identifies **fresh, evidence-backed, commercially actionable sales opportunities** for Ori-Plast.

Repository:

`https://github.com/ahanagarwal2003/oriplast-lead-discovery-radar`

Do not merely rewrite prompts, increase search volume, or change score weights cosmetically. Trace the complete pipeline from query generation to discovery, extraction, evidence verification, entity resolution, qualification, scoring, ranking, review, enrichment, export and outcome feedback. Fix the underlying architecture and prove the improvement with benchmark tests.

The output must help Ori-Plast salespeople answer five questions:

1. **Who is likely to buy?**
2. **What exactly may they buy?**
3. **What evidence proves a current or upcoming need?**
4. **Who or what route should Ori-Plast approach now?**
5. **What exact action should be taken within the next 24–72 hours?**

If a record cannot answer these questions with evidence, it must not appear as a Tier-A opportunity.

---

## Business context

Ori-Plast is an Indian manufacturer of:

- PVC, uPVC and CPVC pipes and fittings
- SWR, plumbing, drainage and water-management systems
- HDPE, MDPE, PERT and PVCO/O-PVC piping systems
- Siphonic roof-drainage systems
- PLB ducts and project/infrastructure piping
- Suction hose and other hose products
- Plastic tanks
- Injection-moulded, extruded, rotomoulded and fabricated plastic products
- New products such as tea-sapling guards and selected specialty fittings

Target buyers include:

- Dealers, distributors, stockists, wholesalers and importers
- Plumbing, irrigation, borewell and building-material channel partners
- EPC contractors, civil contractors, MEP contractors and plumbing contractors
- MEP consultants, architects, specification consultants and project-management consultants
- Developers, builders, industrial plants, warehouses, hospitals, malls, airports and institutions
- Government departments, municipal bodies, water boards, railways and infrastructure authorities
- Project owners, contractors and approved vendors attached to tenders
- Export buyers, regional distributors, private-label/OEM buyers and project suppliers

Priority domestic markets include West Bengal, Odisha, Assam and the Northeast, Jharkhand, Bihar, Uttar Pradesh, Chhattisgarh, Madhya Pradesh, Rajasthan, Andhra Pradesh and Telangana.

Priority export markets include Bangladesh, Nepal, Bhutan, Sri Lanka, UAE, Saudi Arabia, Oman, Qatar, Kenya, Tanzania, Ghana, Nigeria, Uganda, Ethiopia, Rwanda, Mozambique, Maldives, Bahrain, Kuwait, Mauritius and selected Southeast Asian markets.

The commercial objective is not to produce a large list of companies. It is to produce a small, defensible queue of opportunities that sales can convert into calls, meetings, quotations, trials, registrations and orders.

---

## Required working method

### 1. Inspect before changing

First inspect:

- Repository structure, branches and current commit
- All lead-engine definitions and engine-specific configuration
- Query generation and search expansion
- Tavily integration
- Firecrawl extraction
- Claude prequalification and review prompts
- Source credibility logic
- Evidence extraction and citation storage
- Current deterministic scoring and any LLM scores
- Lead/account deduplication
- Campaign scheduler and credit controls
- Directory, CSV/XLSX, Scrapy and ParseHub import paths
- Apollo and Clay enrichment flow
- Database schema and migrations
- Dashboard/API contracts
- Tests and fixtures
- Export logic
- Any unmerged branch related to Tier-A lead quality

Do not assume that a previous attempted fix is present. Compare the repository state with the requirements in this prompt and retain only changes that are correct, tested and compatible.

Before editing, produce a concise implementation plan identifying:

- Root causes
- Files/modules to change
- Required schema migrations
- Backward-compatibility risks
- Test strategy
- Rollout order

Then implement the plan. Do not stop after the plan unless blocked by missing credentials or an irreversible decision.

### 2. Use the supplied workbooks as an audit benchmark

Locate and inspect:

- `oriplast_best_leads_so_far.xlsx`
- `Ori-Plast_Export_Lead_Master (2).xlsx`

The workbooks are not clean ground truth. They are a mixture of useful accounts, stale opportunities and false positives. Use them to build:

- A benchmark corpus
- Negative fixtures
- Borderline examples
- A manual-labelling queue
- Scoring calibration tests

Preserve source row references so every fixture can be traced back to the workbook and sheet.

### 3. Work safely

- Create a dedicated feature branch; do not work directly on `main`.
- Preserve working functionality unless it conflicts with the new quality rules.
- Use proper Prisma migrations for schema changes.
- Never expose credentials or personally sensitive data in logs, tests or commits.
- Do not bypass current human approval before paid Clay/Apollo enrichment.
- Do not push or merge to `main` without explicit confirmation.
- Make logical, reviewable commits.

---

## Evidence from the current lead workbooks

The present scoring problem is structural:

### Domestic/strategic workbook

In `Best_Leads_So_Far`:

- 114 consolidated leads
- 94 of 114 score at least 75
- 40 score at least 90
- Mean score is approximately 83.9
- 34 records have deadlines that have already passed
- 14 expired-deadline records still score at least 75
- Only 47 of 114 contain any email, phone or mobile
- 47 high-scoring records have no contact route
- 75 use Medium-Low sources
- 64 high-scoring records use weak sources
- At least 30 high-scoring records resemble product/dealer/supplier listings rather than proven demand
- Tender aggregator category pages and search-result pages are ranked like actual official tender opportunities

Examples of unacceptable high-scoring patterns include:

- An expired railway-tender search page scored 98
- An expired TenderKart listing scored 97
- A Scribd PVCO presentation scored about 95
- Generic “PVC pipe tenders” category pages scored close to 90
- An Ashirvad distributor/product page scored 100
- A competitor manufacturer or supplier page scored 100
- A generic LinkedIn industrial-expansion post scored 100 without a proven plastic-pipe package or buyer route

### Export workbook

In `All Export Leads`:

- 25 reported leads
- 24 score at least 75
- Scores are compressed between 73 and 94
- Only two records have a score of at least 90
- Most high scores prove only that the company sells, stocks, distributes or imports some form of pipes/fittings
- Many do not prove a current buying cycle, shipment recency, active RFQ, expansion, supplier-change trigger or project requirement
- Several records use “not preserved in chat,” reconstructed details, generic contact forms, or unverified named contacts
- Generic company suitability is being confused with current purchase intent

These measurements must become regression tests. The rebuilt system must not reproduce these rankings.

---

## Fundamental product correction

Separate **account attractiveness** from **live opportunity intent**.

A company that sells pipes may be a good target account, but it is not automatically a live sales opportunity. The system must maintain separate dimensions:

1. **Account Fit Score** — is this organisation structurally attractive to Ori-Plast?
2. **Opportunity Intent Score** — is there a credible, current buying trigger?
3. **Actionability Score** — can sales take a specific action now through a known route?
4. **Evidence Confidence** — how strongly do sources support the extracted facts?
5. **Overall Priority** — a deterministic result derived from the above, subject to mandatory gates and caps

Never allow strong account fit to conceal missing purchase intent.

Create distinct lead classes:

- `TIER_A_LIVE_OPPORTUNITY`
- `TIER_B_QUALIFIED_OPPORTUNITY`
- `STRATEGIC_ACCOUNT_TO_QUALIFY`
- `WATCHLIST_SIGNAL`
- `RESEARCH_ONLY`
- `REJECTED`

Do not label strategic accounts as Tier A unless a separate, verified current opportunity exists.

---

## Definition of an actionable Tier-A lead

A Tier-A lead must satisfy **all** mandatory gates:

1. **Named entity**
   - A real buyer, project owner, department, contractor, EPC, consultant, importer, distributor or project supplier is identified.
   - Generic search pages, category pages, articles and anonymous demand are not entities.

2. **Current buying trigger**
   - At least one explicit, cited trigger exists, such as:
     - Live tender/RFQ/RFP/EOI/BOQ
     - Project award or contractor appointment with relevant package still open
     - Vendor-registration or approved-make window
     - Recent import shipment or repeated shipment pattern
     - Distributor request, new branch, new geography, new product/category expansion or supplier search
     - Confirmed upcoming project with piping scope
     - Confirmed shortage, replacement, trial, private-label or sourcing requirement
   - A product catalogue, “we sell pipes” page or old company profile is not a buying trigger.

3. **Product fit**
   - The required material/system/application is explicit or strongly supported.
   - “Infrastructure project,” “construction,” “water,” or “industrial expansion” alone is insufficient.
   - The record must distinguish actual Ori-Plast-addressable pipe/fitting scope from unrelated civil value.

4. **Freshness and timing**
   - A live date, future milestone or verified recent signal is present.
   - Expired tenders cannot be Tier A unless an official extension/rebid/current procurement route is verified.
   - For project news, identify the present procurement stage rather than using the announcement date alone.
   - For import data, consider shipment date, frequency and supplier pattern.

5. **Credible evidence**
   - At least one authoritative primary source, or two materially independent credible sources.
   - Aggregators may discover a lead but must not be treated as authoritative confirmation when an official source should exist.
   - Store exact evidence snippets and URLs for each scored claim.

6. **Commercial route**
   - At least one actionable route is known:
     - Official tender/registration portal
     - Named procurement/project/specification person
     - Verified business email/phone
     - Identified EPC/contractor/consultant route
     - Existing official company enquiry/procurement route
   - Contactability alone does not prove intent; intent alone without a possible route is not Tier A.

7. **Concrete next action**
   - The system must generate an entity-specific action, owner, reason, required document and deadline.
   - Generic text such as “contact the company” is unacceptable.

8. **No hard disqualifier**
   - No confirmed competitor/manufacturer-only entity posing as a buyer
   - No duplicate opportunity
   - No mismatched geography/product
   - No expired or cancelled opportunity
   - No unsupported inference presented as fact
   - No source that is only a search-results/category page

Recommended Tier-A thresholds:

- Overall Priority: `>= 82`
- Opportunity Intent: `>= 75`
- Actionability: `>= 70`
- Evidence Confidence: `>= 0.75`
- All mandatory gates passed

Thresholds must be configurable and validated against labelled data, not hard-coded across multiple files.

---

## New scoring model

Implement the scoring system as a deterministic, explainable policy. Claude may extract and classify evidence, but it must not arbitrarily assign the final score.

### A. Account Fit Score — 0 to 100

Suggested dimensions:

- Buyer/channel type fit: 20
- Product portfolio/application fit: 20
- Geography/logistics fit: 10
- Estimated scale/volume: 15
- Strategic importance: 10
- Evidence of purchasing/importing/distributing the relevant category: 15
- Reachability and buyer-route quality: 10

### B. Opportunity Intent Score — 0 to 100

Suggested dimensions:

- Explicit demand trigger: 30
- Recency/future timing: 20
- Procurement/project stage: 15
- Exact product/specification match: 15
- Quantity/value/volume evidence: 10
- Evidence of active supplier evaluation, RFQ, tender or repeat imports: 10

### C. Actionability Score — 0 to 100

Suggested dimensions:

- Verified route to act: 25
- Identified decision-maker/department/contractor/EPC: 20
- Clear action within 72 hours: 20
- Required documents/qualification path known: 15
- Deadline or next milestone known: 10
- Assigned sales owner and channel: 10

### D. Evidence Confidence — 0.00 to 1.00

Calculate from:

- Source authority
- Source independence
- Claim-to-source coverage
- Extraction confidence
- Date certainty
- Entity certainty
- Cross-source consistency

### E. Overall Priority — 0 to 100

Use a configurable formula such as:

```text
Overall Priority =
  0.30 × Account Fit
  + 0.40 × Opportunity Intent
  + 0.25 × Actionability
  + 0.05 × Strategic Adjustment
  - penalties
```

Evidence Confidence must act as a gate/cap, not merely a small additive weight.

### Mandatory caps

Implement explicit caps with visible reason codes:

- Product listing, dealer page or catalogue without current demand: maximum 54 and class `STRATEGIC_ACCOUNT_TO_QUALIFY`
- Generic project news without relevant pipe/fitting package: maximum 49
- Tender aggregator without official NIT/BOQ verification: maximum 59
- Expired tender without verified extension/rebid: maximum 25 and never Tier A/B
- Unknown signal date: maximum 64
- Only one weak/secondary source: maximum 59
- No entity-specific action route: maximum 64
- No product-level evidence: maximum 54
- Reconstructed/missing source link: maximum 39
- Suspected competitor/manufacturer rather than buyer: reject or route to a clearly labelled competitor-intelligence queue
- Duplicate/near-duplicate opportunity: do not create a new lead; update the existing evidence timeline

### Required score output

Every scored lead must store and display:

- Dimension scores
- Gate results
- Penalties
- Caps applied
- Evidence citations for each positive score
- Missing fields
- Why it is or is not Tier A
- What new evidence would raise the score
- Scoring-policy version
- Timestamp

No opaque score is permitted.

---

## Source-quality and evidence model

Replace optimistic defaults. An unknown website must not default to high credibility.

Create a configurable source taxonomy:

### Tier 1 — primary/authoritative

- Official government tender portals and official NIT/BOQ documents
- Project owner/department/authority websites
- Official company announcements, procurement pages and filings
- Official EPC/contractor/consultant pages
- Official trade/customs/shipment records where legally accessible
- Official company website/contact data

### Tier 2 — strong secondary

- Credible trade publications
- Recognised project databases
- Reputable business/news publications
- Established trade associations
- Verified exhibitor/visitor information

### Tier 3 — discovery only

- Tender aggregators
- General business directories
- LinkedIn/social posts
- Product marketplaces
- Dealer/product listing pages
- Search-result snippets

### Tier 4 — weak/unverified

- Scraped mirrors
- Anonymous documents
- Content farms
- Untraceable PDFs
- Sources with missing URLs or dates

Rules:

- Tier 3/4 sources may generate candidates, but high-priority claims require corroboration.
- Store source publication date, access date and event date separately.
- Store claim-level citations, not one URL for the whole lead.
- Detect copied/syndicated sources so they do not count as independent corroboration.
- Use canonical URLs and content hashes where possible.
- If an official source cannot be found, explicitly say so and apply the relevant cap.

---

## Rebuild the discovery engines

### 1. Use a three-stage funnel

For every engine:

#### Stage A — candidate discovery

Search broadly enough to find emerging signals but use engine-specific intent queries and negative terms.

#### Stage B — evidence verification

For each candidate, search specifically for:

- Official entity identity
- Official project/tender/RFQ/award document
- Product/material/technical scope
- Current stage and dates
- Buyer/EPC/consultant/contractor relationships
- Import/shipment or distributor evidence where relevant
- Contact/procurement/registration route

#### Stage C — sales-route construction

Build the shortest feasible path to revenue:

- Direct bid
- Approved-vendor registration
- Supply through successful bidder/EPC
- Specification through consultant
- Dealer/distributor appointment
- Importer/private-label trial order
- Project quotation
- Sample/trial/technical meeting

The system must not stop at discovery when the entity that Ori-Plast should approach is different from the project owner.

### 2. Product-specific signal packs

Inspect the actual nine-engine registry and implement a reusable `SignalPack` or equivalent configuration for each engine. A signal pack should define:

- Product/system aliases
- Indian and international terminology
- Applications
- Standards, classes and specifications
- Buyer personas
- Target sectors
- High-intent phrases
- Stage phrases
- Negative terms
- Competitor/manufacturer terms
- Geography rules
- Typical project values/volumes
- Valid source types
- Search templates
- Evidence requirements
- Scoring adjustments
- Contact personas
- Sales playbooks

Do not copy one generic prompt into all engines.

Examples:

#### PVCO/O-PVC

Search for:

- O-PVC/PVCO/Oriented PVC specifications
- Raw/clear-water rising mains
- Bulk-water transmission
- AMRUT 2.0/JJM/irrigation/municipal packages
- Approved-make or material-substitution opportunities
- DPR/BOQ/specification documents
- Successful bidders and EPC awardees
- Consultant specifications and upcoming package dates

Reject/cap:

- Generic municipal-water news
- Old PVCO presentations
- Manufacturer marketing
- Tenders without O-PVC/PVC pressure scope

#### Siphonic roof drainage

Search for:

- Large roof area and high-rainfall combinations
- Warehouses, logistics parks, airports, malls, stadiums, factories and data centres
- Roof package, MEP package and drainage consultant appointments
- Projects at design/specification/tender/construction stage
- PEB contractors, roofing contractors, MEP consultants and plumbing contractors

Do not treat every large building as an SRD opportunity. Require roof/drainage relevance, stage and a route to the specifier or package contractor.

#### Dealer/distributor

Search for:

- Active multi-brand channel partners
- Recent branch/category expansion
- Competitor dissatisfaction or supply gaps
- New market entry
- Strong local contractor network
- Import/distribution track record
- Evidence of relevant monthly movement

Product pages prove account fit only, not current intent.

#### Export

Search for:

- Recent/repeated shipment records using relevant HS codes
- Supplier-country concentration and diversification opportunity
- Import gaps, new brands, distributor expansion, stock shortages
- Active tenders/projects in target countries
- Local standards and certification requirements
- Importer/distributor scale and channel reach
- Named buyer/procurement roles

Distinguish:

- Confirmed recent importer
- Historic importer
- Distributor with unverified import status
- Product stockist
- Project supplier
- Private-label/OEM candidate

### 3. Query-generation architecture

Implement structured query plans rather than free-form prompt output.

Each query plan should contain:

- Engine
- Market/geography
- Signal type
- Buyer persona
- Product/specification
- Time window
- Preferred source domains
- Negative terms
- Expected evidence
- Budget/cost
- Query rationale

Requirements:

- Use recent date windows and future deadlines correctly.
- Rotate across source categories instead of returning many near-identical queries.
- Use negative keywords to suppress catalogues, manufacturers, old PDFs, jobs, training pages and generic educational content.
- Search official domains after an aggregator hit.
- Generate entity-specific follow-up queries after the first candidate is found.
- Record which queries produce approved Tier-A/B leads.
- Stop spending credits on persistently low-yield query patterns.
- Preserve exploration budget so the engine does not overfit to one source.

### 4. Platform-specific adapters

Make the capabilities honest and explicit in the UI:

- `LIVE_API`
- `CRAWLED`
- `IMPORTED`
- `MANUAL_REVIEW`
- `NOT_CONFIGURED`

Support:

- Tavily web discovery
- Firecrawl page/document extraction
- Official tender and government portals where legally and technically accessible
- Company websites
- News/project sources
- Trade/import data sources available to the system
- LinkedIn Sales Navigator exports/imports
- UpLead exports/imports
- Apollo search/enrichment after approval
- Clay enrichment after approval
- Scrapy/ParseHub structured uploads
- Trade-fair exhibitor/visitor lists
- Online directories

Do not describe a manual import as a live integration.

For all imports:

- Validate column mappings
- Preserve source/provenance
- Infer country correctly
- Deduplicate before creation
- Run the same evidence and scoring pipeline as native results
- Never assign Tier A solely because a row has a phone or email

---

## LLM architecture

Use Claude for semantic tasks, not as an ungrounded scoring oracle.

### Required structured extraction

Return schema-validated JSON containing:

- Entity names and roles
- Opportunity type
- Product/system and application
- Demand trigger
- Project/procurement stage
- Dates and date types
- Quantity/value/capacity
- Geography
- Buyer/EPC/consultant/contractor relationships
- Contact route
- Evidence claims with exact source IDs/snippets
- Contradictions
- Missing facts
- Confidence by field
- Recommended follow-up research queries

### Two-pass review for high priority

For candidates that could become Tier A/B:

1. **Extractor/advocate pass** — extracts the strongest supported case.
2. **Sceptical verifier pass** — attempts to disprove current demand, product fit, freshness, entity role and actionability.

Only verified facts enter deterministic scoring.

### Hallucination controls

- Require `unknown` when evidence is absent.
- Reject uncited material claims.
- Validate URLs and dates.
- Never infer that the entire project value is addressable pipe value.
- Never invent buyer names, contacts, product quantities or deadlines.
- Separate source fact from model inference.
- Label inference strength.
- Use schema validation and bounded retries.

### Cost control

- Use deterministic filters before expensive LLM calls.
- Use lightweight extraction for weak candidates.
- Reserve the full verifier pass for likely Tier-A/B candidates and ambiguous high-value records.
- Cache content and extraction results by canonical URL/content hash.
- Record cost per candidate and cost per approved opportunity.

---

## Entity resolution and deduplication

Rebuild deduplication so it works beyond the first 5,000 accounts.

Implement:

- Normalised company/entity names
- Website-domain matching
- Phone/email matching
- Country/city-aware fuzzy matching
- Project/tender/reference-number matching
- Parent/branch/brand relationships
- Opportunity-level deduplication separate from account-level deduplication
- Content/source fingerprinting
- Temporal signal merging

Requirements:

- Add database constraints/indexes where appropriate.
- Do not perform a full linear scan for every record.
- Merge new evidence into an existing opportunity timeline.
- Keep an auditable merge history.
- Allow human undo for uncertain merges.
- Treat the same aggregator record and official tender as one opportunity, with the official source promoted.

---

## Human feedback and adaptive improvement

Create a closed-loop learning system based on actual sales outcomes.

Capture:

- Approved
- Rejected
- Rejection reason
- Duplicate
- Contact found
- Contacted
- Replied
- Meeting booked
- Sample/trial requested
- Vendor registration started/completed
- Quotation sent
- Negotiation
- Order won
- Order value and gross margin
- Lost
- Loss reason
- No response

Use controlled learning:

- Generate weekly precision and conversion reports by engine, signal type, query template, source and score band.
- Calibrate thresholds/weights from labelled outcomes.
- Recommend changes for admin approval.
- Do not allow an LLM to silently rewrite production rules or deploy self-modified scoring.
- Version all scoring policies, prompt templates and signal packs.
- Provide rollback.

Key metrics:

- Precision@10 and Precision@25
- Tier-A approval rate
- False-Tier-A rate
- Official-evidence rate
- Fresh-signal rate
- Contactable-route rate
- Duplicate rate
- Median time to sales action
- Cost per approved lead
- Reply rate
- Meeting rate
- Quotation rate
- Order conversion
- Revenue and gross margin by engine/source

The primary optimisation target is qualified opportunity conversion, not lead count.

---

## Required dashboard and workflow improvements

### Lead card

Every lead card must show:

- Lead class
- Overall score
- Account Fit
- Opportunity Intent
- Actionability
- Evidence Confidence
- Demand trigger
- Product and application
- Current stage
- Freshness/date
- Estimated addressable value/volume, with uncertainty
- Buyer/project/EPC/consultant relationship
- Source tier and citations
- Caps/penalties
- Why this is or is not Tier A
- Exact next action
- Owner and due date
- Recommended outreach route

### Review queue

Add filters for:

- True Tier A
- Needs official source
- Needs contact route
- Expiring soon
- Strategic account without live intent
- Possible duplicate
- Weak evidence
- Product mismatch
- Human review required

Add quick rejection reasons so feedback is structured.

### Research trace

Show:

- Queries executed
- Results considered
- Sources crawled
- Evidence accepted/rejected
- Credits/cost
- Score version
- Reason for final classification

### Action handoff

For approved leads, generate:

- Sales owner
- Recommended channel
- Named person/department/portal
- Personalised call/WhatsApp/email opening
- Required attachments
- Qualification questions
- Follow-up cadence
- CRM-ready fields

Keep Clay/Apollo enrichment behind explicit human approval.

---

## Fix previously identified codebase defects

While rebuilding the engines, also inspect and fix these confirmed or suspected defects if still present:

1. Export/directory imports incorrectly defaulting foreign accounts to India.
2. Structured import API accepting `body.rows` but failing to pass rows to the import service.
3. Unknown websites defaulting to high source credibility.
4. Product/distributor listings being treated as explicit demand.
5. LLM semantic pre-score being calculated but ignored.
6. Valid government projects being rejected even when a private EPC/contractor route exists.
7. Deduplication limited to the first 5,000 accounts.
8. Non-atomic campaign credit reservation.
9. Incomplete scheduler idempotency allowing duplicate campaign runs.
10. Unauthenticated Clay callback; add signed secret verification, timestamp tolerance and replay protection.
11. Missing authentication and roles for Admin, Reviewer and Sales User.
12. SQLite being used as a production multi-user database; prepare and document PostgreSQL deployment.
13. Dependency vulnerabilities, including the current Next.js advisory if still applicable.
14. Missing CI for tests, lint, typecheck, Prisma validation/migrations, production build and dependency/security checks.

Lead quality is the primary workstream, but do not leave obvious data-integrity or paid-credit risks in the code paths you modify.

---

## Tests to add

Add unit, integration and end-to-end tests with labelled fixtures.

### Mandatory negative tests

The following must never become Tier A:

- Expired tender with no official extension
- Tender aggregator category/search page with no official NIT/BOQ
- Distributor product page with no active buying signal
- Competitor manufacturer page
- Old presentation or Scribd document
- Generic LinkedIn project announcement with no product package or buyer route
- Company website saying “we sell PVC pipes”
- Directory record with phone/email but no evidence of demand
- Export distributor with historic or unknown import date
- Lead with missing or untraceable source URL
- Duplicate account/opportunity under a spelling variation
- Project with large total value but no quantified pipe scope

### Mandatory positive tests

Tier-A fixtures should include:

- Live official tender with relevant BOQ, future deadline and bid/contractor route
- Recent project award with identified EPC and an open relevant procurement package
- Recent repeated importer shipments with current product match and a procurement contact/route
- Distributor explicitly expanding into a relevant category/market and requesting suppliers
- MEP/roofing project at specification stage with SRD relevance and named consultant/contractor
- Water project with PVCO/O-PVC specification and a live vendor/contractor route

### Boundary tests

- Strong account fit but no live intent → Strategic Account, not Tier A
- Strong intent but weak evidence → capped pending verification
- Strong evidence but expired timing → closed/watchlist, not Tier A
- No direct person but live official bid route → may qualify if all other gates pass
- Government project with private successful bidder → retain and route to the bidder
- Multiple secondary sources copied from one origin → count as one source

### Calibration tests

- Score distribution must not be compressed near 80–100.
- The highest band must be scarce and defensible.
- Every cap must have a reason code.
- Re-running the same unchanged evidence must produce the same deterministic score.
- Score-policy version changes must be reproducible.

---

## Acceptance criteria

Do not declare success unless all conditions below are met.

### Code quality

- All existing and new tests pass.
- TypeScript typecheck passes.
- Lint passes.
- Production build passes.
- Prisma schema validation and migrations pass.
- Security/dependency checks are documented and material issues are fixed or explicitly blocked.
- No credentials or sensitive contact data are committed.

### Lead-quality benchmark

Build a reproducible evaluation command and report containing:

- Labelled benchmark size
- Precision@10 and Precision@25
- Tier-A false-positive rate
- Freshness rate
- Official-evidence rate
- Actionable-route rate
- Duplicate rate
- Score distribution
- Comparison of old vs new classifications for workbook fixtures

Minimum initial targets:

- At least 80% of the top 10 reviewed results meet every Tier-A gate
- At least 70% of the top 25 are Tier A or strong Tier B
- 0 expired unverified tenders in Tier A
- 0 product/catalogue pages in Tier A
- 0 generic aggregator search/category pages in Tier A
- 100% of Tier-A leads have claim-level evidence and a concrete action route
- Fewer than 10% of all accepted leads have an unknown signal date
- Duplicate creation below 3% on the benchmark replay

If the benchmark is too small to support a statistically reliable result, report that limitation and provide the raw reviewed cases. Do not invent precision.

### Business usefulness

For each Tier-A result, a sales manager should be able to assign the lead without further basic research. The record must contain:

- The organisation/project
- The buying trigger
- Product fit
- Timing
- Evidence
- Route/person/portal
- Specific next action
- Owner and deadline

---

## Implementation order

Use this sequence unless repository constraints require a documented adjustment:

### Phase 1 — benchmark and observability

- Build labelled fixtures from the supplied workbooks
- Add pipeline tracing and score explainability
- Add old-vs-new evaluation

### Phase 2 — scoring and evidence gates

- Separate account fit, opportunity intent and actionability
- Add source tiers, mandatory gates, caps and reason codes
- Add deterministic policy versioning

### Phase 3 — discovery and verification

- Rebuild query plans and signal packs
- Add candidate → verification → route-construction funnel
- Add official-source recovery and sceptical LLM review

### Phase 4 — entity resolution and imports

- Fix country/import bugs
- Add scalable account/opportunity deduplication
- Standardise imported platform data

### Phase 5 — feedback and sales handoff

- Capture structured outcomes
- Add performance metrics
- Improve approved-lead action cards and CRM-ready exports

### Phase 6 — production hardening

- Authentication/roles
- Webhook security
- Atomic credits and scheduler locks
- PostgreSQL readiness
- CI and dependency fixes

---

## Final deliverables

When implementation is complete, provide:

1. Executive summary of what was wrong and what changed
2. Architecture summary
3. Files/modules changed
4. Database migrations
5. New scoring formula, gates, caps and source taxonomy
6. Engine-specific improvements
7. Benchmark methodology
8. Old-vs-new benchmark results
9. Test/type/lint/build/security results
10. Screenshots or concise descriptions of the improved review workflow
11. Remaining blockers requiring credentials or product decisions
12. Deployment and rollback instructions
13. Recommended next 30-day labelling plan

Also save machine-readable evaluation results, for example:

- `reports/lead-quality-baseline.json`
- `reports/lead-quality-after.json`
- `reports/lead-quality-comparison.md`

Do not claim that the system now produces “better leads” without showing the benchmark evidence.

---

## Final instruction

Optimise for **sales-convertible evidence**, not impressive-looking scores or large lead volumes.

It is better to return:

- 5 defensible leads with a current buying trigger, correct product fit, credible evidence and a clear route

than:

- 100 pipe-related companies, old tenders, product pages and generic projects scored between 80 and 100.

Begin by inspecting the repository and supplied workbooks. Then produce the implementation plan and execute it end to end on a feature branch.
