# Engine retrieval evaluation — scoring policy v4.0.0

Rebuilt 2026-07-29T21:47:01.263Z from 14 persisted run(s) — see `--report-only`.
Every count is read from the database and cost is recovered from the run window.
Per-engine wall-clock time is the one thing a rebuild cannot know, and reads as
zero. Per-engine budget `{"tavily":6,"firecrawl":4,"llm":40}`, `maxResults` 6.

## What this measures, and what it does not

Supply, survival and cost per engine: how many results each engine's own
vocabulary retrieves, how far they get through prequalification, extraction and
scoring, which gate stops them, and what it cost.

**No precision or recall figure appears anywhere below.** Both are defined
against human labels and there are none (0 of the 25 confirmed positives the
benchmark requires). A Tier-A count is a count of leads that passed the gates,
which is a statement about the rules, not about whether the lead was any good.
Reporting the first as the second is the substitution this rebuild exists to
stop.

A few queries per engine is also too thin to rank engines with confidence. It is
enough to separate *retrieves nothing* from *retrieves plenty and loses it all*,
which is the distinction that decides what to fix.

**13 of 14 engines hit the 6-result cap** (DOMESTIC_PROJECT, RECURRING_ACCOUNT, EXPORT_BUYER, HYDROPONICS, PLANT_GUARD, SIPHONIC_DRAINAGE, SUCTION_HOSE, TANKS, PLB_DUCT, BOREWELL_SYSTEMS, SWR_DRAINAGE, HDPE_MDPE, EPC_CONTRACTOR), so their Raw figure is a floor rather than a count. The engines below the cap genuinely found less.

## Cross-engine funnel

| Engine | Queries | Raw | Prequal | Extracted | Scored | A | B | Strategic | Watch | Lost at | s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| DOMESTIC_PROJECT | 5 | 6 | 1 | 1 | 1 | 0 | 0 | 0 | 1 | prequalification (−83%) | 0 |
| RECURRING_ACCOUNT | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | prequalification (−100%) | 0 |
| EXPORT_BUYER | 6 | 6 | 2 | 2 | 2 | 0 | 0 | 1 | 0 | prequalification (−67%) | 0 |
| HYDROPONICS | 5 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | prequalification (−100%) | 0 |
| PLANT_GUARD | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | prequalification (−100%) | 0 |
| SIPHONIC_DRAINAGE | 6 | 6 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | extraction (−100%) | 0 |
| SUCTION_HOSE | 6 | 6 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | prequalification (−100%) | 0 |
| TANKS | 5 | 6 | 1 | 0 | 0 | 0 | 0 | 0 | 0 | extraction (−100%) | 0 |
| PVCO | 4 | 5 | 3 | 2 | 2 | 0 | 0 | 0 | 1 | prequalification (−40%) | 0 |
| PLB_DUCT | 6 | 6 | 6 | 3 | 3 | 0 | 0 | 0 | 1 | extraction (−50%) | 0 |
| BOREWELL_SYSTEMS | 6 | 6 | 2 | 2 | 2 | 0 | 0 | 0 | 2 | prequalification (−67%) | 0 |
| SWR_DRAINAGE | 6 | 6 | 2 | 1 | 1 | 0 | 0 | 0 | 1 | prequalification (−67%) | 0 |
| HDPE_MDPE | 6 | 6 | 3 | 1 | 1 | 0 | 0 | 0 | 1 | extraction (−67%) | 0 |
| EPC_CONTRACTOR | 6 | 6 | 5 | 4 | 4 | 0 | 0 | 0 | 3 | extraction (−20%) | 0 |
| **Total** | **79** | **83** | **26** | **16** | **16** | **0** | **0** | **1** | **10** | | **0** |

"Lost at" names the stage where the engine lost the largest share of what it had.

## Public-sector routing

| Engine | Public-sector results | Kept through prequalification |
| --- | ---: | ---: |
| DOMESTIC_PROJECT | 3 | 1 |
| HYDROPONICS | 1 | 0 |
| PLANT_GUARD | 1 | 0 |
| SIPHONIC_DRAINAGE | 4 | 1 |
| TANKS | 2 | 1 |
| PVCO | 1 | 1 |

Every public-sector result kept here would have been deleted by the pre-fix
predicate `v.role === "GOVERNMENT"`, before tender qualification saw it.

## Round-trip stability

**16/16 leads reload with an identical score and class**, across 14 engines and real persisted rows. Every lead in this run was rescored from its stored state rather than read off the row, so this is re-proved per engine rather than asserted once.

## Cost

Recovered from the evaluation's time window — the first run's start to the last
page extracted. `ConnectorLog` carries no campaign, so this is **approximate in
both directions**: it counts anything else that called a provider inside that
window, and misses any of this evaluation's own calls that fell outside it. The
figures from the live run were 168 Tavily, 12 Firecrawl and $0.1636.

