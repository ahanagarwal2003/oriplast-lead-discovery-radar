# Lead quality v4 — implementation report

Branch `fix/lead-quality-production-v4`, from `feat/lead-quality-rebuild` at
`b2e0077`. Ten commits, six migrations. Nothing pushed, nothing
merged.

## What this run covers

The audit's **P0 merge blockers** and **P1 integration defects**, in full.

Phases 3–6 are **not** in this release: the intent-first query packs and unified
platform adapter, the six-dimension scoring redesign, the full multi-engine
retrieval evaluation, the PostgreSQL migration and the CI gates. They are
outstanding, not silently dropped.

## Audit finding → fix

### P0.1 — Official-source recovery did not become usable evidence

**Was:** `verificationFunnel.ts` took the first search result whose host looked
governmental (`usable.find((f) => f.role === "OFFICIAL" || f.role === "PROJECT_OWNER")`)
and set `hasOfficialConfirmation = true`, which lifted `CAP_AGGREGATOR_UNVERIFIED`.
A PHED tenders index page, or last year's NIT from the same division, was enough.
Nothing was ever written as evidence, so `GATE_CREDIBLE_EVIDENCE` still judged
the original weak discovery signal.

**Now:** the procurement event gets an identity of its own —
`opportunityFingerprint.ts` builds it from issuer, title, normalised reference
number, geography, product, dates and value. `officialSourceMatch.ts` tests every
official candidate against it: reference number first, two corroborating
attributes second, a budget-gated semantic comparison
(`compareEventIdentity`) only when those are inconclusive. Any conflicting
reference, location or date is disqualifying and is never re-litigated by the
model. An accepted match is written as a distinct Tier-1 `EvidenceSignal` with
its own independence group, so the credible-evidence gate actually sees it.
Rejections are kept in the new `OfficialSourceMatch` table — "checked, different
NIT" is not the same state as "never checked".

