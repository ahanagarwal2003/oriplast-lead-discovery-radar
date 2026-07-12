-- CreateTable
CREATE TABLE "DiscoveryCampaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "leadType" TEXT NOT NULL,
    "engineType" TEXT NOT NULL DEFAULT 'DOMESTIC_PROJECT',
    "geography" TEXT NOT NULL,
    "geographies" TEXT,
    "productCategory" TEXT NOT NULL,
    "customerType" TEXT NOT NULL,
    "queryTemplate" TEXT NOT NULL,
    "enabledVariantClasses" TEXT,
    "tool" TEXT NOT NULL DEFAULT 'TAVILY',
    "maxResults" INTEGER NOT NULL DEFAULT 20,
    "minScoreThreshold" INTEGER NOT NULL DEFAULT 50,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastRunAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "CampaignQueryVariant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "variantClass" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "geography" TEXT NOT NULL,
    "productCategory" TEXT,
    "engineType" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "lastRunAt" DATETIME,
    "timesRun" INTEGER NOT NULL DEFAULT 0,
    "resultCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignQueryVariant_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "DiscoveryCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DiscoveryRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "resultCount" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    CONSTRAINT "DiscoveryRun_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "DiscoveryCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RawSearchResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "variantId" TEXT,
    "query" TEXT NOT NULL,
    "tool" TEXT NOT NULL DEFAULT 'TAVILY',
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "snippet" TEXT,
    "rawJson" TEXT,
    "discoveredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processingStatus" TEXT NOT NULL DEFAULT 'NEW',
    "engineType" TEXT,
    "prequalified" BOOLEAN NOT NULL DEFAULT false,
    "prequalReasons" TEXT,
    "sourceTier" INTEGER NOT NULL DEFAULT 4,
    "preScore" INTEGER NOT NULL DEFAULT 0,
    "preScoreBreakdown" TEXT,
    "relevanceReason" TEXT,
    "productMatch" TEXT,
    "duplicateRisk" TEXT NOT NULL DEFAULT 'NONE',
    CONSTRAINT "RawSearchResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "DiscoveryRun" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "RawSearchResult_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "CampaignQueryVariant" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SourcePage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rawResultId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "extractedText" TEXT,
    "summary" TEXT,
    "extractedContacts" TEXT,
    "firecrawlRawJson" TEXT,
    "extractedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'EXTRACTED',
    "error" TEXT,
    CONSTRAINT "SourcePage_rawResultId_fkey" FOREIGN KEY ("rawResultId") REFERENCES "RawSearchResult" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "website" TEXT,
    "industry" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "linkedinUrl" TEXT,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "DiscoveredLead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rawResultId" TEXT,
    "companyId" TEXT,
    "leadType" TEXT NOT NULL,
    "engineType" TEXT NOT NULL DEFAULT 'DOMESTIC_PROJECT',
    "engineTypes" TEXT,
    "engineData" TEXT,
    "projectName" TEXT,
    "projectType" TEXT,
    "projectStage" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "stageConfidence" REAL NOT NULL DEFAULT 0,
    "buyerType" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "productFit" TEXT,
    "estimatedValue" TEXT,
    "sourceUrls" TEXT,
    "contactUrl" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "relevantPerson" TEXT,
    "extractedSummary" TEXT,
    "verificationNotes" TEXT,
    "whyNow" TEXT,
    "routeToMarket" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "overallConfidence" REAL NOT NULL DEFAULT 0.5,
    "procurementWindow" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "windowConfidence" REAL NOT NULL DEFAULT 0,
    "windowStartEstimate" TEXT,
    "windowEndEstimate" TEXT,
    "windowRationale" TEXT,
    "opportunitySizeBand" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "opportunityValueText" TEXT,
    "opportunityRationale" TEXT,
    "evidenceCount" INTEGER NOT NULL DEFAULT 0,
    "independentSignalGroups" INTEGER NOT NULL DEFAULT 0,
    "tier12SignalCount" INTEGER NOT NULL DEFAULT 0,
    "llmStatus" TEXT NOT NULL DEFAULT 'NOT_RUN',
    "disposition" TEXT NOT NULL DEFAULT 'LEAD_CANDIDATE',
    "status" TEXT NOT NULL DEFAULT 'NEW_DISCOVERY',
    "enrichmentStatus" TEXT NOT NULL DEFAULT 'NOT_STARTED',
    "clayStatus" TEXT NOT NULL DEFAULT 'NOT_RUN',
    "apolloStatus" TEXT NOT NULL DEFAULT 'NOT_RUN',
    "nimbleStatus" TEXT NOT NULL DEFAULT 'NOT_RUN',
    "enrichmentPriority" TEXT NOT NULL DEFAULT 'DO_NOT_ENRICH',
    "enrichmentReason" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "priorityBand" TEXT NOT NULL DEFAULT 'REJECT',
    "duplicateConfidence" TEXT NOT NULL DEFAULT 'NONE',
    "nextAction" TEXT,
    "suggestedCatalogues" TEXT,
    "rawData" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DiscoveredLead_rawResultId_fkey" FOREIGN KEY ("rawResultId") REFERENCES "RawSearchResult" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DiscoveredLead_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EvidenceSignal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "signalType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sourceUrl" TEXT,
    "sourceDomain" TEXT,
    "sourceDate" TEXT,
    "sourceTier" INTEGER NOT NULL DEFAULT 4,
    "reliabilityScore" INTEGER NOT NULL DEFAULT 50,
    "whatItProves" TEXT,
    "productRelevance" TEXT NOT NULL DEFAULT 'NONE',
    "stageRelevance" TEXT NOT NULL DEFAULT 'NONE',
    "timingRelevance" TEXT NOT NULL DEFAULT 'NONE',
    "companyRelevance" TEXT NOT NULL DEFAULT 'NONE',
    "confidence" REAL NOT NULL DEFAULT 0.5,
    "independentSignalGroup" TEXT,
    "extractedBy" TEXT NOT NULL DEFAULT 'RULES',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvidenceSignal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProjectStageHistory" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "previousStage" TEXT,
    "source" TEXT NOT NULL DEFAULT 'RULES',
    "confidence" REAL NOT NULL DEFAULT 0.5,
    "evidenceSignalId" TEXT,
    "note" TEXT,
    "changedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProjectStageHistory_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DecisionChainMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "orgName" TEXT,
    "personName" TEXT,
    "title" TEXT,
    "contactId" TEXT,
    "influence" TEXT NOT NULL DEFAULT 'MEDIUM',
    "identified" BOOLEAN NOT NULL DEFAULT false,
    "sourceEvidenceSignalId" TEXT,
    "extractedBy" TEXT NOT NULL DEFAULT 'RULES',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DecisionChainMember_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductOpportunity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "productCategory" TEXT NOT NULL,
    "subcategory" TEXT,
    "estQuantityText" TEXT,
    "estValueBand" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "estValueText" TEXT,
    "confidence" TEXT NOT NULL DEFAULT 'MEDIUM',
    "timing" TEXT,
    "technicalRequirements" TEXT,
    "catalogueName" TEXT,
    "competitorBrand" TEXT,
    "conversionOpportunity" BOOLEAN NOT NULL DEFAULT false,
    "conversionNotes" TEXT,
    "sourceEvidenceSignalId" TEXT,
    "extractedBy" TEXT NOT NULL DEFAULT 'RULES',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductOpportunity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TriggerEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT,
    "companyId" TEXT,
    "engineType" TEXT NOT NULL,
    "triggerType" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "sourceUrl" TEXT,
    "detectedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "eventDate" TEXT,
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "evidenceSignalId" TEXT,
    CONSTRAINT "TriggerEvent_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "TriggerEvent_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "HistoricalRequirement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "productCategory" TEXT,
    "description" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "sourceDate" TEXT,
    "quantityText" TEXT,
    "isRecurring" BOOLEAN NOT NULL DEFAULT false,
    "extractedBy" TEXT NOT NULL DEFAULT 'RULES',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "HistoricalRequirement_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AccountDemandProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "accountType" TEXT NOT NULL,
    "demandFrequency" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "productBreadth" TEXT,
    "repeatPotential" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "annualDemandEstimate" TEXT,
    "rationale" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AccountDemandProfile_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PilotOpportunity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "engineType" TEXT NOT NULL,
    "pilotType" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PilotOpportunity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LookalikeSeedAccount" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "geography" TEXT,
    "products" TEXT,
    "accountType" TEXT,
    "notes" TEXT,
    "uploadedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Contact" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT,
    "leadId" TEXT,
    "name" TEXT NOT NULL,
    "title" TEXT,
    "personaCategory" TEXT NOT NULL DEFAULT 'OTHER',
    "email" TEXT,
    "emailConfidence" TEXT,
    "phone" TEXT,
    "linkedinUrl" TEXT,
    "sourceTool" TEXT,
    "outreachType" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Contact_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Contact_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EnrichmentRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "tool" TEXT NOT NULL,
    "inputPayload" TEXT,
    "outputJson" TEXT,
    "contactCount" INTEGER NOT NULL DEFAULT 0,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "errorMessage" TEXT,
    "creditCost" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EnrichmentRun_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EnrichmentResult" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "resultType" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EnrichmentResult_runId_fkey" FOREIGN KEY ("runId") REFERENCES "EnrichmentRun" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "LeadScore" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "scoreType" TEXT NOT NULL,
    "total" INTEGER NOT NULL,
    "needLikelihood" INTEGER NOT NULL DEFAULT 0,
    "procurementTiming" INTEGER NOT NULL DEFAULT 0,
    "commercialAttractiveness" INTEGER NOT NULL DEFAULT 0,
    "actionability" INTEGER NOT NULL DEFAULT 0,
    "engineModifier" INTEGER NOT NULL DEFAULT 0,
    "engineModifierRationale" TEXT,
    "subcomponents" TEXT,
    "confidence" REAL NOT NULL DEFAULT 0.5,
    "rationale" TEXT,
    "scoredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadScore_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ApprovalDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "reason" TEXT,
    "decidedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ApprovalDecision_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ExportBatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "format" TEXT NOT NULL,
    "leadCount" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ExportBatchItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "batchId" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    CONSTRAINT "ExportBatchItem_batchId_fkey" FOREIGN KEY ("batchId") REFERENCES "ExportBatch" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ExportBatchItem_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ConnectorLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tool" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "requestSummary" TEXT,
    "success" BOOLEAN NOT NULL DEFAULT false,
    "error" TEXT,
    "httpStatus" INTEGER,
    "durationMs" INTEGER,
    "creditCost" REAL NOT NULL DEFAULT 1,
    "mock" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DuplicateCandidate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadAId" TEXT NOT NULL,
    "leadBId" TEXT NOT NULL,
    "matchedFields" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "resolution" TEXT NOT NULL DEFAULT 'PENDING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DuplicateCandidate_leadAId_fkey" FOREIGN KEY ("leadAId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DuplicateCandidate_leadBId_fkey" FOREIGN KEY ("leadBId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MessageDraft" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "messageType" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MessageDraft_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RecommendedAttachment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "catalogueName" TEXT NOT NULL,
    "reason" TEXT,
    CONSTRAINT "RecommendedAttachment_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AppSetting" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "DiscoveryCampaign_name_key" ON "DiscoveryCampaign"("name");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignQueryVariant_campaignId_variantClass_geography_key" ON "CampaignQueryVariant"("campaignId", "variantClass", "geography");

-- CreateIndex
CREATE UNIQUE INDEX "DiscoveredLead_rawResultId_key" ON "DiscoveredLead"("rawResultId");

-- CreateIndex
CREATE INDEX "EvidenceSignal_leadId_idx" ON "EvidenceSignal"("leadId");

-- CreateIndex
CREATE INDEX "ProjectStageHistory_leadId_idx" ON "ProjectStageHistory"("leadId");

-- CreateIndex
CREATE INDEX "DecisionChainMember_leadId_idx" ON "DecisionChainMember"("leadId");

-- CreateIndex
CREATE INDEX "ProductOpportunity_leadId_idx" ON "ProductOpportunity"("leadId");

-- CreateIndex
CREATE INDEX "TriggerEvent_leadId_idx" ON "TriggerEvent"("leadId");

-- CreateIndex
CREATE INDEX "HistoricalRequirement_leadId_idx" ON "HistoricalRequirement"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountDemandProfile_leadId_key" ON "AccountDemandProfile"("leadId");

-- CreateIndex
CREATE INDEX "PilotOpportunity_leadId_idx" ON "PilotOpportunity"("leadId");

-- CreateIndex
CREATE INDEX "LeadScore_leadId_idx" ON "LeadScore"("leadId");