| Provider | Amount | Unit |
| --- | ---: | --- |
| FIRECRAWL | 12 | provider credits |
| TAVILY | 168 | provider credits |
| LLM | $0.1611 | USD |

Model cost per scored lead: **$0.0101**. Tavily and
Firecrawl dollar cost depends on the plan and is not derivable from a credit
count, so it is not asserted. Cost per *verified* opportunity is not computed
either — that needs the human review that has not happened.

## Per-engine detail

### DOMESTIC_PROJECT — Domestic Live Projects

DOMESTIC, West Bengal. Product `CPVC pipes / uPVC pipes`, buyer
`developer / main contractor`. Signals go stale after 365 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (5):

- `MEP package tender West Bengal residential township plumbing project announced sanctioned 2026 India -"property listing" -"flats for sale" -"real estate investment" -"home loan" -job -vacancy -recruitment -salary CPVC`
- `plumbing package awarded West Bengal commercial drainage project announced sanctioned 2026 India -"property listing" -"flats for sale" -"real estate investment" -"home loan" -job -vacancy -recruitment -salary CPVC CPVC`
- `procurement plumbing materials West Bengal hospital water supply project announced sanctioned 2026 India -"property listing" -"flats for sale" -"real estate investment" -"home loan" -job -vacancy -recruitment -salary`
- `plumbing package awarded West Bengal drainage DPR approved administrative approval scheme 2026 India -"property listing" -"flats for sale" -"real estate investment" -"home loan" -job -vacancy -recruitment -salary CPVC`
- `procurement plumbing materials West Bengal water supply DPR approved administrative approval scheme India -"property listing" -"flats for sale" -"real estate investment" -"home loan" -job -vacancy -recruitment -salary`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 1 |
| Rejected at prequalification | 5 |
| Extraction succeeded | 1 |
| Extraction failed | 0 |
| Scored leads | 1 |
| Conversion failed | 0 |

**Hosts returned:** `tenders.infralens.in` ×2, `chemanager-online.com` ×1, `icra.in` ×1, `tbsnews.net` ×1, `thenewsmill.com` ×1

**Source tiers:** `Tier 4` ×3, `Tier 3` ×2, `Tier 1` ×1   **Issuers:** `GOVERNMENT` ×3, `PRIVATE` ×2, `UNKNOWN` ×1

**Prequalification rejected for:** `LLM prefilter: DIRECTORY/GOVERNMENT` ×2, `LLM prefilter: SELLER/PRIVATE` ×2, `No DOMESTIC_PROJECT demand keywords — stored for research, not lead creation` ×1

**Gates failed:** `GATE_CONCRETE_ACTION` ×1, `GATE_CREDIBLE_EVIDENCE` ×1, `GATE_NAMED_ENTITY` ×1

**Caps applied:** `CAP_UNKNOWN_SIGNAL_DATE` ×1

**Evidence source roles:** `UNKNOWN` ×2

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **JJM 2.0** — WATCHLIST_SIGNAL (44)
  - icra.in
  - Failed gates: GATE_NAMED_ENTITY, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION
  - Caps: CAP_UNKNOWN_SIGNAL_DATE

---

### RECURRING_ACCOUNT — Recurring-Demand Accounts

DOMESTIC, West Bengal. Product `PVC pipes / CPVC pipes`, buyer
`dealer / distributor`. Signals go stale after 540 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, DIRECTORY.

Queries issued (6):

- `dealership enquiry West Bengal building material trade plumbing trade project announced sanctioned 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course`
- `distributor wanted West Bengal plumbing trade irrigation trade project announced sanctioned 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course PVC PVC`
- `new branch opened West Bengal irrigation trade borewell project announced sanctioned 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course PVC pipes`
- `dealership enquiry West Bengal annual maintenance contract awarded plumbing trade 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course PVC pipes`
- `distributor wanted West Bengal annual maintenance contract awarded irrigation trade 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course PVC pipes`
- `new branch opened West Bengal annual maintenance contract awarded borewell 2026 India -"franchise investment" -"business opportunity blog" -job -vacancy -recruitment -salary -internship -course PVC pipes`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 0 |
| Rejected at prequalification | 6 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `chemanager-online.com` ×1, `dexinpipe.com` ×1, `laserpowerinfra.com` ×1, `mdpi.com` ×1, `princepipes.com` ×1, `utkarshpipes.in` ×1

**Source tiers:** `Tier 4` ×5, `Tier 2` ×1   **Issuers:** `UNKNOWN` ×5, `PRIVATE` ×1

