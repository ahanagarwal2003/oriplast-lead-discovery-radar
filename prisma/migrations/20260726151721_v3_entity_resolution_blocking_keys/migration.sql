-- AlterTable
ALTER TABLE "Company" ADD COLUMN "domainKey" TEXT;
ALTER TABLE "Company" ADD COLUMN "emailKey" TEXT;
ALTER TABLE "Company" ADD COLUMN "nameKey" TEXT;
ALTER TABLE "Company" ADD COLUMN "phoneKey" TEXT;

-- AlterTable
ALTER TABLE "DirectoryRecord" ADD COLUMN "city" TEXT;
ALTER TABLE "DirectoryRecord" ADD COLUMN "country" TEXT;
ALTER TABLE "DirectoryRecord" ADD COLUMN "state" TEXT;

-- AlterTable
ALTER TABLE "DiscoveredLead" ADD COLUMN "opportunityKey" TEXT;

-- CreateTable
CREATE TABLE "MergeEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "entityType" TEXT NOT NULL,
    "keepId" TEXT NOT NULL,
    "mergedId" TEXT NOT NULL,
    "confidence" TEXT NOT NULL DEFAULT 'HIGH',
    "matchedFields" TEXT,
    "undoPayload" TEXT,
    "mergedBy" TEXT NOT NULL DEFAULT 'SYSTEM',
    "undoneAt" DATETIME,
    "undoneBy" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "MergeEvent_entityType_keepId_idx" ON "MergeEvent"("entityType", "keepId");

-- CreateIndex
CREATE INDEX "MergeEvent_mergedId_idx" ON "MergeEvent"("mergedId");

-- CreateIndex
CREATE INDEX "MergeEvent_undoneAt_idx" ON "MergeEvent"("undoneAt");

-- CreateIndex
CREATE INDEX "Company_domainKey_idx" ON "Company"("domainKey");

-- CreateIndex
CREATE INDEX "Company_emailKey_idx" ON "Company"("emailKey");

-- CreateIndex
CREATE INDEX "Company_phoneKey_idx" ON "Company"("phoneKey");

-- CreateIndex
CREATE INDEX "Company_nameKey_idx" ON "Company"("nameKey");

-- CreateIndex
CREATE INDEX "DiscoveredLead_opportunityKey_idx" ON "DiscoveredLead"("opportunityKey");

-- CreateIndex
CREATE INDEX "DiscoveredLead_leadClass_idx" ON "DiscoveredLead"("leadClass");
