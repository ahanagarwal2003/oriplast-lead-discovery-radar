# Live retrieval evaluation — scoring policy v4.0.0

Run at 2026-07-27T21:01:10.745Z, 112s wall clock, against live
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
| Results discovered | 11 |
| Leads scored | 1 |
| Public-sector results kept through prequalification | 3/7 |
| Leads reloading with an identical score and class | 1/1 |
| LLM spend | $0.0341 |
| Provider credits | FIRECRAWL 3, TAVILY 24 |

4 public-sector result(s) were rejected — the per-campaign detail below shows whether the reason was scope or expiry rather than the issuer.

**Every lead reloaded identically.** This is the P0.2 invariant, checked against real persisted rows rather than an in-memory fixture.

## LIVE-EVAL — West Bengal water tenders

Engine **PVCO**, geography **West Bengal**.
Verifies: government routing on live public-sector sources.

21 query variants generated, 6 issued.

### Where results dropped out

| Stage | Count |
| --- | ---: |
| Stored by discovery | 5 |
| Duplicates skipped before spend | 2 |
| Passed prequalification | 1 |
| Rejected at prequalification | 4 |
| Public-sector issuers seen | 3 |
| ...kept through prequalification | 1 |
| Page extraction succeeded | 0 |
| Page extraction failed | 1 |
| Converted to scored leads | 0 |
| Conversion failed | 0 |

Diagnostics:

- Extract failed (https://wbiwd.gov.in/uploads/tender/ten_1758021026.pdf): FIRECRAWL HTTP 408: {"success":false,"code":"SCRAPE_TIMEOUT","error":"The scrape operation timed out before completing. This happens when a page takes too long to load, render, or process. Possible causes: (1) The website is sl

### Classification

| Class | Count |
| --- | ---: |
| Tier A — live opportunity | 0 |
| Tier B — qualified opportunity | 0 |
| Strategic account to qualify | 0 |
| Watchlist signal | 0 |
| Research only | 0 |
| Rejected | 0 |
| Evidence-uplift queue | 0 |



### Official-source recovery

_No official candidates considered — no lead in this run cleared the verification threshold._

### Round-trip stability

_No leads produced, so nothing to reload._

### Credit reservations

| Provider | Action | Status | Estimated | Actual |
| --- | --- | --- | ---: | ---: |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 2 | 2 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| TAVILY | search | CONSUMED | 1 | 1 |
| FIRECRAWL | scrape | RELEASED | 1 | 0 |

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
| Stored by discovery | 6 |
| Duplicates skipped before spend | 1 |
| Passed prequalification | 2 |
| Rejected at prequalification | 4 |
| Public-sector issuers seen | 4 |
| ...kept through prequalification | 2 |
| Page extraction succeeded | 1 |
| Page extraction failed | 1 |
| Converted to scored leads | 1 |
| Conversion failed | 0 |

Diagnostics:

- Extract failed (https://www.wapcos.co.in/media/docs/Tenders/Tender_docuement): FIRECRAWL HTTP 408: {"success":false,"code":"SCRAPE_TIMEOUT","error":"The scrape operation timed out before completing. This happens when a page takes too long to load, render, or process. Possible causes: (1) The website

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

- **5\. Decongestion of Paramanadpur to Nabadia D/C, Mallipur to Kankardia D/C and Renovation of Ghodamara D/C under Kujanga** — WATCHLIST_SIGNAL (50)
  - Failed gates: GATE_NAMED_ENTITY, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION
  - Caps: CAP_AGGREGATOR_UNVERIFIED, CAP_UNKNOWN_SIGNAL_DATE
  - Next action: Send 5\. Decongestion of Paramanadpur to Nabadia D/C, Mallipur to Kankardia D/C and Renovation of Ghodamara D/C under Kujanga a quotation for the identified scope and confirm the procurement timeline.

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
| FIRECRAWL | scrape | RELEASED | 1 | 0 |

A RELEASED row is a call that failed and returned its budget. Estimated above
actual is a search that returned fewer results than it asked for.


## Cost

Two different units, kept apart. `ConnectorLog.creditCost` holds real dollars
for the LLM — computed from token usage — but provider CREDITS for Tavily
(2 per advanced search) and Firecrawl (1 per scrape). Adding them together would
produce a dollar figure that is mostly credit counts.

| Provider | Calls | Cost | Unit |
| --- | ---: | ---: | --- |
| FIRECRAWL | 3 | 3 | provider credits |
| LLM | 10 | $0.0341 | USD |
| TAVILY | 12 | 24 | provider credits |

LLM spend for the whole run: **$0.0341**, i.e. $0.0341 of model cost per scored lead.
Tavily and Firecrawl dollar cost depends on the plan and is not derivable from
the credit count, so it is not asserted here.

Cost per *verified* opportunity is deliberately not computed either. That needs
human review of these leads, which has not happened. Reporting
cost-per-scored-lead as cost-per-qualified-lead is the substitution this rebuild
exists to stop.

## Clean-up

`npm run eval:live -- --cleanup` removes every campaign tagged `LIVE-EVAL` and its
leads, evidence, matches and reservations.
