# Lead Discovery, Qualification and Scoring Rebuild — Phases 1–6

Branch `feat/lead-quality-rebuild` · scoring policy `v3.0.0` · evaluated as of `2026-07-26`

---

## 1. Executive summary — what was wrong

The nine engines scored *account attractiveness* and *live purchase intent* on a
single blended axis. `scoreLeadV2` produced one 0–100 total from Need /
Timing / Commercial / Actionability, and Need Likelihood awarded up to 10 points
for **business model alone** — so a distributor page with no buying signal banked
points before any evidence existed. `enforceHotGates` could demote a *band*, but
nothing capped the *number*, and there was no lead class, no reason code and no
way to say "good company, not a live opportunity".

Four defects amplified it:

| Defect | Effect |
| --- | --- |
| `sourceTierForUrl` defaulted unknown domains to **Tier 2** | Any unrecognised dealer or competitor site carried full-weight evidence |
| Source patterns matched the **whole URL** | `"e-tender"` is a substring of the path `"state-tenders"`, so `tenderdetail.com` and `tendersontime.com` were graded **Tier-1 official portals** |
| `DISTRIBUTOR_PRODUCT_LISTING` was an explicit-need signal | A product catalogue counted as proof of demand |
| `verifyLead` hard-rejected government tenders without private-route keywords | Live official tenders — the most valuable lead type — were deleted before scoring |

Two more were silent: staleness was a hardcoded list of `"completed in 2019"…
"completed in 2022"`, so from 2023 onward freshness filtering matched nothing;
and the directory-import route validated `body.rows` then never passed it on, so
a rows-only import reported success and created an empty batch.

## 2. Architecture

```
Stage A  discovery           pipeline.runCampaign — query variants → Tavily → prequal → LLM prefilter
Stage B  evidence verify     verificationFunnel.verifyCandidate — official-source recovery, budget-gated
Stage C  route construction  verificationFunnel.constructSalesRoute — who to approach and how
         scoring             leadScoring.scoreLead — 4 dimensions → gates → penalties → caps → class
```

Scoring is pure: no clock (`asOfDate` is an input), no I/O, no randomness. Same
evidence in, same score out — asserted by a calibration test.

**Five dimensions replace one total:**

| Dimension | Asks |
| --- | --- |
| Account Fit /100 | Is this organisation structurally attractive? |
| Opportunity Intent /100 | Is there a credible, **current** buying trigger? |
| Actionability /100 | Can sales act now, through a known route? |
| Evidence Confidence 0–1 | How strongly do sources support the claims? |
| Overall Priority /100 | Deterministic result, after gates and caps |

`Overall = 0.30·Fit + 0.40·Intent + 0.25·Action + 0.05·Strategic − penalties`,
then capped. Evidence Confidence acts as a **gate and cap**, not an additive nudge.

**Six lead classes** replace band-as-truth: `TIER_A_LIVE_OPPORTUNITY`,
`TIER_B_QUALIFIED_OPPORTUNITY`, `STRATEGIC_ACCOUNT_TO_QUALIFY`,
`WATCHLIST_SIGNAL`, `RESEARCH_ONLY`, `REJECTED`. `priorityBand` survives as a
derived display value so the ~30 existing pages keep rendering.

**Caps are ceilings, not deductions.** A capped lead keeps its dimension scores,
so a reviewer sees the opportunity *was* attractive and exactly why it was held
down. The Ashirvad dealer page that scored 100 keeps its high Account Fit and
lands at 54 / Strategic Account with `CAP_PRODUCT_LISTING_NO_DEMAND` attached.

## 3. Files changed

**New**
- `src/lib/scoringPolicy.ts` — single source of truth: weights, thresholds, 8 gate codes, 12 cap rules, 4 penalties, policy version, validator
- `src/lib/signalPacks.ts` — nine engine-specific packs
- `src/services/leadScoring.ts` — the v3 scorer
- `src/services/qualificationInputs.ts` — shared derivation for both scoring paths
- `src/services/verificationFunnel.ts` — Stage B and Stage C
- `src/components/QualificationPanel.tsx`, `src/app/review-queue/page.tsx`
- `scripts/lib/xlsx.ts`, `scripts/build-benchmark.ts`, `scripts/eval-lead-quality.ts`

**Modified** — `src/lib/constants.ts` (source taxonomy, signal-type sets),
`src/services/pipeline.ts` (v3 wiring, Stage B/C), `src/services/verification.ts`
(government routing, relative freshness, pack filtering),
`src/app/api/directories/import/route.ts`, `src/app/leads/[id]/page.tsx`,
`prisma/schema.prisma`.

Deleted 20 byte-identical `" 2.ts"` sync artifacts; the `*.test 2.ts` copies were
being collected by vitest as phantom duplicate suites.

