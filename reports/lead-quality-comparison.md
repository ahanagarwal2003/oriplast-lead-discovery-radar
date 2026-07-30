# Lead quality — old vs new

Policy `v4.0.0` · evaluated as of `2026-07-26` · 150 cases.

The "old" column is not a re-run. It is the score the previous system actually
shipped, read from the workbooks. The "new" column is the v3 policy scoring the
same evidence.

## Headline

| Metric | Old | New |
| --- | --- | --- |
| Cases scoring >= 75 | 118 | 0 |
| Cases scoring >= 90 | 45 | — |
| Tier A | n/a (no class model) | 0 |
| Tier A or B | n/a | 0 |
| Gate-pass@10 (share of top 10 passing all 8 gates) | 0% (0/10) | 0% (0/10) |
| Gate-pass@25 | 0% (0/25) | 0% (0/25) |

Both gate-pass figures judge the top of each ranking by the same yardstick: the
eight Tier-A gates. It is a comparison BETWEEN TWO RANKINGS, not a measurement
of whether the leads were real — a case can pass every gate and still have been
a waste of a salesperson's afternoon. It was previously labelled "P@N", which
read as precision and is not.

### Precision and recall against human judgement

**Not reported.** Not enough human labels to report precision or recall: 0/25 confirmed positives, 0/75 confirmed negatives. Run "npm run benchmark:label -- export".

Every label in `benchmarks/labels.json` is derived from the same specification
this scorer implements, so scoring against them would measure the rules against
themselves. No precision or recall figure from this corpus should be quoted
until a reviewer has confirmed real opportunities through
`npm run benchmark:label`.

## Score distribution

| Band | 0-19 | 20-39 | 40-59 | 60-74 | 75-84 | 85-100 |
| --- | --- | --- | --- | --- | --- | --- |
| Old | 0 | 0 | 3 | 18 | 60 | 58 |
| New | 39 | 108 | 3 | 0 | 0 | 0 |

The old distribution is the compression the prompt describes: mass piled into
75-100 with nothing to separate a live tender from a dealer catalogue.

## Lead classes (new)

| Class | Count |
| --- | --- |
| WATCHLIST_SIGNAL | 42 |
| REJECTED | 40 |
| RESEARCH_ONLY | 17 |
| STRATEGIC_ACCOUNT_TO_QUALIFY | 51 |

## Evidence quality rates

| Rate | Value |
| --- | --- |
| freshSignal | 34% |
| unknownSignalDate | 66% |
| officialEvidence | 9.3% |
| actionableRoute | 56% |

## Caps applied

| Cap | Cases |
| --- | --- |
| CAP_SINGLE_WEAK_SOURCE | 136 |
| CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY | 125 |
| CAP_UNKNOWN_SIGNAL_DATE | 99 |
| CAP_NO_ACTION_ROUTE | 66 |
| CAP_PRODUCT_LISTING_NO_DEMAND | 54 |
| CAP_NO_PRODUCT_EVIDENCE | 44 |
| CAP_EXPIRED_TENDER | 34 |
| CAP_AGGREGATOR_UNVERIFIED | 31 |
| CAP_GENERIC_PROJECT_NEWS | 11 |
| CAP_RECONSTRUCTED_SOURCE | 2 |

## Gate failures

| Gate | Failures |
| --- | --- |
| GATE_CREDIBLE_EVIDENCE | 136 |
| GATE_FRESHNESS | 130 |
| GATE_CONCRETE_ACTION | 125 |
| GATE_CURRENT_TRIGGER | 76 |
| GATE_COMMERCIAL_ROUTE | 66 |
| GATE_NO_DISQUALIFIER | 62 |
| GATE_PRODUCT_FIT | 35 |
| GATE_NAMED_ENTITY | 30 |

## Tier-A false positives

Labelled cases promoted to Tier A: 0.
False positives: 0 (0%).

> **Coverage warning.** Only 0 Tier-A cases carry a label, so this rate is not statistically meaningful. It is reported for completeness, not as evidence. 53 of 150 cases are labelled overall; the remainder are the manual-review queue.

