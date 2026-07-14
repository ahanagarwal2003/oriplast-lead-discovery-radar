-- CreateTable
CREATE TABLE "FieldCluster" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "geography" TEXT NOT NULL,
    "clusterType" TEXT NOT NULL,
    "accountCount" INTEGER NOT NULL DEFAULT 0,
    "productConcentration" TEXT,
    "competitorPresence" BOOLEAN NOT NULL DEFAULT false,
    "existingCoverage" INTEGER NOT NULL DEFAULT 0,
    "distanceScore" INTEGER NOT NULL DEFAULT 0,
    "opportunityScore" INTEGER NOT NULL DEFAULT 0,
    "coverageGap" INTEGER NOT NULL DEFAULT 0,
    "priorityScore" INTEGER NOT NULL DEFAULT 0,
    "priorityRank" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "FieldCampaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "geography" TEXT NOT NULL,
    "clusterId" TEXT,
    "clusterType" TEXT,
    "product" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIUM',
    "dailyVisitTarget" INTEGER NOT NULL DEFAULT 6,
    "documentsToCarry" TEXT,
    "samplesToCarry" TEXT,
    "priceListToCarry" BOOLEAN NOT NULL DEFAULT true,
    "owner" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PLANNED',
    "startDate" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FieldCampaign_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "FieldCluster" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "FieldVisit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "companyId" TEXT,
    "siteName" TEXT NOT NULL,
    "address" TEXT,
    "reason" TEXT,
    "likelyProduct" TEXT,
    "visitPriority" INTEGER NOT NULL DEFAULT 50,
    "contactAvailable" BOOLEAN NOT NULL DEFAULT false,
    "personToAsk" TEXT,
    "mapsLink" TEXT,
    "openingQuestions" TEXT,
    "cataloguesToCarry" TEXT,
    "expectedDurationMin" INTEGER,
    "outcome" TEXT NOT NULL DEFAULT 'PLANNED',
    "outcomeNotes" TEXT,
    "followUpDate" DATETIME,
    "visitedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FieldVisit_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "FieldCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "FieldVisit_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EventCampaign" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "sector" TEXT,
    "targetProducts" TEXT,
    "exhibitorListAvailable" BOOLEAN NOT NULL DEFAULT false,
    "visitorSource" TEXT,
    "consentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "phase" TEXT NOT NULL DEFAULT 'PRE',
    "companiesFound" INTEGER NOT NULL DEFAULT 0,
    "relevantCompanies" INTEGER NOT NULL DEFAULT 0,
    "contactsFound" INTEGER NOT NULL DEFAULT 0,
    "meetingsPlanned" INTEGER NOT NULL DEFAULT 0,
    "followUpsCompleted" INTEGER NOT NULL DEFAULT 0,
    "opportunitiesCreated" INTEGER NOT NULL DEFAULT 0,
    "ordersGenerated" INTEGER NOT NULL DEFAULT 0,
    "owner" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "EventLead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "eventCampaignId" TEXT NOT NULL,
    "companyId" TEXT,
    "company" TEXT NOT NULL,
    "contactName" TEXT,
    "role" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "source" TEXT NOT NULL,
    "consentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "productInterest" TEXT,
    "score" INTEGER NOT NULL DEFAULT 0,
    "owner" TEXT,
    "followUpDate" DATETIME,
    "followUpDone" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventLead_eventCampaignId_fkey" FOREIGN KEY ("eventCampaignId") REFERENCES "EventCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "FieldCluster_geography_idx" ON "FieldCluster"("geography");

-- CreateIndex
CREATE INDEX "FieldCampaign_geography_idx" ON "FieldCampaign"("geography");

-- CreateIndex
CREATE INDEX "FieldCampaign_status_idx" ON "FieldCampaign"("status");

-- CreateIndex
CREATE INDEX "FieldVisit_campaignId_idx" ON "FieldVisit"("campaignId");

-- CreateIndex
CREATE INDEX "FieldVisit_companyId_idx" ON "FieldVisit"("companyId");

-- CreateIndex
CREATE INDEX "EventCampaign_phase_idx" ON "EventCampaign"("phase");

-- CreateIndex
CREATE INDEX "EventLead_eventCampaignId_idx" ON "EventLead"("eventCampaignId");