**Prequalification rejected for:** `Competitor / seller / marketplace page — sells pipes, does not buy them` ×2, `No RECURRING_ACCOUNT demand keywords — stored for research, not lead creation` ×2, `LLM prefilter: SELLER/PRIVATE` ×1, `Social/lifestyle/blog content — not a demand source` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### EXPORT_BUYER — Export Buyers & Distributors

EXPORT, Bangladesh. Product `PVC pipes / CPVC pipes`, buyer
`importer / distributor`. Signals go stale after 180 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, AGGREGATOR.

Queries issued (6):

- `Bangladesh PVC pipes dealer brands Supreme Astral Finolex Prince -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary`
- `Bangladesh CPVC pipes dealer brands Supreme Astral Finolex Prince -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary`
- `Bangladesh uPVC fittings dealer brands Supreme Astral Finolex Prince -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary`
- `import shipment pipe fittings Bangladesh building materials trade plumbing project announced sanctioned 2026 -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary PPR PPR`
- `seeking supplier CPVC Bangladesh plumbing wholesale drainage project announced sanctioned 2026 -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary PPR pipe`
- `distributor wanted Bangladesh construction contracting water supply project announced sanctioned 2026 -alibaba -made-in-china -"trade fair listing" -"company directory" -job -vacancy -recruitment -salary PPR pipe`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 2 |
| Rejected at prequalification | 4 |
| Extraction succeeded | 2 |
| Extraction failed | 0 |
| Scored leads | 2 |
| Conversion failed | 0 |

**Hosts returned:** `aajjo.com` ×1, `aiib.org` ×1, `astralcpvcpro.wordpress.com` ×1, `ifanpro.com` ×1, `newtonexports.com` ×1, `optimaltradingbd.com` ×1

**Source tiers:** `Tier 4` ×4, `Tier 2` ×2   **Issuers:** `UNKNOWN` ×4, `PRIVATE` ×2

**Prequalification rejected for:** `No EXPORT_BUYER demand keywords — stored for research, not lead creation` ×3, `Competitor / seller / marketplace page — sells pipes, does not buy them` ×1

**Gates failed:** `GATE_COMMERCIAL_ROUTE` ×2, `GATE_CONCRETE_ACTION` ×2, `GATE_CREDIBLE_EVIDENCE` ×2, `GATE_NO_DISQUALIFIER` ×2, `GATE_CURRENT_TRIGGER` ×1

**Caps applied:** `CAP_NO_ACTION_ROUTE` ×2, `CAP_SUSPECTED_COMPETITOR` ×1, `CAP_UNKNOWN_SIGNAL_DATE` ×1

**Evidence source roles:** `UNKNOWN` ×2

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **Optimal Trading Limited** — STRATEGIC_ACCOUNT_TO_QUALIFY (61)
  - optimaltradingbd.com
  - Failed gates: GATE_CREDIBLE_EVIDENCE, GATE_COMMERCIAL_ROUTE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_UNKNOWN_SIGNAL_DATE, CAP_NO_ACTION_ROUTE
- **Construction & Building Materials Exporter from India** — REJECTED (0)
  - newtonexports.com
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_COMMERCIAL_ROUTE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_SUSPECTED_COMPETITOR, CAP_NO_ACTION_ROUTE

---

### HYDROPONICS — Hydroponics

DOMESTIC, West Bengal. Product `NFT channel / hydroponic growing channel`, buyer
`hydroponic farm owner / greenhouse integrator`. Signals go stale after 240 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (5):

- `hydroponic farm setup West Bengal commercial hydroponics NFT systems project announced sanctioned 2026 India -"home hydroponics kit" -hobby -diy -"grow light review" -job -vacancy -recruitment -salary NFT channel`
- `polyhouse project subsidy approved West Bengal protected cultivation DWC project announced sanctioned 2026 India -"home hydroponics kit" -hobby -diy -"grow light review" -job -vacancy -recruitment -salary NFT channel`
- `NFT system installation West Bengal agri-tech vertical farming project announced sanctioned 2026 India -"home hydroponics kit" -hobby -diy -"grow light review" -job -vacancy -recruitment -salary NFT channel`
- `polyhouse project subsidy approved West Bengal protected cultivation expansion new branch capacity 2026 India -"home hydroponics kit" -hobby -diy -"grow light review" -job -vacancy -recruitment -salary NFT channel`
- `NFT system installation West Bengal agri-tech expansion new branch capacity 2026 India -"home hydroponics kit" -hobby -diy -"grow light review" -job -vacancy -recruitment -salary NFT channel`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 0 |
| Rejected at prequalification | 6 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `agriplast.co.in` ×1, `global-agriculture.com` ×1, `meriyojana.app` ×1, `plantarchives.org` ×1, `telegraphindia.com` ×1, `tracxn.com` ×1

**Source tiers:** `Tier 4` ×6   **Issuers:** `UNKNOWN` ×5, `GOVERNMENT` ×1