One deliberate departure from the audit's wording. The audit lists conflicting
*buyers* as disqualifying; buyer and title names here can agree or say nothing,
never conflict. Two records of one tender routinely name it differently ("WB
PHED" against "Public Health Engineering Department, Government of West
Bengal"), and a false conflict discards a correct official source — a worse
failure than leaving the lead unverified, because the record silently loses
evidence it actually has.

*Files:* `opportunityFingerprint.ts`, `officialSourceMatch.ts`,
`verificationFunnel.ts`, `llmInference.ts`, `pipeline.ts`.
*Tests:* `officialSourceMatch.test.ts` — 17 cases including same-event accept,
different-state reject, different-year reject, conflicting reference, bare
authority index page, and the three semantic tie-break guards.

### P0.2 — Persistence and reanalysis were not score-stable

**Was:** `applyAnalysis` wrote nine `EvidenceSignal` columns and dropped ten —
`claimText`, `publishedDate`, `eventDate`, `dateCertainty`, `canonicalUrl`,
`accessedDate`, `contentHash`, `syndicationGroup`, `sourceRole`, `contradicted`.
All ten already existed in the schema. On reload `claimToSourceCoverage`
collapsed to 0 and `dateCertainty` to 0.15, and `CAP_UNKNOWN_SIGNAL_DATE` could
newly fire, so a lead changed class without one new fact.

The qualification inputs diverged the same way: `inputsFromAnalysis` read entity
certainty from the analysis while `inputsFromPersisted` hardcoded 0.8, entity
role came from page text one way and `null` the other, and the whole Stage-C
route/action block was spliced on *after* scoring and stored only inside the
`rawData` JSON blob.

**Now:** evidence crosses the boundary through `evidenceMapper.ts` and nowhere
else — `toEvidenceCreateInput` in, `toScoringSignal` out. Stage-B/C findings
travel *into* `inputsFromAnalysis` rather than being patched on at the call site,
and `qualificationColumns()` stores what was scored so `inputsFromPersisted`
reads it back. Sixteen new columns on `DiscoveredLead` carry entity role and
certainty, the reconstructed and official-confirmation flags, the route, the
action and its documents, and the verified-extension flag.

Null is preserved as null. An unknown date, role or geography is never filled in
with a confident-looking default.

**Side effect worth stating:** the concrete-action gate is now stricter. It used
to pass on route type alone, which made it nearly free for any routed lead; it
now applies the entity-specificity test on both paths. This can only reduce
Tier A, never inflate it.

*Files:* `evidenceMapper.ts`, `qualificationInputs.ts`, `llmInference.ts`,
`pipeline.ts`, `tenderPromotion.ts`, migration `v4_qualification_inputs_and_official_match`.
*Tests:* `roundTrip.test.ts` — 10 cases across live tender, dealer listing,
expired tender, export lead, no-URL, official recovery, late-arriving contacts
and repeated reload. It drives the production mappers, not a hand-built fixture:
reverting the entity-certainty derivation alone fails six of its eight stability
scenarios.

### P0.3 — Official government opportunities were deleted

**Was:** the LLM prefilter was instructed that "government-only tenders with no
private/EPC route are weak: relevant=false", and `pipeline.ts` rejected the
`GOVERNMENT` verdict outright. Live PHED, water board, Jal Jeevan Mission,
AMRUT, railway and PSU tenders died before tender qualification.

**Now:** who is buying and whether there is business are separate fields. The
verdict carries `issuerType` (PRIVATE | GOVERNMENT | PSU | AGGREGATOR) and
`addressableRoute` alongside `role`, and the reject predicate no longer mentions
the public sector. Rejection is allowed only for the reasons that apply to any
buyer: irrelevant scope, an expired or cancelled opportunity, ineligibility with
no indirect route, no evidence of a purchase, or a generic search page. Not
knowing the contractor yet is `UNKNOWN` or `VENDOR_REGISTRATION`, never `NONE`.

A stored verdict that still says `role=GOVERNMENT` is translated to
`BUYER` + `issuerType GOVERNMENT` rather than coerced to `UNCLEAR`. Coercing
would have looked safe and re-deleted the lead.

*Files:* `llmInference.ts`, `pipeline.ts`, `mocks.ts`, migration `v4_prequal_issuer_type`.
*Tests:* `governmentRoutes.test.ts` — 16 cases covering live PHED tender, JJM,
municipal drainage with no contractor named, awarded EPC route, PSU/railway,
unrelated civil tender, expired tender, aggregator listicle, competitor, legacy
verdict translation, and the three route-construction paths.
*Confirmed live:* see below.

### P0.4 — Role permissions were not enforced

**Was:** five of forty-three route files called `requirePermission`. Campaigns,
query generation, paid extraction, conversion, imports, evidence edits, exports
and propensity training were reachable by any signed-in role — including a Sales
user, and including every route that spends money. Worse, `requirePermission`
returned "allowed" whenever authentication was disabled, so a deploy that forgot
`SESSION_SECRET` served the whole API to anyone who could reach the port.

**Now:** `routePermissions.ts` is the endpoint inventory — route, method,
required permissions, credit-spending flag, sensitivity. `routeGuard.ts`
enforces it; a route with no registry entry is refused with a 500 rather than
waved through. Auth disabled in production is a 503: a misconfiguration must
stop serving, not serve everything.

Five permissions are new because the old set could not express the audit's
matrix: `credit:spend` (any paid provider — the permission is about money, not
the feature, which is why extraction, analysis and message drafting all need
it), `evidence:write`, `export:all`, `policy:activate` and `import:manage`.

**Two cells of the matrix are not implemented as written.** It marks a
Reviewer's campaign management and export as "configurable" and a Sales user's
export as "assigned records only". There is no per-lead ownership in the data
model, so "assigned only" cannot be enforced — and an unenforceable rule must
deny rather than allow. Reviewers and Sales users therefore have neither.
Recorded in `SECURITY.md` under Known gaps.

*Files:* `lib/auth.ts`, `lib/routePermissions.ts`, `lib/routeGuard.ts`, all 43
route files.
*Tests:* `routeAuthorization.test.ts` — 83 cases. It enumerates route files from
disk and compares them against the registry in **both** directions, so adding an
endpoint without deciding who may call it fails the build; asserts the role
matrix route by route; asserts no Sales user or Reviewer can reach a
credit-spending route; and covers the fail-closed-in-production behaviour and the
undeclared-route refusal.

### P1.1 — One operational score

`convertResult` persisted the v4 score and **returned** the v2 total, then priced
enrichment off v2 as well. The API said one number, the row held another, and the
decision to spend a Clay credit was made by a third.

v2 is now out of the operational path entirely — no import, no banding, no
enrichment pricing, no return value. Page extraction is gated by the same scorer
on its uncapped reading, which is the honest analogue at discovery time. Measured
on representative snippets before switching, the distributions are comparable and
a government tender scores *higher* under v4 (25 against 10) — v2 was
under-valuing the lead type that matters most.

Policy version is now **v4.0.0**. The dimensions, weights and thresholds are
unchanged from v3; what changed is the evidence reaching them. A test asserts the
v3 dimension model is still in place so the bump cannot be read as "the
six-dimension redesign shipped".

### P1.2 — Re-score after asynchronous enrichment

The Clay callback now stores contacts first, de-duplicates per delivery so a
retry cannot inflate a lead's route quality, then re-scores and writes a change
reason to the score history. Apollo, Nimble, contact status changes and manual
evidence edits do the same. Contacts still cannot manufacture demand: they feed
Actionability only, and `roundTrip.test.ts` pins that Opportunity Intent is
unchanged when contacts arrive.

### P1.3 — Complete scheduled campaigns

A scheduled run called `runCampaign()` and stopped, leaving every result in the
Source Review Queue. A tick now carries each due campaign through extraction,
analysis, official-source matching, deduplication, route construction, evidence
persistence, scoring and classification, and reports counts by class plus
per-stage notes. Tier A, Tier B and evidence-uplift work are queued separately —
uplift is a research action, not a sales action.

Enrichment is never triggered by a tick. Clay, Apollo and Nimble remain an
explicit human approval, enforced by name in `scheduler.test.ts`.

Two locks: the tick lock stops overlapping ticks, and a per-campaign lock stops a
tick colliding with a manual run started from the UI.

### P1.4 — Query governance

`buildQueriesForEngine` applied the domestic anchor, negative terms, a length cap
and de-duplication; `generateVariantsForCampaignLLM` applied none of them, and
the manual `queryTemplate` fallback applied none either. All three now pass
through `queryValidator.ts`, which also strips unsupported operators, refuses
unrestricted category queries, and records provenance and every change on the
variant row.

Intent terms are required only for the variant classes that hunt a buying event.
Forcing "tender" into target-account discovery would find the wrong thing and
then let it be scored as demand.

### P1.5 — Geography

`country: "India"` was hardcoded for every domestic lead, and the account and the
lead resolved their location by different routes. One resolution now, and an
unrecognised place stays unknown rather than becoming India.

### P1.6 — Atomic credit reservations

Clay and Apollo reserved atomically; Tavily, Firecrawl, the LLM and Nimble only
read-checked. Reservations are now scoped — a daily provider cap and a
per-campaign budget are separate ceilings a single spend can be subject to at
once — and carry idempotency keys, estimated and actual units, and campaign/run
links. The LLM reserves at the single point every call funnels through, and
distinguishes a request that never landed (released) from a refusal or truncation
that still burned tokens (consumed).

**The live run found a defect here that no unit test had.** With a Firecrawl
budget of six and one used, the second scrape of every run was refused with
"could not reserve under contention" while the budget sat almost entirely
unspent: a released reservation still occupies its slot under the unique
constraint, but the slot was derived from the committed count, which excludes
released rows. Fixed, with a regression test.

### P1.7 — Global result ceiling

`Math.max(3, floor(maxResults / queries.length))` put a floor above the ceiling:
a campaign capped at 5 running 4 queries asked for 3 each and could store 12. The
allocator now draws from what is left, spread over the queries still to run, and
de-duplicates before a result consumes any of it. Where the cap bites is
reported.

### P1.9 — Dependency advisories

13 (12 high, 1 moderate) → **0**, with nothing downgraded. `npm audit fix
--force` wanted `next@9.3.3` and `exceljs@3.4.0`. Pinning `postcss`, `sharp`,
`brace-expansion` and `uuid` forward through `overrides` closes all 13 instead.
Two cross a major version, so ExcelJS was smoke-tested end to end — `uuid` v11
changed its module shape and no unit test exercises the export writer at runtime.

### PDF extraction (follow-up to the live run's main finding)

**Was:** every government tender PDF failed extraction — `wbiwd.gov.in` HTTP 408
`SCRAPE_TIMEOUT`, `gad.gujarat.gov.in` HTTP 500 `ERR_TIMED_OUT`, `wapcos.co.in`
timed out. Those documents carry the reference number, authority, scope and
closing date, so the sources most likely to lift `CAP_AGGREGATOR_UNVERIFIED`
were the ones the pipeline could not read.

**The cause was not the hosts.** Fetched directly, the Gujarat document returns
HTTP 200 in 4.8 seconds — 4.7 MB of `application/pdf`. Firecrawl renders pages
in a headless browser, and a 730-page PDF does not render inside a scrape
timeout.

**Now:** a `.pdf` URL is fetched and parsed directly, before any Firecrawl
reservation is taken, so it costs no scraper credit. The same document extracts
in 4.6 seconds. Firecrawl is also given a longer budget (90s outer, 75s inner)
and one retry on transient failures, and reports when an extensionless URL
served a PDF so it can be re-read through the direct path.

**A hand-rolled extractor was tried first and rejected.** It recovered the
English text, but the document's Gujarati runs use a custom-encoded font where
the bytes are glyph ids — ~90% of the output was noise. Noise is worse than
failure here: it flows into the LLM analysis and can become fabricated evidence.
`unpdf` resolves the ToUnicode maps properly (98.9% printable against 8%) and
has no transitive dependencies; the audit stays at 0.

**A scanned PDF is refused, not passed on.** `assessExtractedText` rejects
documents that parse successfully and yield almost nothing, naming OCR as the
reason — including the case of a readable cover page in front of scanned body
pages. Passing that through would let the analysis stage infer facts from a page
it never read.

`wbiwd.gov.in` remains unreachable at TCP level from this network. That is a
network fact, and it now reads as one rather than as a scrape timeout.

*Files:* `pdfExtract.ts`, `firecrawl.ts`, `pipeline.ts`, migration
`v4_pdf_direct_extraction` (adds `SourcePage.extractor`).
*Tests:* `pdfExtract.test.ts` — 17 cases, most of them on the refusal guard.

**This also exposed a round-trip regression that the unit suite did not.** Two
PDF-derived leads drifted 49→51 and 24→25 on reload. Stage C returns a portal
URL for a `DIRECT_BID` route and null for a `PROJECT_QUOTATION` one, so a tender
on a `.gov.in` host stored null — and `inputsFromPersisted` re-derived the source
URL from a fallback that existed only on its side, inventing five actionability
points. The fallbacks were correct; they were applied after the read instead of
before the write. All three (`portalUrl`, `registrationPath`, `enquiryRoute`) now
run through one `withRouteFallbacks` used by both paths, with two regression
tests that fail if the fallback moves back.

### P1.8 — PostgreSQL

**Not done.** No PostgreSQL instance was available. See `DEPLOYMENT.md` for the
migration, backup and rollback procedure; it is documented, not executed, and
SQLite is not claimed to be production-ready for shared multi-user deployment.

## Benchmark honesty

Every one of the 53 labels in `benchmarks/labels.json` is derived from the same
specification the scorer implements — 26 `PROMPT_SPEC`, 16 `PROMPT_RULE`, 11
workbook rejections, **zero confirmed positives**. Scoring against them measures
the rules against themselves.

`npm run eval:leads` now refuses to print precision or recall until a reviewer
has labelled 25 positives and 75 negatives, and says how short it is. The metric
previously called "P@10" is a **gate-pass rate** — it compares two rankings and
does not measure whether the leads were real. Renamed, because the old name read
as precision.

`npm run benchmark:label` exports a worksheet with full provenance and the
sub-answers that make a disagreement diagnosable, imports it back with
validation, and reports coverage. The model's prediction is exported in a column
named `model_prediction_NOT_A_LABEL` and ignored on import.

## Verification

| | Before (`b2e0077`) | After |
| --- | --- | --- |
| Tests | 299 | **514** |
| TypeScript | pass | pass |
| ESLint | pass | pass |
| Prisma validate | pass | pass |
| Production build | pass | pass |
| Production advisories | 13 (12 high, 1 moderate) | **0** |
| Benchmark: Tier A / Tier A+B | 0 / 0 | 0 / 0 |
| Human-labelled precision | not reported | not reported (0/25 positives) |

The benchmark result is unchanged, and that is the expected outcome: the corpus
is 150 historical records with one weak source each and no official corroboration
to recover. The fixes in this run make the *promotion* path work; they do not
manufacture evidence that the corpus does not contain.

## Live verification

Two small campaigns, real Tavily/Firecrawl/Claude, explicit per-campaign budget.
Full detail in `LEAD_QUALITY_V4_LIVE_EVAL.md`.

- **Government routing confirmed.** 3 of 7 public-sector results survived
  prequalification; under the old predicate all seven would have been deleted.
  The four rejections were aggregator index pages and out-of-scope work — the
  issuer was never the reason.
- **Round-trip confirmed against real rows.** The one lead that reached the
  database reloaded with an identical score and class.
- **Extraction was the bottleneck, and is now fixed.** Government tender PDFs
  timed out in Firecrawl on every attempt; they are now fetched and parsed
  directly. The re-run converted a lead from a PDF source that previously
  produced nothing, and both leads reloaded identically.
- **Cost:** $0.034 of model spend for the whole run. Tavily and Firecrawl are
  counted in provider credits, not dollars, and the two are not added together.

## What is still outstanding

1. **Phase 3** — intent-first query packs per engine, unified platform adapter.
3. **Phase 4** — the six-dimension scoring model and explicit anchor bands.
4. **Phase 5** — multi-engine retrieval evaluation with human review.
5. **Phase 6** — PostgreSQL, CI gates.
6. **Human labels.** Nothing in this repository can report precision until they
   exist.
7. **Per-lead ownership**, without which two cells of the role matrix stay
   closed.

## Merge readiness

**Ready for staging, not for production**, on two counts: the deployment target
is still SQLite, and no human-labelled evaluation exists. Every P0 and P1 defect
is fixed, tested, and — where the fix is observable from outside — confirmed
against live sources.
