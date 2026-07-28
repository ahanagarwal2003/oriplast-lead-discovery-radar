# Live retrieval evaluation — scoring policy v4.0.0

Run at 2026-07-28T18:42:19.614Z, 93s wall clock, against live
Tavily, Firecrawl and Claude inside a per-campaign budget of
`{"tavily":6,"firecrawl":6,"llm":60}`.

**What this is.** Two small campaigns, run end to end, to check that the repaired
path works against real sources. **What it is not:** the multi-engine retrieval
evaluation the audit's Phase 5 asks for. The sample is far too small to support
a precision figure, and none is offered below.

## Headline

| | |
| --- | --- |
| Campaigns | 2 |
| Results discovered | 10 |
| Leads scored | 2 |
| Public-sector results kept through prequalification | 1/4 |
| Leads reloading with an identical score and class | 2/2 |
| LLM spend | $0.0622 |
| Provider credits | FIRECRAWL 1, TAVILY 24 |

3 public-sector result(s) were rejected — the per-campaign detail below shows whether the reason was scope or expiry rather than the issuer.

**Every lead reloaded identically.** This is the P0.2 invariant, checked against real persisted rows rather than an in-memory fixture.

## LIVE-EVAL — West Bengal water tenders

Engine **PVCO**, geography **West Bengal**.
Verifies: government routing on live public-sector sources.

21 query variants generated, 6 issued.

### Where results dropped out

| Stage | Count |
| --- | ---: |
| Stored by discovery | 5 |
| Duplicates skipped before spend | 1 |
| Passed prequalification | 1 |
| Rejected at prequalification | 4 |
| Public-sector issuers seen | 2 |
| ...kept through prequalification | 1 |
| Page extraction succeeded | 1 |
| Page extraction failed | 0 |
| Converted to scored leads | 1 |
| Conversion failed | 0 |



### Classification

| Class | Count |
| --- | ---: |
| Tier A — live opportunity | 0 |
| Tier B — qualified opportunity | 0 |
| Strategic account to qualify | 0 |
| Watchlist signal | 1 |
| Research only | 0 |
| Rejected | 0 |
| Evidence-uplift queue | 1 |

Zero Tier A is a legitimate result rather than a failure: genuine opportunity supply varies, and the gate detail below says which verification stage each lead stopped at.

### Official-source recovery

_No official candidates considered — no lead in this run cleared the verification threshold._

### Round-trip stability

1/1 identical on reload.

- **Status of Water Supply Projects with Water Treatment Plants (WTPs) Approved under AMRRUT 2.0 as on 02.03.2026** — WATCHLIST_SIGNAL (51)
  - Failed gates: GATE_CONCRETE_ACTION
  - Caps: CAP_UNKNOWN_SIGNAL_DATE
  - Next action: Send Status of Water Supply Projects with Water Treatment Plants (WTPs) Approved under AMRRUT 2.0 as on 02.03.2026 a quotation for the identified scope and confirm the procurement timeline.

### Credit reservations

| Provider | Action | Status | Estimated | Actual |
| --- | --- | --- | ---: | ---: |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |

A RELEASED row is a call that failed and returned its budget. Estimated above
actual is a search that returned fewer results than it asked for.


---

## LIVE-EVAL — East India project pipeline

Engine **DOMESTIC_PROJECT**, geography **Odisha**.
Verifies: full conversion, scoring and round-trip stability.

27 query variants generated, 6 issued.

### Where results dropped out

| Stage | Count |
| --- | ---: |
| Stored by discovery | 5 |
| Duplicates skipped before spend | 2 |
| Passed prequalification | 2 |
| Rejected at prequalification | 3 |
| Public-sector issuers seen | 2 |
| ...kept through prequalification | 0 |
| Page extraction succeeded | 1 |
| Page extraction failed | 0 |
| Converted to scored leads | 1 |
| Conversion failed | 0 |



### Classification

| Class | Count |
| --- | ---: |
| Tier A — live opportunity | 0 |
| Tier B — qualified opportunity | 0 |
| Strategic account to qualify | 0 |
| Watchlist signal | 1 |
| Research only | 0 |
| Rejected | 0 |
| Evidence-uplift queue | 1 |

Zero Tier A is a legitimate result rather than a failure: genuine opportunity supply varies, and the gate detail below says which verification stage each lead stopped at.

### Official-source recovery

_No official candidates considered — no lead in this run cleared the verification threshold._

### Round-trip stability

1/1 identical on reload.

- **India's Semiconductor Manufacturing Expansion Gains Momentum with 12 Approved Facilities** — WATCHLIST_SIGNAL (34)
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_COMMERCIAL_ROUTE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_NO_ACTION_ROUTE
  - Next action: No route yet. Next research step: India's Semiconductor Manufacturing Expansion Gains Momentum with 12 Approved Facilities MEP contractor appointed plumbing package.

### Credit reservations

| Provider | Action | Status | Estimated | Actual |
| --- | --- | --- | ---: | ---: |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 2 | 2 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| FIRECRAWL | scrape | CONSUMED | 1 | 1 |

A RELEASED row is a call that failed and returned its budget. Estimated above
actual is a search that returned fewer results than it asked for.


## Cost

Two different units, kept apart. `ConnectorLog.creditCost` holds real dollars
for the LLM — computed from token usage — but provider CREDITS for Tavily
(2 per advanced search) and Firecrawl (1 per scrape). Adding them together would
produce a dollar figure that is mostly credit counts.

| Provider | Calls | Cost | Unit |
| --- | ---: | ---: | --- |
| FIRECRAWL | 2 | 1 | provider credits |
| LLM | 12 | $0.0622 | USD |
| TAVILY | 12 | 24 | provider credits |

LLM spend for the whole run: **$0.0622**, i.e. $0.0311 of model cost per scored lead.
Tavily and Firecrawl dollar cost depends on the plan and is not derivable from
the credit count, so it is not asserted here.

Cost per *verified* opportunity is deliberately not computed either. That needs
human review of these leads, which has not happened. Reporting
cost-per-scored-lead as cost-per-qualified-lead is the substitution this rebuild
exists to stop.

## Clean-up

`npm run eval:live -- --cleanup` removes every campaign tagged `LIVE-EVAL` and its
leads, evidence, matches and reservations.