**Prequalification rejected for:** `LLM prefilter: DIRECTORY/UNKNOWN` ×2, `No HYDROPONICS demand keywords — stored for research, not lead creation` ×2, `LLM prefilter: DIRECTORY/GOVERNMENT` ×1, `Social/lifestyle/blog content — not a demand source` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### PLANT_GUARD — Plant & Sapling Guards

DOMESTIC, Assam. Product `tree guard / plant guard`, buyer
`tea estate manager / plantation company`. Signals go stale after 180 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (6):

- `replantation programme Assam tea tea replantation project announced sanctioned 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary tree guard`
- `sapling procurement tender Assam rubber afforestation project announced sanctioned 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary tree guard`
- `plantation drive lakh saplings Assam coffee highway landscaping project announced sanctioned 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary tree guard`
- `replantation programme Assam tree guard tea replantation tender supply 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary`
- `sapling procurement tender Assam plant guard afforestation tender supply 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary`
- `plantation drive lakh saplings Assam sapling guard highway landscaping tender supply 2026 India -"garden decor" -houseplant -bonsai -"seed sale" -job -vacancy -recruitment -salary`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 0 |
| Rejected at prequalification | 6 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `dailypioneer.com` ×1, `eprocurentpc.nic.in` ×1, `forest.assam.gov.in` ×1, `ndtv.com` ×1, `outlookmoney.com` ×1, `sriramsias.com` ×1

**Source tiers:** `Tier 4` ×4, `Tier 1` ×2   **Issuers:** `UNKNOWN` ×5, `GOVERNMENT` ×1

**Prequalification rejected for:** `No PLANT_GUARD demand keywords — stored for research, not lead creation` ×5, `LLM prefilter: BUYER/GOVERNMENT` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### SIPHONIC_DRAINAGE — Siphonic Roof Drainage

DOMESTIC, West Bengal. Product `siphonic roof drainage / siphonic rainwater system`, buyer
`MEP consultant / drainage consultant`. Signals go stale after 300 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (6):

- `roof drainage package tender West Bengal logistics and warehousing warehouse roof project India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary`
- `rainwater disposal system design West Bengal industrial logistics park project announced India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary`
- `siphonic system specification West Bengal data centres PEB shed project announced sanctioned India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary`
- `roof drainage package tender West Bengal roofing package awarded warehouse roof 2026 India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary`
- `rainwater disposal system design West Bengal roofing package awarded logistics park 2026 India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary`
- `siphonic system specification West Bengal roofing package awarded PEB shed 2026 India -"gutter cleaning" -"residential downpipe" -"home improvement" -"roof repair service" -job -vacancy -recruitment -salary siphonic`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 1 |
| Rejected at prequalification | 5 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `chronicleclub.in` ×1, `india.abhijeetshirke.in` ×1, `kishoreindustries.in` ×1, `rites.com` ×1, `static.aitcofficial.org` ×1, `tendershark.com` ×1

**Source tiers:** `Tier 4` ×3, `Tier 1` ×2, `Tier 2` ×1   **Issuers:** `GOVERNMENT` ×3, `PRIVATE` ×1, `PSU` ×1, `UNKNOWN` ×1

**Prequalification rejected for:** `LLM prefilter: DIRECTORY/GOVERNMENT` ×2, `LLM prefilter: BUYER/PSU` ×1, `LLM prefilter: SELLER/PRIVATE` ×1, `LLM prefilter: UNCLEAR/UNKNOWN` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### SUCTION_HOSE — Suction Hose

DOMESTIC, Assam. Product `suction hose / delivery hose`, buyer
`pump dealer / irrigation dealer`. Signals go stale after 365 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, DIRECTORY.

Queries issued (6):

- `Assam suction hose dealer distributor stockist India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`
- `Assam delivery hose dealer distributor stockist India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`
- `Assam PVC suction hose dealer distributor stockist India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`
- `Assam suction hose dealer brands Supreme Astral Finolex Prince India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`
- `Assam delivery hose dealer brands Supreme Astral Finolex Prince India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`
- `Assam PVC suction hose dealer brands Supreme Astral Finolex Prince India -"vacuum cleaner hose" -"fire hose reel" -"medical suction" -"car wash" -job -vacancy -recruitment -salary`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 0 |
| Rejected at prequalification | 6 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `business.moglix.com` ×1, `finolexpipes.com` ×1, `hicinternational.in` ×1, `hjhose.en.made-in-china.com` ×1, `hydraulichosepipes.com` ×1, `indflex.com` ×1

**Source tiers:** `Tier 4` ×6   **Issuers:** `UNKNOWN` ×5, `PRIVATE` ×1

