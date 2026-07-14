-- CreateTable
CREATE TABLE "CampaignMetric" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaignId" TEXT NOT NULL,
    "snapshotDate" TEXT NOT NULL,
    "universeRecords" INTEGER NOT NULL DEFAULT 0,
    "prospects" INTEGER NOT NULL DEFAULT 0,
    "leads" INTEGER NOT NULL DEFAULT 0,
    "qualified" INTEGER NOT NULL DEFAULT 0,
    "hot" INTEGER NOT NULL DEFAULT 0,
    "enriched" INTEGER NOT NULL DEFAULT 0,
    "quotationsReq" INTEGER NOT NULL DEFAULT 0,
    "quotationsSent" INTEGER NOT NULL DEFAULT 0,
    "orders" INTEGER NOT NULL DEFAULT 0,
    "revenue" REAL,
    "grossMargin" REAL,
    "creditCost" REAL NOT NULL DEFAULT 0,
    "researchHours" REAL,
    "fieldCost" REAL,
    "eventCost" REAL,
    "duplicateRate" REAL NOT NULL DEFAULT 0,
    "falsePositiveRate" REAL NOT NULL DEFAULT 0,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CampaignMetric_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "DiscoveryCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_DiscoveryCampaign" (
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
    "updatedAt" DATETIME NOT NULL,
    "campaignType" TEXT NOT NULL DEFAULT 'TAVILY_DISCOVERY',
    "sourceType" TEXT NOT NULL DEFAULT 'WEB_SEARCH',
    "industryCodeId" TEXT,
    "buyingSignal" TEXT,
    "accountSizeMin" INTEGER,
    "accountSizeMax" INTEGER,
    "creditBudget" TEXT,
    "humanApprovalRequired" BOOLEAN NOT NULL DEFAULT true,
    "owner" TEXT,
    "startDate" DATETIME,
    "endDate" DATETIME,
    "recurrence" TEXT,
    "successMetrics" TEXT
);
INSERT INTO "new_DiscoveryCampaign" ("createdAt", "customerType", "enabledVariantClasses", "engineType", "geographies", "geography", "id", "lastRunAt", "leadType", "maxResults", "minScoreThreshold", "name", "notes", "productCategory", "queryTemplate", "status", "tool", "updatedAt") SELECT "createdAt", "customerType", "enabledVariantClasses", "engineType", "geographies", "geography", "id", "lastRunAt", "leadType", "maxResults", "minScoreThreshold", "name", "notes", "productCategory", "queryTemplate", "status", "tool", "updatedAt" FROM "DiscoveryCampaign";
DROP TABLE "DiscoveryCampaign";
ALTER TABLE "new_DiscoveryCampaign" RENAME TO "DiscoveryCampaign";
CREATE UNIQUE INDEX "DiscoveryCampaign_name_key" ON "DiscoveryCampaign"("name");
CREATE INDEX "DiscoveryCampaign_campaignType_idx" ON "DiscoveryCampaign"("campaignType");
CREATE INDEX "DiscoveryCampaign_sourceType_idx" ON "DiscoveryCampaign"("sourceType");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "CampaignMetric_campaignId_idx" ON "CampaignMetric"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "CampaignMetric_campaignId_snapshotDate_key" ON "CampaignMetric"("campaignId", "snapshotDate");
