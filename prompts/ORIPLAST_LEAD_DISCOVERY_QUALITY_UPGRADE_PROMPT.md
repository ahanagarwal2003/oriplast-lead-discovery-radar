# Ori-Plast Lead Discovery Radar — Major Lead Quality Upgrade Prompt

## How to use this file

Use this file with **Claude Code + Fable in planning mode**.

Recommended instruction before attaching or referencing this file:

> Read this file fully and treat it as the authoritative improvement specification for the Ori-Plast Lead Discovery Radar.  
> Inspect the existing repository first.  
> Do not modify the Prisma schema or production code until you present the audit, migration plan, revised architecture, phased build plan, and test plan for approval.

Use **manual approval mode**, not auto mode, for the first architecture and migration stages.

---

# Role

You are Claude Code using Claude Fable in planning mode.

# Project

**Ori-Plast Lead Discovery Radar**

# Task

Substantially improve the existing lead generation, prospecting, qualification, scoring, enrichment, and approval system.

Do not rebuild the application from scratch unless the current architecture is fundamentally unsuitable.

First inspect the existing repository, including:

- Database schema
- Lead lifecycle
- Campaign system
- Claude API integration
- Tavily integration
- Firecrawl or crawler integration
- Clay integration
- Apollo integration
- Nimble integration
- Scoring logic
- Deduplication logic
- Credit-control logic
- Domestic campaign logic
- Export campaign logic
- Existing product-specific lead engines
- Dashboard pages
- API routes
- Prompt templates
- Mock connector mode
- Existing exports to the Lead Command Center

Preserve useful components. Replace weak lead-quality logic.

---

# Business context

Ori-Plast manufactures and sells:

- PVC/uPVC pipes
- CPVC pipes and fittings
- HDPE and MDPE pipes
- PE 63, PE 80 and PE 100 piping
- PVCO/O-PVC pressure pipes
- PE-RT piping
- SWR and drainage systems
- Borewell, casing and column pipes
- Sprinkler and irrigation products
- Suction hose
- Tanks and water-management products
- Solvent cement
- PTMT taps and fittings
- CP and Orange bath fittings
- Hydroponic NFT channels and related water systems
- Plant and sapling guards
- Siphonic roof-drainage systems
- Fabricated and project-specific plastic products

Target customers include:

- Dealers and distributors
- Contractors
- Builders and developers
- EPC contractors
- MEP consultants
- Plumbing contractors
- Roofing and PEB contractors
- Industrial and infrastructure buyers
- Export importers and distributors
- Water and irrigation contractors
- Borewell and pump dealers
- Sanitaryware and hardware wholesalers
- Hydroponic integrators
- Greenhouse contractors
- Plantations, nurseries and landscaping contractors

---

# Current problem

The dashboard is generating too many generic, weak, poorly timed, irrelevant or non-actionable domestic and international leads.

The current system may be making one or more of these mistakes:

- Treating search results as leads
- Treating industry relevance as current demand
- Using generic search queries
- Over-relying on snippets
- Relying on directories without supporting evidence
- Failing to detect project stage
- Failing to infer procurement timing
- Failing to distinguish accounts, prospects, leads and opportunities
- Inflating scores because contact information exists
- Using LLM confidence instead of evidence
- Failing to reject stale projects
- Failing to identify the real decision chain
- Failing to recognise recurring buyers
- Producing export companies with weak distributor/import evidence
- Spending crawler or enrichment credits on low-value records

The improved system must generate **fewer, better, evidence-backed and time-sensitive opportunities**.

---

# Core objective

Find companies and projects most likely to require Ori-Plast products:

- Now
- Within 0–30 days
- Within 31–90 days
- Within 3–6 months
- Within 6–12 months
- Repeatedly because of their business model, project portfolio or distribution network

Every qualified lead must explain:

1. Why this company or project is likely to need Ori-Plast products
2. Which Ori-Plast products are relevant
3. What evidence supports the need
4. What stage the project or account is currently in
5. When procurement is likely
6. What the estimated commercial opportunity is
7. Who influences or controls the purchase
8. What route Ori-Plast should use
9. What action the sales team should take next
10. How confident the system is
11. Whether paid enrichment is justified

---

# Required operating model

Replace the existing broad search workflow with:

```text
Campaign Definition
→ LLM Query Expansion
→ Tavily Discovery
→ LLM Cheap Prequalification
→ Duplicate Check
→ Selective Firecrawl Extraction
→ Entity Resolution
→ Evidence Triangulation
→ Project-Stage Inference
→ Procurement-Window Inference
→ Product-Opportunity Mapping
→ Decision-Chain Mapping
→ Verified Lead Scoring
→ Human Review
→ Human Approval
→ Clay and/or Apollo Enrichment
→ Contact Review
→ Export to Lead Command Center
```

Do not create qualified leads directly from Tavily or directory records.

---

# Part 1 — Audit the existing system

Before modifying code, inspect the repository and document:

1. Current architecture
2. Current Prisma schema
3. Current lead lifecycle
4. Current campaign types
5. Current domestic campaign prompts
6. Current export campaign prompts
7. Current Claude prompts
8. Tavily integration
9. Firecrawl/crawler integration
10. Current result-to-lead conversion
11. Current lead-scoring formula
12. Current evidence storage
13. Current project-stage logic
14. Current procurement-window logic
15. Current deduplication
16. Current approval workflow
17. Current Clay integration
18. Current Apollo integration
19. Current Nimble integration
20. Current credit controls
21. Existing product-specific lead engines
22. Existing dashboard pages
23. Existing export format
24. Existing tests and mock mode