**Prequalification rejected for:** `Competitor / seller / marketplace page — sells pipes, does not buy them` ×2, `Competing manufacturer's own website — sells these products, does not buy them` ×1, `LLM prefilter: SELLER/PRIVATE` ×1, `LLM prefilter: SELLER/UNKNOWN` ×1, `Social/lifestyle/blog content — not a demand source` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### TANKS — Water Tanks

DOMESTIC, Odisha. Product `water storage tank / overhead tank`, buyer
`developer / plumbing contractor`. Signals go stale after 300 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, DIRECTORY.

Queries issued (5):

- `water storage tank procurement Odisha residential building water storage project announced sanctioned 2026 India -aquarium -"septic tank cleaning" -"fuel tank" -"water tanker service" -job -vacancy -recruitment -salary`
- `tank replacement tender Odisha hospital firefighting reserve project announced sanctioned 2026 India -aquarium -"septic tank cleaning" -"fuel tank" -"water tanker service" -job -vacancy -recruitment -salary water water`
- `handover commissioning water storage Odisha hostel industrial process water project announced sanctioned India -aquarium -"septic tank cleaning" -"fuel tank" -"water tanker service" -job -vacancy -recruitment -salary`
- `tank replacement tender Odisha hospital occupancy 2026 India -aquarium -"septic tank cleaning" -"fuel tank" -"water tanker service" -job -vacancy -recruitment -salary water storage tank`
- `handover commissioning water storage Odisha hostel handover 2026 India -aquarium -"septic tank cleaning" -"fuel tank" -"water tanker service" -job -vacancy -recruitment -salary water storage tank`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 1 |
| Rejected at prequalification | 5 |
| Extraction succeeded | 0 |
| Extraction failed | 0 |
| Scored leads | 0 |
| Conversion failed | 0 |

**Hosts returned:** `tenders.infralens.in` ×3, `infra.economictimes.indiatimes.com` ×1, `markets.ft.com` ×1, `odisharay.com` ×1

**Source tiers:** `Tier 1` ×3, `Tier 4` ×2, `Tier 2` ×1   **Issuers:** `UNKNOWN` ×3, `GOVERNMENT` ×2, `PRIVATE` ×1

**Prequalification rejected for:** `No TANKS demand keywords — stored for research, not lead creation` ×2, `LLM prefilter: DIRECTORY/GOVERNMENT` ×1, `LLM prefilter: SELLER/PRIVATE` ×1, `TANKS negative term matched ("septic tank cleaning") — stored for research, not lead creation` ×1

**Gates failed:** _none_

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

_No lead reached scoring._

---

### PVCO — PVCO / O-PVC Pipes

DOMESTIC, Odisha. Product `PVC-O / PVCO`, buyer
`PHE/PHED engineer / water board executive engineer`. Signals go stale after 270 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (4):

- `notice inviting tender water supply Odisha municipal water supply bulk water transmission project announced sanctioned 2026 India -presentation -seminar -webinar -"case study" -brochure -"market report" -job -vacancy`
- `pumping main tender Odisha irrigation clear water rising main project announced sanctioned 2026 India -presentation -seminar -webinar -"case study" -brochure -"market report" -job -vacancy PVC-O`
- `notice inviting tender water supply Odisha bulk water transmission DPR approved administrative approval scheme 2026 India -presentation -seminar -webinar -"case study" -brochure -"market report" -job -vacancy PVC-O`
- `supply of PVC-O pipes Odisha raw water rising main DPR approved administrative approval scheme 2026 India -presentation -seminar -webinar -"case study" -brochure -"market report" -job -vacancy`

| Stage | Count |
| --- | ---: |
| Raw results stored | 5 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 3 |
| Rejected at prequalification | 2 |
| Extraction succeeded | 2 |
| Extraction failed | 0 |
| Scored leads | 2 |
| Conversion failed | 0 |

**Hosts returned:** `amrut.mohua.gov.in` ×2, `agrospectrumindia.com` ×1, `chemanager-online.com` ×1, `republicworld.com` ×1

**Source tiers:** `Tier 1` ×2, `Tier 4` ×2, `Tier 3` ×1   **Issuers:** `UNKNOWN` ×3, `GOVERNMENT` ×1, `PRIVATE` ×1

**Prequalification rejected for:** `LLM prefilter: SELLER/PRIVATE` ×1, `No PVCO demand keywords — stored for research, not lead creation` ×1

**Gates failed:** `GATE_CONCRETE_ACTION` ×2, `GATE_CREDIBLE_EVIDENCE` ×1, `GATE_FRESHNESS` ×1, `GATE_NAMED_ENTITY` ×1, `GATE_NO_DISQUALIFIER` ×1

**Caps applied:** `CAP_UNKNOWN_SIGNAL_DATE` ×2, `CAP_SINGLE_WEAK_SOURCE` ×1, `CAP_SUSPECTED_COMPETITOR` ×1