## What the old top 10 actually were

| Case | Entity | Old score | Gates failed under v3 |
| --- | --- | --- | --- |
| dom-036 | Tender Notice - Municipal Affairs - Governme | 100 | GATE_FRESHNESS, GATE_CONCRETE_ACTION |
| dom-065 | "Kshamadevi Group is importing CK BIRLA Pipe | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-066 | #1 HDPE Pipes Manufacturer & Supplier in Guw | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-067 | AMIRUDDIN KHAN‏ - ‏FOREMAN (MEP) PLUMBING &  | 100 | GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-068 | Ashirvad CPVC Pipe | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-069 | Ashirvad PVC Pipes and Fittings Authorized D | 100 | GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-070 | Astral CPVC PRO Pipes and Fittings authorize | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER |
| dom-071 | Astral PVC Pipes & Fittings | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-072 | CPVC & PVC Pipe Fittings | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |
| dom-073 | Engineered for Performance & Peace of Mind!  | 100 | GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION |

## Largest reclassifications

| Case | Entity | Old | New | Class | Caps |
| --- | --- | --- | --- | --- | --- |
| dom-076 | MACHINIST.IN's Post | 100 | 15 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE |
| dom-090 | Mep Infrastructure Services | Engineerin | 96 | 12 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-004 | OT-67-UMB-2026-27 - Improvement of yard  | 95 | 13 | REJECTED | CAP_EXPIRED_TENDER, CAP_AGGREGATOR_UNVERIFIED, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-084 | HDPE Tree Guard Manufacturers - Garden L | 98 | 16 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-086 | City Gas Distribution - gail.co.in | 98 | 16 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-089 | Supreme Electric Corporation - GI Condui | 97 | 15 | REJECTED | CAP_PRODUCT_LISTING_NO_DEMAND, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-092 | Kromatics MEP Consultants in Thane | 94 | 12 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-007 | Custom Bid for Services - For Laying of  | 88 | 8 | REJECTED | CAP_EXPIRED_TENDER, CAP_AGGREGATOR_UNVERIFIED, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-008 | optical fibre cable laying tender | 88 | 8 | REJECTED | CAP_EXPIRED_TENDER, CAP_AGGREGATOR_UNVERIFIED, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-091 | Fabrication & Erection of Pipelines Serv | 96 | 16 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-098 | News - MAHARASHTRA FOREST DEPARTMENT | 88 | 8 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_NO_PRODUCT_EVIDENCE |
| dom-085 | --: GAIL (India) Limited | Media Press R | 98 | 20 | REJECTED | CAP_GENERIC_PROJECT_NEWS, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-011 | Custom Bid for Services - Schedule 1 Lay | 84 | 8 | REJECTED | CAP_EXPIRED_TENDER, CAP_AGGREGATOR_UNVERIFIED, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-012 | supply of plb hdpe duct tender - railway | 84 | 8 | REJECTED | CAP_EXPIRED_TENDER, CAP_AGGREGATOR_UNVERIFIED, CAP_SINGLE_WEAK_SOURCE, CAP_NO_ACTION_ROUTE, CAP_NO_PRODUCT_EVIDENCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |
| dom-081 | Reliable HDPE Pipe Manufacturer in Nepal | 100 | 24 | RESEARCH_ONLY | CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE, CAP_ACCOUNT_UNIVERSE_SOURCE_ONLY |

## Method and limitations

* The benchmark maps workbook rows into scorer inputs heuristically. Each row
  carries a single source link, so corroboration is genuinely absent — which is
  the finding, not an artefact: the old system scored these in the 90s on
  exactly this much evidence.
* The mapping reads only fields a discovery pipeline could observe. It never
  reads a case's label.
* 53 of 150 cases carry a label. Labels come from the export
  workbook's hand-written rejection sheet, from failure patterns the prompt names
  outright, and from the prompt's expired-tender rule applied to a checkable
  date. The remaining cases are an explicit manual-review queue.
* No precision figure here should be read as a production estimate until the
  manual-review queue is labelled.