Identify the root causes of weak lead quality.

Classify each existing component as:

- Preserve
- Modify
- Replace
- Deprecate
- Missing

Stop and present the audit before editing production code.

---

# Part 2 — Correct account and lead definitions

Clearly separate the following:

## Universe Record

A company, organisation, project or entity found through a directory, industry classification, publication, search, trade fair or database.

No requirement has been demonstrated.

## Target Account

A Universe Record that structurally matches an Ori-Plast customer profile.

## Prospect

A Target Account selected for active investigation because of product, geography, industry, scale or channel fit.

## Lead

A Prospect with at least one credible demand, buying, project, expansion, maintenance or recurring-need signal.

## Qualified Opportunity

A Lead with:

- Clear product fit
- Valid company or project identity
- Credible evidence
- Known or strongly inferred procurement window
- Plausible commercial value
- Decision or procurement route

## Immediate Hot Opportunity

A Qualified Opportunity with:

- Strong current or near-term demand
- Procurement within six months or recurring current demand
- At least two independent evidence signals
- At least one Tier 1 or Tier 2 source
- Clear Ori-Plast product opportunity
- No confirmed duplicate
- Recommended contact route
- Recommended next action

Suggested lifecycle:

```text
Universe Record
→ Target Account
→ Researching
→ Prospect
→ Demand Signal Detected
→ Lead
→ Qualified
→ Immediate Hot
→ Nurture
→ Watchlist
→ Rejected
→ Approved
→ Enriched
→ Exported to Lead Command Center
```

Do not show Universe Records or weak Prospects in the Hot Lead dashboard.

---

# Part 3 — Campaign intelligence architecture

Every campaign must store:

- Campaign name
- Campaign objective
- Domestic or export
- Lead engine
- Product category
- Product subcategory
- Target customer type
- Target project type
- Geography
- Industry code filters
- Required buying signals
- Relevant project stages
- Procurement-window preference
- Freshness period
- Source preferences
- Exclusion rules
- Maximum Tavily results
- Maximum Firecrawl pages
- Maximum Claude deep reviews
- Minimum prequalification score
- Minimum verified score
- Credit budget
- Human approval rules
- Owner
- Start date
- End date
- Recurrence
- Campaign success metrics

Each campaign must create multiple query variants.

Create or extend a `CampaignQueryVariant` entity with:

- `campaignId`
- `query`
- `queryType`
- `leadEngine`
- `productCategory`
- `geography`
- `projectStage`
- `buyingSignal`
- `freshnessWindow`
- `sourcePreference`
- `active`
- `resultsFound`
- `resultsPrequalified`
- `pagesExtracted`
- `leadsQualified`
- `leadsApproved`
- `quotationsGenerated`
- `ordersGenerated`
- `qualityScore`
- `costPerApprovedLead`

Query types should include:

1. Project announcement
2. Land acquisition
3. Approval
4. Environmental clearance
5. Consultant appointment
6. Architect appointment
7. PMC appointment
8. Contractor award
9. Construction progress
10. Roofing work
11. MEP tendering
12. MEP appointment
13. Plumbing/drainage package
14. Utility installation
15. Procurement notice
16. Vendor registration
17. Expansion
18. Hiring
19. Maintenance
20. Replacement
21. Previous project evidence
22. Product listing
23. Competitor brand listing
24. New branch
25. New warehouse
26. Funding
27. Capex
28. Commissioning
29. Trade-fair participation
30. Distributor appointment

The system must learn which query variants generate approved leads, quotations and orders.

---

# Part 4 — Claude-assisted discovery workflow

## Step A — Query generation

Claude should generate 8–20 targeted query variants per campaign.

Queries should combine:

- Geography
- Product
- Project/customer type
- Buying signal
- Project stage
- Freshness
- Contractor/consultant/procurement persona
- Source type

Example domestic queries:

```text
Odisha food processing factory expansion MEP contractor appointed 2026
West Bengal warehouse roofing package awarded plumbing drainage 2026
Assam hospital construction MEP tender CPVC SWR contractor 2026
Jharkhand industrial utility pipeline contractor appointment 2026
Telangana data centre water drainage contractor construction progress 2026
```

Example export queries:

```text
UAE plumbing material importer CPVC PVC HDPE distributor warehouse
Kenya irrigation supplier HDPE PVC borewell distributor active projects
Bangladesh CPVC fittings importer distributor procurement
Saudi building material distributor plumbing drainage brands branches
Sri Lanka sanitaryware plumbing distributor PVC CPVC fittings
```

## Step B — Tavily discovery

Store:

- Campaign
- Query variant
- Query
- Search rank
- Title
- URL
- Snippet
- Source domain
- Publication date
- Raw response
- Discovery timestamp

Do not create a Lead yet.

## Step C — Claude cheap prequalification

Use Claude only on Tavily results that are not obvious duplicates.

Claude must return structured JSON:

```json
{
  "relevant": true,
  "entityType": "PROJECT",
  "companyName": "",
  "projectName": "",
  "leadEngine": "",
  "likelyProducts": [],
  "signalTypes": [],
  "preScore": 0,
  "sourceTier": 3,
  "firecrawlRecommended": true,
  "reason": "",
  "rejectionReason": null,
  "missingInformation": []
}
```

Evaluate:

- Identifiable company/project
- Relevant geography
- Relevant product need
- Current buying/project signal
- Source quality
- Freshness
- Expected Firecrawl value
- Duplicate risk

Allow Claude to reject results.

## Step D — Selective Firecrawl extraction

Firecrawl should run only when:

- Pre-score is above threshold
- URL is useful
- No confirmed duplicate exists
- Page is likely to contain evidence
- Company/project identity is plausible
- Credit budget is available

Extract:

- Company
- Project
- Location
- Project type
- Investment
- Capacity
- Start date
- Expected completion date
- Current stage
- Owner/developer
- Architect
- PMC
- MEP consultant
- EPC contractor
- Main contractor
- Specialist contractor
- Plumbing contractor
- Roofing contractor
- Procurement contact
- Product requirement
- Contact page
- Email
- Phone
- Relevant evidence text
- Source date

Do not automatically qualify the result after extraction.

## Step E — Entity resolution

Claude must resolve whether multiple pages refer to:

- The same company
- The same project
- Different phases of one project
- A parent/subsidiary relationship
- A contractor and client relationship
- Duplicate directory listings

Store confidence and rationale.

## Step F — Evidence triangulation

A strong lead should normally require:

- Two independent signals
- Consistent company/project identity
- Consistent geography
- Clear product relevance
- At least one Tier 1 or Tier 2 source

---

# Part 5 — Evidence model

Create or extend `EvidenceSignal`.

Required fields:

- `leadId`
- `signalType`
- `title`
- `description`
- `sourceUrl`
- `sourceDomain`
- `sourceDate`
- `dateDiscovered`
- `sourceTier`
- `reliabilityScore`
- `whatItProves`
- `productRelevance`
- `projectStageRelevance`
- `procurementTimingRelevance`
- `companyRelevance`
- `confidence`
- `independentSignalGroup`
- `rawEvidenceText`
- `factOrInference`
- `approved`
- `rejectedReason`

Signal types:

- Project Announcement
- Approval
- Environmental Clearance
- Land Acquisition
- Consultant Appointment
- Contractor Award
- Construction Progress
- Roofing Progress
- MEP Award
- Plumbing Award
- Procurement Notice
- Vendor Registration
- Job Posting
- Company Expansion
- New Branch
- New Warehouse
- Funding
- Import Evidence
- Distributor Product Listing
- Competitor Brand Listing
- Past Project
- Maintenance Contract
- Plantation Activity
- Sapling Procurement
- Greenhouse Project
- Hydroponic Expansion
- Pump/Irrigation Activity
- Water Infrastructure Project
- Product Requirement
- Trade Fair Participation
- Other

Source tiers:

## Tier 1

- Official company/project website
- Official project owner
- Official tender or award
- RERA
- Environmental clearance
- Government industrial portal
- Stock-exchange filing
- Official procurement notice
- Official approval

## Tier 2

- EPC contractor
- MEP consultant
- Architect
- PMC
- Roofing contractor
- Plumbing contractor
- Verified company announcement
- Industry association
- Recruitment posting
- Trade body

## Tier 3

- Reputable business media
- Construction media
- Trade publication
- Sector publication
- Local business publication

## Tier 4

- Directory
- Aggregator
- Marketplace
- Unverified company profile

Tier 4 evidence alone must never create a Hot lead.

A lead cannot become Immediate Hot unless it has:

- At least two independent signals
- At least one Tier 1 or Tier 2 source, unless manually overridden
- Clear product fit
- Known or strongly inferred procurement window
- No confirmed duplicate
- Human approval

---

# Part 6 — Project-stage and procurement-window inference

Supported stages:

- Announced
- Land Acquired
- Approval Pending
- Environmental Clearance
- Design Stage
- Consultant Appointed
- Tendering
- Main Contractor Appointed
- Mobilisation
- Foundation
- Civil Construction
- Superstructure
- Roofing and Envelope
- MEP Tendering
- MEP Contractor Appointed
- Plumbing and Drainage Installation
- Utility Installation
- Finishing
- Testing and Commissioning
- Operational Expansion
- Maintenance and Replacement
- Unknown

Store:

- Current stage
- Stage confidence
- Stage evidence
- Stage evidence date
- Most likely next stage
- Procurement window
- Procurement-window rationale
- Procurement confidence

Procurement windows:

- 0–30 days
- 31–90 days
- 3–6 months
- 6–12 months
- 12+ months
- Recurring
- Unknown

Highest-priority stages:

- Main Contractor Appointed
- Mobilisation
- Civil Construction
- Superstructure
- Roofing and Envelope
- MEP Tendering
- MEP Contractor Appointed
- Plumbing and Drainage Installation
- Utility Installation
- Operational Expansion
- Maintenance and Replacement

Do not assume a newly announced project needs pipes immediately.

---

# Part 7 — Product-opportunity mapping

Create or extend `ProductOpportunity`.

Fields:

- Lead
- Primary product
- Secondary products
- Product subcategory
- Application
- Why relevant
- Estimated quantity band
- Estimated value band
- Technical requirement
- Competing material
- Competitor brand
- Specification-conversion opportunity
- Procurement timing
- Product confidence
- Catalogue recommendation
- Price-list match
- Sample or pilot recommendation
- Technical presentation requirement
- Recommended sales owner

Supported products:

- PVC/uPVC
- CPVC
- HDPE
- MDPE
- SWR and drainage
- PVCO/O-PVC
- Tanks
- Siphonic roof drainage
- Suction hose
- Borewell/casing/column pipes
- Sprinkler and irrigation
- Hydroponics/NFT
- Plant and sapling guards
- Bath fittings/PTMT/Orange
- Solvent cement
- Fittings

Do not allow product-specific score adjustments to make a weak, unverified record Hot.

---

# Part 8 — Domestic lead engines

## Domestic live projects

Target:

- Factories
- Factory expansions
- Warehouses
- Logistics parks
- Data centres
- Hospitals
- Hotels and resorts
- Residential projects
- Commercial projects
- Malls
- Schools
- Universities
- Industrial parks
- Food plants
- Pharma plants
- Beverage plants
- Textile plants
- Steel, cement and power projects
- Private water projects
- Large roof projects
- Private infrastructure

For every project identify:

- Owner/developer
- Architect
- PMC
- MEP consultant
- EPC contractor
- Main contractor
- Specialist contractor
- Procurement contact
- Current stage
- Product opportunity
- Procurement window
- Estimated value
- Best first contact
- Best route to market

## Domestic recurring accounts

Target:

- MEP contractors
- Plumbing contractors
- EPC companies
- Water contractors
- Irrigation contractors
- Borewell contractors
- Roofing contractors
- PEB companies
- Industrial utility contractors
- Developers with multiple projects
- Hotel chains
- Hospital groups
- Facility-management companies
- Pipe dealers
- Tank dealers
- Sanitaryware dealers
- Pump dealers
- Building-material distributors
- Hydroponic integrators
- Plantation contractors
- Landscaping companies

Recurring evidence:

- Relevant project portfolio
- Past tenders or BOQs
- Multiple branches
- Products carried
- Competitor brands carried
- Repeat project awards
- Historical imports
- New hiring
- New branch
- New warehouse
- Maintenance contracts
- Current capex
- Expansion activity

---

# Part 9 — Export lead engines

Separate export accounts into:

1. Relevant-product distributor
2. Competitor-brand distributor
3. Building-material importer
4. EPC/project supplier
5. Water/irrigation supplier
6. Sanitaryware/plumbing distributor
7. Tank distributor
8. Hydroponic/greenhouse integrator
9. Borewell/pump supplier

For every export account establish:

- Company
- Country
- City
- Buyer type
- Products sold
- Brands carried
- Import/distributor evidence
- Branch network
- Warehouse network
- Project portfolio
- Industries served
- Ori-Plast product opportunity
- Market gap
- Decision-maker
- Procurement/import route
- Buying potential
- Suggested pitch
- Catalogue recommendation

A strong export lead should have at least two of:

- Relevant products on website
- Relevant brands carried
- Distributor/importer evidence
- Warehouses or branches
- Relevant project portfolio
- Direct import evidence
- Recent business activity
- Clear product gap
- Procurement contact

Do not create export leads from generic unrelated importers.

---

# Part 10 — Product-specific lead engines

## Hydroponics

Target:

- Commercial hydroponic farms
- Greenhouse developers
- Polyhouse developers
- Hydroponic integrators
- Protected-cultivation contractors
- Nurseries
- Agri-tech companies
- Urban-farming startups
- Rooftop-farming projects
- FPOs
- Agricultural universities
- KVKs
- Horticulture institutes
- Hotels and retailers with controlled farms
- Protected-cultivation scheme beneficiaries
- Greenhouse equipment distributors
- Irrigation distributors

Signals:

- New farm
- Expansion
- Funding
- New greenhouse/polyhouse
- Agronomist hiring
- Farm-manager hiring
- Greenhouse procurement
- Scheme approval
- Nursery expansion
- Turnkey contract
- NFT/DWC installation
- Integrator outsourcing channels

Products:

- NFT channels
- PVC/uPVC pipes and fittings
- Tanks
- Irrigation lines
- Drainage/return lines
- Valves
- Connectors
- Fabricated manifolds

## Plant and sapling guards

Target:

- Tea estates
- Small tea growers
- Tea companies
- Rubber, coffee and spice plantations
- Nurseries
- Orchard developers
- Agroforestry companies
- Plantation contractors
- Landscaping contractors
- Industrial greenbelts
- Highway landscaping
- Solar-park landscaping
- CSR plantation programmes
- Municipal landscaping
- Brush-cutter contractors

Signals:

- New plantation
- Replanting
- Rejuvenation
- Sapling procurement
- Nursery order
- Brush-cutter use
- Weed-management contract
- Mortality or damage problem
- Landscaping contract
- Greenbelt programme
- Bulk plantation target

Store:

- Plantation area
- Sapling count
- Planting date
- Brush-cutter relevance
- Current protection method
- Trial quantity
- Full rollout quantity
- Buyer
- Decision-maker
- Estimated value

## Siphonic roof drainage

Target projects:

- Warehouses
- Logistics parks
- Factories
- Industrial sheds
- Airports
- Railway stations
- Metro depots
- Stadiums
- Exhibition centres
- Convention centres
- Malls
- Data centres
- Large hospitals
- Campuses
- Aircraft hangars
- Large flat-roof buildings

Signals:

- Large roof area
- PEB project
- Roofing package awarded
- Roof installation
- MEP consultant
- Drainage design
- Siphonic tender
- High rainfall
- Downpipe constraints
- Retrofit or drainage failure

Store:

- Roof area
- Roof type
- Roofing contractor
- PEB vendor
- MEP consultant
- Architect
- Main contractor
- Rainfall relevance
- Procurement window
- Design-service requirement
- Technical presentation requirement

## Suction hose

Target:

- Agriculture dealers
- Irrigation dealers
- Pump dealers
- Borewell dealers
- Pump manufacturers
- Dewatering contractors
- Construction contractors
- Mining and quarry operators
- Fisheries and aquaculture
- Municipal contractors
- Industrial maintenance
- Tank-cleaning contractors
- Sewage/drainage contractors
- Flood-control contractors
- Rental companies
- Hardware wholesalers
- Export agricultural suppliers

Signals:

- Pump sales
- Borewell activity
- Irrigation activity
- Dewatering contract
- Mining operation
- Aquaculture expansion
- Flood/drainage contract
- Water transfer
- Pump fleet
- Existing hose brands
- Seasonal demand

## Tanks

Target:

- Builders
- Residential projects
- Hotels
- Hospitals
- Schools
- Universities
- Hostels
- Industrial plants
- Factories
- Warehouses
- Institutions
- Housing societies
- Water-treatment companies
- Plumbing contractors
- Tank dealers
- Sanitaryware dealers
- Building-material distributors
- Irrigation customers
- Commercial establishments

Signals:

- New building
- Commissioning
- Plumbing package
- Storage requirement
- Fire-water storage
- Industrial-water requirement
- Replacement
- Expansion
- Housing handover
- Dealer expansion

## PVCO/O-PVC

Target:

- Bulk water supply
- Municipal water transmission
- Rural water supply
- Industrial water transmission
- Irrigation
- Pumping mains
- Rising mains
- Raw-water transmission
- Treated-water transmission
- Industrial utility pipelines
- Smart-city water systems
- Townships
- Industrial parks
- Mining water systems

Target accounts:

- Water EPCs
- PHE contractors
- Irrigation contractors
- Infrastructure contractors
- Engineering consultants
- Water consultants
- Industrial utility contractors
- Project distributors
- Export water-project suppliers

Signals:

- Water-supply DPR
- Pumping-main requirement
- Pressure pipeline
- Large-diameter pipeline
- WTP project
- Pipeline replacement
- Water EPC award
- Irrigation modernisation
- Consultant specification
- BOQ mentioning PVC-O, O-PVC, PVC pressure pipe, DI alternative or HDPE alternative
- Pumping-energy concern
- Corrosion concern
- High-pressure transmission

Store:

- Pipeline length
- Diameter
- Pressure class
- Application
- Competing material
- Specification-conversion opportunity
- Consultant
- EPC
- Approval requirement
- Procurement window
- Estimated value

---

# Part 11 — Industry classification and account universe

Add support for:

- NIC 2025
- NIC 2008
- ISIC
- NAICS
- SIC

Create:

- `IndustryCode`
- `IndustryCodeCrosswalk`
- `ProductIndustryFit`
- `AccountIndustryClassification`

Industry-code records should create Universe Records, not qualified Leads.

Support campaigns such as:

- High-fit NIC companies in Odisha
- Plumbing and MEP contractors in West Bengal
- Pump and irrigation distributors in Assam
- Warehousing developers in East India
- Tea and plantation companies in Assam and North Bengal
- Greenhouse and hydroponic companies in India
- Building-material distributors in UAE

Store product fit, requirement frequency, order potential, seasonality and exclusions by industry.

---

# Part 12 — Lookalike and propensity modelling

Initial MVP:

Use an explainable weighted score.

Later:

Add logistic regression or another interpretable model after adequate labelled data exists.

Training data may include:

- Existing customers
- Won leads
- Lost leads
- No-response leads
- Quotation requests
- Orders
- Repeat orders
- Revenue
- Gross margin
- Product mix
- Customer type
- Industry code
- Geography
- Company size
- Branch count
- Project portfolio
- Brands carried
- Demand signals
- Procurement window
- Conversion time

Prediction targets:

- Qualification probability
- Quotation-request probability
- First-order probability within 180 days
- Repeat-order probability
- Expected opportunity value
- Expected account value

Rules:

- Do not use regression with insufficient data.
- Keep output explainable.
- Propensity cannot create Immediate Hot status without current evidence.
- Record model version, features, validation metrics and confidence.
- Compare predictions against outcomes.

---

# Part 13 — Publication, directories and database campaigns

Support publication monitoring for:

- Construction
- Infrastructure
- Industrial
- Real estate
- Logistics
- Data centres
- Hospitality
- Hospitals
- Agriculture
- Tea and plantations
- Irrigation
- Water management
- Hydroponics
- Greenhouse
- Roofing and PEB
- Export and trade
- Annual reports
- Company press releases
- Association bulletins
- Project awards
- Dealer/distributor appointments

Support imports or authorised integration for:

- LinkedIn Sales Navigator
- UpLead
- Apollo
- Clay
- Industry directories
- Trade associations
- Chambers of commerce
- Export/import directories
- Dealer directories
- Construction directories
- Architect/consultant directories
- EPC/MEP directories
- Hotel/hospital directories
- Nursery/plantation directories
- Irrigation directories
- Industrial-development directories
- Marketplace supplier directories

Do not implement unauthorised LinkedIn scraping.

Sales Navigator should support:

- Saved search definitions
- Manual imports
- Account/profile URL input
- Filters such as geography, industry, headcount, function, seniority and title

UpLead should be optional and used only if it is more cost-effective or has better coverage than Clay/Apollo.

---

# Part 14 — Cold canvassing and field prospecting

Create a cold-canvassing engine for:

- Industrial areas
- Dealer markets
- Construction clusters
- Warehousing clusters
- Hospital/hotel clusters
- Residential zones
- Irrigation/pump markets
- Tea-growing areas
- Nursery clusters
- Greenhouse clusters
- Borewell markets
- PEB/roofing clusters
- Industrial parks
- Project sites

Campaign output:

- Route
- Target account/site
- Why visit
- Product fit
- Priority
- Contact
- Person to ask for
- Opening questions
- Catalogue
- Sample
- Price list
- Expected visit time
- Outcome
- Follow-up date

Start with practical cluster grouping and ranked lists. Do not require advanced route optimisation in MVP.

---

# Part 15 — Trade-fair and event campaigns

Support:

- Exhibitor lists
- Sponsor lists
- Speaker lists
- Conference partners
- Hosted-buyer programmes
- Opt-in visitor leads
- Business-card scans
- Booth enquiries
- Meeting exports
- Webinar attendees
- Association-event participants

Do not ingest leaked or non-consented private visitor databases.

Create pre-event and post-event workflows.

Track:

- Relevant companies
- Meetings
- Follow-ups
- Opportunities
- Orders
- Source consent
- Event cost
- Cost per qualified lead
- Revenue generated

---

# Part 16 — Web collector architecture

Support:

1. Tavily discovery
2. Firecrawl selected-page extraction
3. Scrapy production spiders
4. ParseHub imported jobs/outputs
5. RSS/feed collection
6. CSV/API import
7. Manual URL submission

Use Scrapy for repeatable, permitted public sources.

Use ParseHub for no-code prototypes and dynamic public pages.

Use Firecrawl for selected qualified pages and evidence extraction.

Create `WebCollector` with:

- Collector name
- Type
- Domain
- Allowed paths
- Terms reviewed
- Robots status
- Login required
- Frequency
- Rate limit
- Last run
- Parser version
- Records collected
- Errors
- Duplicate yield
- Qualified-lead yield
- Active status

Do not circumvent authentication, CAPTCHAs or access controls.

---

# Part 17 — Competitor and referral-network prospecting

Create competitor campaigns to identify:

- Competitor distributors
- Competitor dealers
- Project suppliers
- Dealers with incomplete product ranges
- Hydroponic integrators outsourcing channels
- Tank dealers carrying competing brands
- Pump dealers lacking suction hose
- Roofing contractors lacking siphonic capability
- Water EPCs using DI/HDPE where PVCO may fit
- Plantations using unsuitable plant guards

Store:

- Competitor brands
- Product categories
- Missing categories
- Market
- Branches
- Customer type
- Ori-Plast gap opportunity
- Recommended switching/complementary pitch

Create relationship expansion:

- Worked With
- Supplied To
- Contractor For
- Consultant For
- Distributor Of
- Dealer Of
- Customer Of
- Partner Of
- Subsidiary
- Branch
- Member Of
- Exhibited With
- Same Cluster

Use successful accounts and live projects to identify adjacent prospects.

---

# Part 18 — Revised scoring

Use a verified 100-point opportunity score.

## A. Need Likelihood — 30 points

- Explicit requirement/application evidence: 15
- Relevant historical projects/products/purchases: 8
- Business model naturally consumes product: 7

## B. Procurement Timing — 25 points

- Active installation/procurement stage: 25
- Contractor/MEP/roofing/utility package active: 20
- Construction or expansion underway: 15
- Design/approval stage: 7
- Announcement only: 2

## C. Commercial Potential — 20 points

- Estimated project/order size: 10
- Repeat-order potential: 5
- Strategic product/geography fit: 5

## D. Actionability — 15 points

- Correct decision-maker identified: 6
- Contact route available: 4
- Decision chain mapped: 5

## E. Evidence Quality — 10 points

- Two independent signals: 4
- Tier 1 or Tier 2 source: 3
- Recent consistent evidence: 3

Classification:

- 85–100: Immediate Hot
- 75–84: Hot
- 60–74: Qualified/Nurture
- 45–59: Research More/Watchlist
- Below 45: Reject

Hard rules:

- No Immediate Hot lead with fewer than two independent signals.
- No Hot lead using Tier 4 evidence only.
- Unknown procurement timing must restrict the score.
- Contact availability alone cannot create a high score.
- LLM confidence cannot replace evidence.
- Relevant company without demand signal remains a Prospect.

Store each component score and rationale.

---

# Part 19 — Claude prompt architecture

Create specialised prompts:

- `QUERY_VARIANT_GENERATOR`
- `SEARCH_RESULT_PREFILTER`
- `SOURCE_EVIDENCE_EXTRACTOR`
- `COMPANY_PROJECT_RESOLVER`
- `PROJECT_STAGE_INFERENCE`
- `PROCUREMENT_WINDOW_INFERENCE`
- `PRODUCT_OPPORTUNITY_MAPPER`
- `SOURCE_TRIANGULATION_REVIEW`
- `LEAD_SCORE_REVIEW`
- `EXPORT_DISTRIBUTOR_REVIEW`
- `RECURRING_ACCOUNT_REVIEW`
- `DECISION_CHAIN_REVIEW`
- `FINAL_LEAD_QUALITY_AUDIT`

Every prompt must:

- Return structured JSON
- Include confidence
- Include evidence URLs
- Label fact vs inference
- Permit insufficient evidence
- Prohibit invention
- State missing information
- Provide rejection reasons

---

# Part 20 — Decision-chain mapping

Map:

```text
Owner/Developer
→ Architect
→ PMC
→ MEP Consultant
→ EPC Contractor
→ Main Contractor
→ Specialist Contractor
→ Distributor/Dealer
→ Procurement Contact
```

Specialists may include:

- Plumbing contractor
- Roofing contractor
- Siphonic contractor
- Water EPC
- Irrigation contractor
- Borewell contractor
- Hydroponic integrator
- Plantation contractor
- Landscaping contractor

Store:

- Organisation
- Role
- Evidence
- Contact
- Confidence
- Outreach priority

Recommend:

- Best first contact
- Best second contact
- Direct route
- Contractor route
- Consultant/specification route
- Dealer route
- Technical presentation
- Sample/pilot

---

# Part 21 — Human approval and enrichment

No Clay or Apollo enrichment before user approval.

Required flow:

```text
Qualified Lead
→ Evidence Review
→ Approve / Reject / Watchlist
→ Select Enrichment Tool
→ Clay and/or Apollo
→ Contact Review
→ Contact Approval
→ Export to Lead Command Center
```

After approval, show:

- Enrich with Clay
- Enrich with Apollo
- Clay then Apollo if insufficient
- Both
- Skip enrichment

Use Clay first for:

- Company verification
- Domain
- Company size
- Industry
- Location
- Company profile
- Contact discovery
- Work email/phone

Use Apollo for:

- Procurement
- Purchase
- Project
- MEP
- Import
- Director/Owner
- Plant Head
- Business Development

Apollo should normally run only when:

- Clay is insufficient
- Specific persona is required
- Opportunity is high value
- Domain is verified

Before enrichment display:

- Lead
- Score
- Why approved
- Product opportunity
- Procurement window
- Existing contacts
- Suggested tool
- Personas
- Estimated credit use
- Remaining budget

Store:

- Approval
- Tool
- Input
- Output
- Raw response
- Credits
- Contacts
- Confidence
- Date
- Failure reason

---

# Part 22 — Credit controls

Recommended defaults:

- Tavily results per campaign: 20–40
- Firecrawl pages: 5–10
- Claude deep reviews: prequalified records only
- Clay: approved leads only
- Apollo: approved high-value leads only
- Nimble: manual only
- UpLead: manual or selectively approved
- ParseHub/Scrapy: campaign budgets and request caps

Create separate limits for:

- Claude prequalification
- Claude deep research
- Tavily results
- Firecrawl pages
- Clay
- Apollo
- Nimble
- UpLead
- ParseHub
- Scrapy requests/runtime
- Field visits
- Events

Show:

- Usage
- Remaining budget
- Leads per credit
- Approved leads per credit
- Cost per approved lead
- Cost per quotation
- Cost per order

Industry-code and directory imports must create Universe Records with no automatic paid enrichment.

---

# Part 23 — Dashboard changes

Add or redesign:

1. Campaign Builder
2. Campaign Run Review
3. Account Universe
4. Industry Code Targeting
5. Qualified Lead Review
6. Approved Lead Enrichment
7. Procurement Window Dashboard
8. Project Stage Pipeline
9. Evidence Review
10. Decision Chain Mapping
11. Recurring Buyer Accounts
12. Export Distributor Gap Analysis
13. Hydroponics Leads
14. Plant Guard Leads
15. Siphonic Drainage Leads
16. Suction Hose Leads
17. Tank Leads
18. PVCO Opportunity Leads
19. Publication Monitor
20. Cold Canvassing Planner
21. Directory and Database Imports
22. Trade Fair Campaigns
23. Web Collector Management
24. Competitor Channel Mapping
25. Referral Network Explorer
26. Propensity and Lookalike Models
27. Campaign ROI
28. Source Quality Dashboard
29. Credit Usage Dashboard
30. Data and Consent Audit
31. Model Performance

Every qualified lead page must prominently display:

- Why Now
- Product Fit
- Current Stage
- Procurement Window
- Evidence Signals
- Independent Signal Count
- Source Reliability
- Need Likelihood
- Commercial Potential
- Decision Chain
- Estimated Opportunity
- Recommended Action
- Recommended Contact
- Enrichment Recommendation
- Credit Estimate
- Catalogue
- Price-list availability
- Pilot/sample
- Technical presentation

---

# Part 24 — Feedback and continuous improvement

Capture approval reasons:

- Strong current requirement
- Good timing
- Correct decision-maker
- High product fit
- High value
- Strategic account
- Recurring demand

Capture rejection reasons:

- No real requirement
- Project old
- Project too early
- Wrong product fit
- Company too small
- Government-only
- No private route
- Duplicate
- Weak sources
- Directory-only
- Wrong geography
- Unclear company
- Low value

Measure:

- Best query types
- Best sources
- Best publications
- Best project stages
- Best geographies
- Best products
- Best customer types
- False-positive rate
- Approval rate
- Quotation rate
- Order conversion

Do not automatically change scoring weights in MVP. Recommend changes for approval.

---

# Part 25 — Campaign ROI

Track by campaign, source, industry code, geography, product, salesperson, event, publication, directory, collector and model version:

- Universe records
- Prospects
- Leads
- Qualified opportunities
- Hot opportunities
- Contacts enriched
- Quotations requested
- Quotations sent
- Orders
- Revenue
- Gross margin
- Credits
- Research time
- Field cost
- Event cost
- Cost per qualified lead
- Cost per quotation
- Cost per order
- Revenue per campaign
- Conversion rate
- Duplicate rate
- False-positive rate

The dashboard must eventually learn which campaigns create orders.

---

# Part 26 — Compliance and governance

Store:

- Source ownership
- Public/private
- Consent status
- Terms reviewed
- Permitted use
- Retention category
- Contact source
- Suppression/opt-out status
- Last verification date

Do not:

- Scrape LinkedIn without permission
- Ingest leaked visitor databases
- Circumvent authentication, CAPTCHAs or access controls
- Store unnecessary personal data
- Continue outreach after opt-out
- Treat unverified third-party data as confirmed

---

# Part 27 — Acceptance criteria

## Domestic top-10 quality

The top 10 domestic opportunities should ideally contain:

- At least 8 identifiable projects/accounts
- At least 7 with clear Ori-Plast product fit
- At least 7 with two independent evidence signals
- At least 6 with known or strongly inferred procurement windows
- At least 5 with contractor, consultant or procurement route
- No confirmed duplicates
- No directory-only Hot leads

## Export top-10 quality

The top 10 export opportunities should ideally contain:

- At least 8 verified companies with working websites
- At least 7 selling/distributing relevant products
- At least 6 with importer, distributor, branch, warehouse or project evidence
- At least 5 with a clear Ori-Plast gap or pitch
- No generic unrelated importers
- No fabricated contacts

System requirements:

- No Clay/Apollo before approval
- Every lead has source URLs
- Every inference is labelled
- Missing information is shown
- Weak results can be rejected before lead creation
- Campaign/source performance is measurable
- Credits are not wasted on weak records

---

# Part 28 — Test campaigns

Test in mock mode, then controlled live mode.

## Domestic campaign 1

East India factory and warehouse projects likely to need HDPE, CPVC, PVC/SWR, tanks or drainage within six months.

## Domestic campaign 2

Hospitals, hotels and large residential projects in West Bengal, Odisha and Assam approaching MEP or plumbing stages.

## Export campaign 1

UAE plumbing and building-material distributors selling CPVC, PVC, SWR, HDPE or related products.

## Export campaign 2

Kenya and Tanzania water, irrigation, pump and borewell suppliers for HDPE, PVC, suction hose, sprinkler and tanks.

## Product campaign

Run at least one controlled campaign each for:

- PVCO
- Siphonic drainage
- Tanks
- Suction hose
- Hydroponics
- Plant guards

Compare results against the current system.

---

# First required output

Do not modify production code immediately.

First provide:

1. Current implementation audit
2. Root causes of poor lead quality
3. Account-versus-lead lifecycle proposal
4. Revised campaign architecture
5. Revised Claude prompt architecture
6. Revised Tavily and Firecrawl workflow
7. Revised evidence model
8. Revised source hierarchy
9. Revised project-stage logic
10. Revised procurement-window logic
11. Revised product-opportunity logic
12. Revised domestic engines
13. Revised export engines
14. Product-specific engine designs
15. Industry-classification design
16. Lookalike and propensity design
17. Directory/publication/event/canvassing architecture
18. Revised scoring model
19. Post-approval Clay/Apollo workflow
20. Schema migration proposal
21. Dashboard changes
22. Credit impact
23. Compliance controls
24. Features to preserve
25. Features to replace or deprecate
26. Phased implementation plan
27. Acceptance criteria
28. Test plan

Recommended phases:

## Phase 1

Audit, lifecycle definitions, evidence model, project stage, procurement window and revised scoring.

## Phase 2

Campaign query variants, Claude prequalification, Tavily and selective Firecrawl workflow.

## Phase 3

Domestic live projects and recurring-account engines.

## Phase 4

Export distributor, importer and project-supplier engines.

## Phase 5

PVCO and siphonic drainage.

## Phase 6

Tanks and suction hose.

## Phase 7

Hydroponics and plant guards.

## Phase 8

Industry-code universe, publications, directories, Sales Navigator imports, cold canvassing and trade fairs.

## Phase 9

Competitor mapping, referral-network expansion and lookalike scoring.

## Phase 10

Post-approval Clay/Apollo enrichment.

## Phase 11

Campaign ROI, source quality, governance, QA and live testing.

Stop after presenting the revised plan.

Wait for approval before modifying the Prisma schema or production code.
