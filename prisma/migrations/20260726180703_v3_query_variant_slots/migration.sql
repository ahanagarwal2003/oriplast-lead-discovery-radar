-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CampaignQueryVariant" (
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
    "slot" INTEGER NOT NULL DEFAULT 0,
    "basis" TEXT,
    CONSTRAINT "CampaignQueryVariant_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "DiscoveryCampaign" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_CampaignQueryVariant" ("campaignId", "createdAt", "engineType", "geography", "id", "lastRunAt", "productCategory", "query", "resultCount", "status", "timesRun", "variantClass") SELECT "campaignId", "createdAt", "engineType", "geography", "id", "lastRunAt", "productCategory", "query", "resultCount", "status", "timesRun", "variantClass" FROM "CampaignQueryVariant";
DROP TABLE "CampaignQueryVariant";
ALTER TABLE "new_CampaignQueryVariant" RENAME TO "CampaignQueryVariant";
CREATE UNIQUE INDEX "CampaignQueryVariant_campaignId_variantClass_geography_slot_key" ON "CampaignQueryVariant"("campaignId", "variantClass", "geography", "slot");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
