-- CreateTable
CREATE TABLE "OfficialSourceMatch" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "evidenceSignalId" TEXT,
    "candidateUrl" TEXT NOT NULL,
    "candidateTitle" TEXT,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "method" TEXT NOT NULL,
    "confidence" REAL NOT NULL DEFAULT 0,
    "matchedFields" TEXT,
    "conflicts" TEXT,
    "reason" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "OfficialSourceMatch_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DiscoveredLead" (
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
    "opportunityKey" TEXT,
    "leadClass" TEXT NOT NULL DEFAULT 'RESEARCH_ONLY',
    "accountFitScore" INTEGER NOT NULL DEFAULT 0,
    "opportunityIntentScore" INTEGER NOT NULL DEFAULT 0,
    "actionabilityScore" INTEGER NOT NULL DEFAULT 0,
    "evidenceConfidence" REAL NOT NULL DEFAULT 0,
    "overallPriority" INTEGER NOT NULL DEFAULT 0,
    "gateResults" TEXT,
    "capsApplied" TEXT,
    "penaltiesApplied" TEXT,
    "missingFields" TEXT,
    "tierAReason" TEXT,
    "upliftEvidence" TEXT,
    "scorePolicyVersion" TEXT NOT NULL DEFAULT 'v2',
    "entityRole" TEXT,
    "entityCertainty" REAL,
    "isReconstructed" BOOLEAN,
    "verifiedOfficialDomain" BOOLEAN NOT NULL DEFAULT false,
    "hasOfficialConfirmation" BOOLEAN NOT NULL DEFAULT false,
    "salesRouteType" TEXT,
    "officialPortalUrl" TEXT,
    "epcRoute" TEXT,
    "registrationPath" TEXT,
    "enquiryRoute" TEXT,
    "actionOwner" TEXT,
    "actionChannel" TEXT,
    "actionDueDate" TEXT,
    "actionRequiredDocuments" TEXT,
    "actionIsEntitySpecific" BOOLEAN,
    "timingVerifiedExtension" BOOLEAN NOT NULL DEFAULT false,
    "nextAction" TEXT,
    "suggestedCatalogues" TEXT,
    "rawData" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "DiscoveredLead_rawResultId_fkey" FOREIGN KEY ("rawResultId") REFERENCES "RawSearchResult" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "DiscoveredLead_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_DiscoveredLead" ("accountFitScore", "actionabilityScore", "apolloStatus", "buyerType", "capsApplied", "city", "clayStatus", "companyId", "contactUrl", "country", "createdAt", "disposition", "duplicateConfidence", "email", "engineData", "engineType", "engineTypes", "enrichmentPriority", "enrichmentReason", "enrichmentStatus", "estimatedValue", "evidenceConfidence", "evidenceCount", "extractedSummary", "gateResults", "id", "independentSignalGroups", "leadClass", "leadType", "llmStatus", "missingFields", "nextAction", "nimbleStatus", "opportunityIntentScore", "opportunityKey", "opportunityRationale", "opportunitySizeBand", "opportunityValueText", "overallConfidence", "overallPriority", "penaltiesApplied", "phone", "priorityBand", "procurementWindow", "productFit", "projectName", "projectStage", "projectType", "rawData", "rawResultId", "relevantPerson", "routeToMarket", "score", "scorePolicyVersion", "sourceUrls", "stageConfidence", "state", "status", "suggestedCatalogues", "tier12SignalCount", "tierAReason", "updatedAt", "upliftEvidence", "verificationNotes", "whyNow", "windowConfidence", "windowEndEstimate", "windowRationale", "windowStartEstimate") SELECT "accountFitScore", "actionabilityScore", "apolloStatus", "buyerType", "capsApplied", "city", "clayStatus", "companyId", "contactUrl", "country", "createdAt", "disposition", "duplicateConfidence", "email", "engineData", "engineType", "engineTypes", "enrichmentPriority", "enrichmentReason", "enrichmentStatus", "estimatedValue", "evidenceConfidence", "evidenceCount", "extractedSummary", "gateResults", "id", "independentSignalGroups", "leadClass", "leadType", "llmStatus", "missingFields", "nextAction", "nimbleStatus", "opportunityIntentScore", "opportunityKey", "opportunityRationale", "opportunitySizeBand", "opportunityValueText", "overallConfidence", "overallPriority", "penaltiesApplied", "phone", "priorityBand", "procurementWindow", "productFit", "projectName", "projectStage", "projectType", "rawData", "rawResultId", "relevantPerson", "routeToMarket", "score", "scorePolicyVersion", "sourceUrls", "stageConfidence", "state", "status", "suggestedCatalogues", "tier12SignalCount", "tierAReason", "updatedAt", "upliftEvidence", "verificationNotes", "whyNow", "windowConfidence", "windowEndEstimate", "windowRationale", "windowStartEstimate" FROM "DiscoveredLead";
DROP TABLE "DiscoveredLead";
ALTER TABLE "new_DiscoveredLead" RENAME TO "DiscoveredLead";
CREATE UNIQUE INDEX "DiscoveredLead_rawResultId_key" ON "DiscoveredLead"("rawResultId");
CREATE INDEX "DiscoveredLead_opportunityKey_idx" ON "DiscoveredLead"("opportunityKey");
CREATE INDEX "DiscoveredLead_leadClass_idx" ON "DiscoveredLead"("leadClass");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "OfficialSourceMatch_leadId_idx" ON "OfficialSourceMatch"("leadId");

-- CreateIndex
CREATE INDEX "OfficialSourceMatch_accepted_idx" ON "OfficialSourceMatch"("accepted");