## 4. Database migration

`20260726142310_v3_lead_qualification_model` — additive with defaults, so
existing rows keep their v2 values until re-scored.

- `DiscoveredLead` + `leadClass`, four dimension scores, `overallPriority`, `gateResults`, `capsApplied`, `penaltiesApplied`, `missingFields`, `tierAReason`, `upliftEvidence`, `scorePolicyVersion`
- `LeadScore` + the same dimensions, `uncappedPriority` and a full `scoreTrace`
- `EvidenceSignal` + `claimText`, separate `publishedDate`/`eventDate`/`accessedDate`, `dateCertainty`, `canonicalUrl`, `contentHash`, `syndicationGroup`, `sourceRole`, `contradicted`

`syndicationGroup` is what stops a wire story reprinted by six outlets counting
as six independent sources.

## 5. Source taxonomy

Tier 1 official/primary · Tier 2 strong secondary · Tier 3 discovery-only
(aggregators, directories, marketplaces, social) · Tier 4 weak/unverified
(document hosts, unknown domains).

Patterns now match the **hostname only**. An unknown domain is **Tier 4**; a
company's own site earns Tier 1 only once Stage B verifies the domain belongs to
the named entity.

## 6. Benchmark

150 cases from the two supplied workbooks, each keeping `workbook / sheet / row`
provenance. `cases.json` is committed with emails, phones, personal names and
drafted outreach reduced to booleans.

The loader reproduces the prompt's own audit: **114** domestic leads, **94** at
≥75, mean **83.96**, **34** passed deadlines, **14** expired at ≥75, **47**
contactable, **75** weak sources, **64** weak-source high scores; export
**25 / 24 / 2** across **73–94**. One figure does not reconcile — the prompt says
"40 score at least 90"; the column holds **43** at ≥90 and **39** above 90, with
4 sitting exactly on 90.

**Labels are only seeded where ground truth does not depend on the rules under
test:** the export workbook's hand-written rejection sheet (11, human), failure
patterns the prompt names outright (26), and the prompt's expired-tender rule
against a checkable date (16). **97 of 150 stay unlabelled** as a manual-review
queue rather than being auto-labelled by the scorer being measured.

## 7. Results

| | Old (as shipped) | New (v3.0.0) |
| --- | --- | --- |
| ≥ 75 | 118 of 150 | 0 |
| 85–100 | 58 | 0 |
| 40–59 | 3 | 28 |
| 0–39 | 0 | 122 |
| Tier A | n/a | **0** |

Class distribution: 51 Strategic Account · 42 Watchlist · 40 Rejected · 17 Research-only.

Caps fired: `CAP_SINGLE_WEAK_SOURCE` 136 · `CAP_UNKNOWN_SIGNAL_DATE` 99 ·
`CAP_NO_ACTION_ROUTE` 66 · `CAP_PRODUCT_LISTING_NO_DEMAND` 54 ·
`CAP_NO_PRODUCT_EVIDENCE` 44 · `CAP_EXPIRED_TENDER` 34 ·
`CAP_AGGREGATOR_UNVERIFIED` 31 · `CAP_GENERIC_PROJECT_NEWS` 11 ·
`CAP_RECONSTRUCTED_SOURCE` 2.

**Zero Tier A is the finding, not a broken scorer.** Six positive fixtures reach
Tier A in the test suite, so the model discriminates. The corpus yields none
because only **9.3%** of cases have an official source, **66%** carry no usable
date, every row rests on a single uncorroborated link, and **not one** dated
opportunity still had a future deadline on 2026-07-26.

### Against the prompt's acceptance targets

| Target | Status |
| --- | --- |
| 0 expired unverified tenders in Tier A | ✅ (34 capped at 25) |
| 0 product/catalogue pages in Tier A | ✅ (54 → Strategic Account) |
| 0 aggregator search/category pages in Tier A | ✅ (31 capped) |
| Score distribution not compressed at 80–100 | ✅ inverted |
| Every cap carries a reason code | ✅ test-enforced |
| ≥80% of top 10 meet every gate | ⚠️ **not met — 0%.** No case in this corpus passes all eight gates, so the top 10 cannot either |
| <10% unknown signal date | ⚠️ **not met — 66%**, a property of the corpus, not of the policy |

The two unmet targets describe the *input data*, not the new policy. They become
achievable once Stage B runs against live discovery, where official-source
recovery supplies the primary sources these historical rows never had.

## 8. Verification

```
typecheck   ✅   lint ✅   prisma validate ✅
tests       ✅   252 passing, 21 files
build       ✅   production build, no Edge Runtime warning
audit       ✅   AUDIT CLEAN (3 new entity-resolution checks)
npm audit   ✅   no critical; 4 assessed transitive advisories (SECURITY.md)
CI          ✅   .github/workflows/ci.yml, auth ENABLED
```

