-- CreateTable
CREATE TABLE "TenderNotice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceKey" TEXT NOT NULL,
    "acquisition" TEXT NOT NULL DEFAULT 'IMPORTED',
    "referenceKey" TEXT NOT NULL,
    "referenceRaw" TEXT,
    "title" TEXT NOT NULL,
    "authority" TEXT,
    "url" TEXT,
    "description" TEXT,
    "closingDate" TEXT,
    "publishedDate" TEXT,
    "valueText" TEXT,
    "emdText" TEXT,
    "state" TEXT,
    "country" TEXT NOT NULL DEFAULT 'India',
    "productMatch" TEXT,
    "engineType" TEXT,
    "relevanceNote" TEXT,
    "relevant" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "leadId" TEXT,
    "raw" TEXT,
    "fetchedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "TenderSyncRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sourceKey" TEXT NOT NULL,
    "acquisition" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "fetched" INTEGER NOT NULL DEFAULT 0,
    "created" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "relevant" INTEGER NOT NULL DEFAULT 0,
    "error" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME
);

-- CreateIndex
CREATE INDEX "TenderNotice_status_idx" ON "TenderNotice"("status");

-- CreateIndex
CREATE INDEX "TenderNotice_closingDate_idx" ON "TenderNotice"("closingDate");

-- CreateIndex
CREATE INDEX "TenderNotice_relevant_idx" ON "TenderNotice"("relevant");

-- CreateIndex
CREATE UNIQUE INDEX "TenderNotice_sourceKey_referenceKey_key" ON "TenderNotice"("sourceKey", "referenceKey");

-- CreateIndex
CREATE INDEX "TenderSyncRun_sourceKey_idx" ON "TenderSyncRun"("sourceKey");