**Evidence source roles:** `OFFICIAL` ×3, `UNKNOWN` ×1

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **Status of Water Supply Projects with Water Treatment Plants (WTPs) updated by the States/ UTs on AMRUT 2.0 Portal (as on** — WATCHLIST_SIGNAL (51)
  - amrut.mohua.gov.in
  - Failed gates: GATE_NAMED_ENTITY, GATE_CONCRETE_ACTION
  - Caps: CAP_UNKNOWN_SIGNAL_DATE
- **Strengthening India’⁠s‍ Farms** — REJECTED (0)
  - republicworld.com
  - Failed gates: GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_SUSPECTED_COMPETITOR, CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE

---

### PLB_DUCT — PLB Ducts & Telecom Infrastructure

DOMESTIC, West Bengal. Product `PLB duct / permanently lubricated duct`, buyer
`telecom infrastructure contractor / OFC laying contractor`. Signals go stale after 270 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (6):

- `BharatNet phase tender West Bengal PLB duct optical fibre cable laying tender supply India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct"`
- `optical fibre cable laying tender West Bengal permanently lubricated duct BharatNet India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct"`
- `PLB duct procurement West Bengal PLB HDPE duct FTTH rollout tender supply 2026 India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct"`
- `BharatNet phase tender West Bengal fibre rollout contract awarded optical fibre cable India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct"`
- `optical fibre cable laying tender West Bengal duct laying work order BharatNet India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct" PLB`
- `PLB duct procurement West Bengal fibre rollout contract awarded FTTH rollout 2026 India -"air duct" -"hvac duct" -"ducting fabrication" -"duct cleaning" -"ventilation duct" -chimney -"dryer vent" -"sheet metal duct"`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 6 |
| Rejected at prequalification | 0 |
| Extraction succeeded | 3 |
| Extraction failed | 0 |
| Scored leads | 3 |
| Conversion failed | 0 |

**Hosts returned:** `dot.gov.in` ×1, `indiasnews.net` ×1, `itiltd.in` ×1, `tcil.net.in` ×1, `tendernews.com` ×1, `totaltele.com` ×1

**Source tiers:** `Tier 4` ×5, `Tier 1` ×1   **Issuers:** `UNKNOWN` ×6

**Prequalification rejected for:** _none_

**Gates failed:** `GATE_CONCRETE_ACTION` ×3, `GATE_CREDIBLE_EVIDENCE` ×3, `GATE_FRESHNESS` ×2, `GATE_NO_DISQUALIFIER` ×2, `GATE_CURRENT_TRIGGER` ×1, `GATE_NAMED_ENTITY` ×1

**Caps applied:** `CAP_UNKNOWN_SIGNAL_DATE` ×2, `CAP_NO_PRODUCT_EVIDENCE` ×1, `CAP_SINGLE_WEAK_SOURCE` ×1

**Evidence source roles:** `UNKNOWN` ×3

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **BHARAT SANCHAR NIGAM LIMITED** — WATCHLIST_SIGNAL (40)
  - tcil.net.in
  - Failed gates: GATE_PRODUCT_FIT, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION
  - Caps: CAP_UNKNOWN_SIGNAL_DATE, CAP_NO_PRODUCT_EVIDENCE
- **Tenders For optical fiber** — RESEARCH_ONLY (31)
  - tendernews.com
  - Failed gates: GATE_NAMED_ENTITY, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_UNKNOWN_SIGNAL_DATE, CAP_SINGLE_WEAK_SOURCE
- **IFA Steels Expands Welded Wire Mesh Production Capacity Under Weld King Brand** — RESEARCH_ONLY (32)
  - indiasnews.net
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: none

---

### BOREWELL_SYSTEMS — Borewell & Column Pipe Systems

DOMESTIC, Bihar. Product `column pipe / casing pipe`, buyer
`borewell contractor / submersible pump dealer`. Signals go stale after 240 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, DIRECTORY.

Queries issued (6):

- `borewell column pipe tender Bihar column pipe borewell tender supply 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog"`
- `tubewell drilling tender Bihar casing pipe tubewell tender supply 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog"`
- `submersible pump supply tender Bihar screen pipe submersible pump installation tender supply 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog"`
- `borewell column pipe tender Bihar handpump tubewell contract borewell 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog"`
- `tubewell drilling tender Bihar drilling contractor awarded tubewell 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog" column pipe`
- `borewell column pipe tender Bihar rural water supply borewell project announced sanctioned 2026 India -"oil well" -"gas well" -offshore -"oil rig" -drillship -hydrocarbon -crude -"borewell recharge blog"`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 2 |
| Rejected at prequalification | 4 |
| Extraction succeeded | 2 |
| Extraction failed | 0 |
| Scored leads | 2 |
| Conversion failed | 0 |

**Hosts returned:** `tendernews.com` ×2, `worldoil.com` ×2, `eprocure.gov.in` ×1, `tritypipes.com` ×1

**Source tiers:** `Tier 4` ×5, `Tier 1` ×1   **Issuers:** `UNKNOWN` ×6

**Prequalification rejected for:** `BOREWELL_SYSTEMS negative term matched ("offshore") — stored for research, not lead creation` ×1, `Engine disqualifier keyword matched` ×1, `No BOREWELL_SYSTEMS demand keywords — stored for research, not lead creation` ×1, `Social/lifestyle/blog content — not a demand source` ×1

**Gates failed:** `GATE_CONCRETE_ACTION` ×2, `GATE_CREDIBLE_EVIDENCE` ×2, `GATE_NAMED_ENTITY` ×2, `GATE_NO_DISQUALIFIER` ×2, `GATE_CURRENT_TRIGGER` ×1

**Caps applied:** `CAP_UNKNOWN_SIGNAL_DATE` ×1

**Evidence source roles:** `UNKNOWN` ×2

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **Tenders For geotechnical drilling** — WATCHLIST_SIGNAL (44)
  - tendernews.com
  - Failed gates: GATE_NAMED_ENTITY, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_UNKNOWN_SIGNAL_DATE
- **Tenders For submersible pump** — WATCHLIST_SIGNAL (45)
  - tendernews.com
  - Failed gates: GATE_NAMED_ENTITY, GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: none

---

### SWR_DRAINAGE — SWR Drainage Systems

DOMESTIC, West Bengal. Product `SWR pipe / soil waste rainwater pipe`, buyer
`plumbing contractor / builder`. Signals go stale after 240 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS, DIRECTORY.

Queries issued (6):

- `plumbing package awarded West Bengal SWR pipe building soil and waste tender supply 2026 India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary`
- `sanitary works tender West Bengal soil waste rainwater pipe rainwater downpipe tender supply India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary`
- `SWR pipe supply tender West Bengal SWR fittings toilet drainage tender supply 2026 India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary`
- `plumbing package awarded West Bengal plumbing package awarded building soil and waste 2026 India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary`
- `sanitary works tender West Bengal drainage line laying contract rainwater downpipe 2026 India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary SWR`
- `plumbing package awarded West Bengal residential housing NIT 2026 India -"drain cleaning" -"plumber near me" -"blocked drain service" -"septic tank cleaning" -job -vacancy -recruitment -salary SWR pipe`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 2 |
| Rejected at prequalification | 4 |
| Extraction succeeded | 1 |
| Extraction failed | 1 |
| Scored leads | 1 |
| Conversion failed | 0 |

**Hosts returned:** `gailtenders.in` ×1, `rgp.jk.gov.in` ×1, `tender247.com` ×1, `tendernews.com` ×1, `vajiraoinstitute.com` ×1, `wbpcb.gov.in` ×1

**Source tiers:** `Tier 4` ×3, `Tier 1` ×2, `Tier 3` ×1   **Issuers:** `UNKNOWN` ×6

**Prequalification rejected for:** `No SWR_DRAINAGE demand keywords — stored for research, not lead creation` ×4

**Gates failed:** `GATE_CONCRETE_ACTION` ×1, `GATE_CREDIBLE_EVIDENCE` ×1, `GATE_NAMED_ENTITY` ×1, `GATE_NO_DISQUALIFIER` ×1

**Caps applied:** `CAP_UNKNOWN_SIGNAL_DATE` ×1

**Evidence source roles:** `UNKNOWN` ×2

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **Tenders For PIPE AND FITTINGS** — WATCHLIST_SIGNAL (44)
  - tendernews.com
  - Failed gates: GATE_NAMED_ENTITY, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_UNKNOWN_SIGNAL_DATE

---

### HDPE_MDPE — HDPE / MDPE Pipe Systems

DOMESTIC, West Bengal. Product `HDPE pipe / MDPE pipe`, buyer
`city gas distribution licensee / PHED engineer`. Signals go stale after 270 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (6):

- `city gas distribution network tender West Bengal HDPE pipe water distribution tender supply 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary`
- `MDPE pipe supply tender West Bengal MDPE pipe gas distribution tender supply 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary`
- `PNG network rollout West Bengal PE 63 city gas network tender supply 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary`
- `city gas distribution network tender West Bengal gas distribution contractor awarded water distribution 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary`
- `MDPE pipe supply tender West Bengal gas distribution contractor awarded gas distribution 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary`
- `PNG network rollout West Bengal gas distribution contractor awarded city gas network 2026 India -"plastic recycling" -scrap -"pipe bending machine" -"hdpe sheet" -job -vacancy -recruitment -salary HDPE pipe`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 3 |
| Rejected at prequalification | 3 |
| Extraction succeeded | 1 |
| Extraction failed | 0 |
| Scored leads | 1 |
| Conversion failed | 0 |

**Hosts returned:** `mordorintelligence.com` ×1, `ngsindia.org` ×1, `pngrb.gov.in` ×1, `s3-ap-southeast-1.amazonaws.com` ×1, `tendernews.com` ×1, `timesofindia.indiatimes.com` ×1

**Source tiers:** `Tier 4` ×4, `Tier 1` ×1, `Tier 2` ×1   **Issuers:** `UNKNOWN` ×6

**Prequalification rejected for:** `No HDPE_MDPE demand keywords — stored for research, not lead creation` ×2, `Social/lifestyle/blog content — not a demand source` ×1

**Gates failed:** `GATE_CONCRETE_ACTION` ×1, `GATE_CREDIBLE_EVIDENCE` ×1, `GATE_CURRENT_TRIGGER` ×1, `GATE_NO_DISQUALIFIER` ×1

**Caps applied:** _none_

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **Pathways for Transmission of Hydrogen in Natural Gas ...** — WATCHLIST_SIGNAL (45)
  - pngrb.gov.in
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: none

---

### EPC_CONTRACTOR — EPC & Contractor Awards

DOMESTIC, West Bengal. Product `piping package / MEP package`, buyer
`EPC procurement head / MEP contractor`. Signals go stale after 365 days.
Tier-A-capable source roles: OFFICIAL, PROJECT_OWNER, TRADE_PRESS.

Queries issued (6):

- `bags order worth crore West Bengal bags order worth crore EPC contract 2026 India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment piping package`
- `wins contract for West Bengal wins contract for turnkey project 2026 India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment piping package`
- `letter of award received West Bengal letter of award received subcontract package 2026 India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment piping`
- `bags order worth crore West Bengal water infrastructure EPC contract project announced India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment piping`
- `wins contract for West Bengal industrial construction turnkey project project announced India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment`
- `letter of award received West Bengal housing subcontract package project announced sanctioned India -"share price" -"stock recommendation" -"buy sell rating" -"quarterly results analysis" -IPO -job -vacancy -recruitment`

| Stage | Count |
| --- | ---: |
| Raw results stored | 6 |
| Duplicates skipped before spend | 0 |
| Passed prequalification | 5 |
| Rejected at prequalification | 1 |
| Extraction succeeded | 4 |
| Extraction failed | 0 |
| Scored leads | 4 |
| Conversion failed | 0 |

**Hosts returned:** `aiimskalyani.edu.in` ×1, `chemanalyst.com` ×1, `indialandconverter.in` ×1, `par.wb.gov.in` ×1, `tndindia.com` ×1, `wbpcb.gov.in` ×1

**Source tiers:** `Tier 4` ×4, `Tier 1` ×2   **Issuers:** `UNKNOWN` ×6

**Prequalification rejected for:** `No EPC_CONTRACTOR demand keywords — stored for research, not lead creation` ×1

**Gates failed:** `GATE_CONCRETE_ACTION` ×4, `GATE_CREDIBLE_EVIDENCE` ×4, `GATE_CURRENT_TRIGGER` ×4, `GATE_NO_DISQUALIFIER` ×4, `GATE_COMMERCIAL_ROUTE` ×2, `GATE_FRESHNESS` ×1

**Caps applied:** `CAP_NO_ACTION_ROUTE` ×2

**Evidence source roles:** _none_

**Official-source recovery:** 0 candidate(s) considered, 0 accepted.

Leads:

- **House Construction Costs in West Bengal (2026)** — REJECTED (17)
  - indialandconverter.in
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_FRESHNESS, GATE_CREDIBLE_EVIDENCE, GATE_COMMERCIAL_ROUTE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_NO_ACTION_ROUTE
- **L&T Bags Rs.15,000 Crore Mega Metals EPC Orders to Boost India's Capacity Expansion** — WATCHLIST_SIGNAL (49)
  - chemanalyst.com
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: none
- **Short Stories** — WATCHLIST_SIGNAL (34)
  - tndindia.com
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_COMMERCIAL_ROUTE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: CAP_NO_ACTION_ROUTE
- **OPEN E** — WATCHLIST_SIGNAL (44)
  - aiimskalyani.edu.in
  - Failed gates: GATE_CURRENT_TRIGGER, GATE_CREDIBLE_EVIDENCE, GATE_CONCRETE_ACTION, GATE_NO_DISQUALIFIER
  - Caps: none

## Clean-up

`npm run eval:engines -- --cleanup` removes every campaign tagged `ENGINE-EVAL`
and its runs, results, leads, evidence, matches and reservations.