Fixtures: 12 mandatory negatives, 6 mandatory positives, 6 boundary, 6
calibration, 17 defect regressions, 15 route/pack tests, 15 entity-resolution,
8 outcome, 24 security.

## 9. Phases 4–6

### Phase 4 — entity resolution and imports

Deduplication was O(N)-per-insert with an arbitrary ceiling: `findDuplicates`
pulled `take: 2000` leads, `findAccountDuplicate` `take: 5000` accounts, and both
compared in JS. Past the ceiling duplicates silently stopped being detected, and
with no `orderBy` **which** rows got compared was unspecified. Both now derive
blocking keys (domain, email, phone, normalised-name prefix) and fetch only rows
sharing one. An audit check fails if any account lacks a name key, because a null
key is invisible to every future duplicate check.

Opportunity-level dedup is now separate from account-level. One municipality
legitimately floats several unrelated tenders; collapsing them by buyer loses
real opportunities.

The India-default bug ran deeper than the one hardcoded line. `normalizeRow`
parsed city/state/country separately, `DirectoryRecord` flattened them into one
string, and by promotion time the structure was gone — so `isExport = false`
stamped India on every promoted account and wrote the foreign city into `state`.
Two further hardcodes had the same shape: event leads (a Dubai trade fair
produced Indian attendees) and collector records. All three now resolve through
`src/lib/geography.ts`, which returns **null** rather than guessing India.

Merges are auditable and reversible: `MergeEvent` captures the survivor's
overwritten fields and the ids of every re-parented child row — recorded *before*
the merge, since afterwards they are indistinguishable from the survivor's own.

### Phase 5 — closed-loop outcomes

`LeadOutcome` records the full funnel as a **timeline of transitions**, not a
mutable status: time-to-first-action and stage conversion are only derivable from
movement. Terminal states are excluded from the progress funnel — counting a lost
deal as a further step would inflate every rate below it. A structured reason is
required for REJECTED and LOST, the only two outcomes that can improve the
system. Gross margin is weighted by order value when aggregated.

`/performance` reports conversion by engine and by class. The by-class table is
the calibration check: **if the class model works, order conversion should fall
monotonically from Tier A downward.** With no outcomes recorded it says so rather
than rendering zeroes that look like a measurement.

### Phase 6 — production hardening

See `SECURITY.md` and `DEPLOYMENT.md`. Four holes, all the same family — a
decision made without a guard:

- **No authentication at all.** Now session cookies + three roles, enforced in
  middleware so new routes are protected by default. Only Admin may approve
  enrichment or change settings, because both cost money.
- **Unauthenticated Clay callback.** Now HMAC-signed with a freshness window and
  single-use replay guard, failing closed when no secret is set.
- **Check-then-act credit limits.** A cap of 5 could spend 6+. Now reserved
  before the call under a unique constraint.
- **No scheduler lock.** Overlapping cron ticks double-ran campaigns.

One subtle bug worth recording: the first auth implementation imported
`node:crypto` into a module that middleware imports. Middleware runs in the Edge
Runtime, where that module does not exist. The build reported it only as a
*warning*, but every session check would have thrown in production — silently
disabling the authentication it was meant to enforce. Sessions now use Web
Crypto; scrypt moved to a Node-only module.

Next.js 15.5.20 → 15.5.22 closes eight advisories. Four transitive advisories
remain with no non-breaking fix; each is assessed in `SECURITY.md` rather than
suppressed silently.

## 10. Deployment and rollback

Deploy: `npx prisma migrate deploy` → `npm run build` → restart. The migration is
additive with defaults, so a rolled-back application reads the old columns
unchanged.

Rollback: revert the branch. `score` and `priorityBand` were kept populated
throughout precisely so a rollback needs no data repair. To re-score after a
policy change, bump `SCORING_POLICY_VERSION` and re-run analysis — the version is
stamped on every score row, so mixed-policy data is always identifiable.

## 11. Recommended 30-day labelling plan

1. **Week 1** — label the 97-case manual queue in the Review Queue, using the quick-reject reasons. That alone makes precision measurable.
2. **Week 2** — run live discovery on two engines (PVC-O and Siphonic) with Stage B enabled; compare official-evidence rate against the 9.3% baseline.
3. **Week 3** — calibrate thresholds in `scoringPolicy.ts` against the labelled set. `validatePolicy()` rejects an inverted or non-summing configuration.
4. **Week 4** — re-run `npm run eval:leads` and diff against `reports/lead-quality-after.json`. Any threshold change must show its effect here before shipping.

Never label with the scorer's own output — it makes the benchmark circular and
the precision figure meaningless.
