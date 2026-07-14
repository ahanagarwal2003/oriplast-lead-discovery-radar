-- CreateTable
CREATE TABLE "WebCollector" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "collectorType" TEXT NOT NULL,
    "domain" TEXT,
    "allowedPaths" TEXT,
    "termsReviewed" BOOLEAN NOT NULL DEFAULT false,
    "robotsStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "loginRequired" BOOLEAN NOT NULL DEFAULT false,
    "frequency" TEXT,
    "rateLimitPerMin" INTEGER NOT NULL DEFAULT 30,
    "schemaVersion" TEXT NOT NULL DEFAULT '1',
    "parserVersion" TEXT NOT NULL DEFAULT '1',
    "lastRunAt" DATETIME,
    "recordsCollected" INTEGER NOT NULL DEFAULT 0,
    "errorCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateYield" INTEGER NOT NULL DEFAULT 0,
    "qualifiedYield" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "CollectorRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "collectorId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "recordCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "schemaVersionSeen" TEXT,
    "error" TEXT,
    CONSTRAINT "CollectorRun_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "WebCollector" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CollectorRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "collectorId" TEXT NOT NULL,
    "runId" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "retrievedAt" DATETIME,
    "rawJson" TEXT,
    "company" TEXT,
    "title" TEXT,
    "snippet" TEXT,
    "signalType" TEXT,
    "geography" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "duplicateRisk" TEXT NOT NULL DEFAULT 'NONE',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "promotedCompanyId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CollectorRecord_collectorId_fkey" FOREIGN KEY ("collectorId") REFERENCES "WebCollector" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CollectorRecord_runId_fkey" FOREIGN KEY ("runId") REFERENCES "CollectorRun" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "WebCollector_name_key" ON "WebCollector"("name");

-- CreateIndex
CREATE INDEX "WebCollector_collectorType_idx" ON "WebCollector"("collectorType");

-- CreateIndex
CREATE INDEX "CollectorRun_collectorId_idx" ON "CollectorRun"("collectorId");

-- CreateIndex
CREATE INDEX "CollectorRecord_collectorId_idx" ON "CollectorRecord"("collectorId");

-- CreateIndex
CREATE INDEX "CollectorRecord_runId_idx" ON "CollectorRecord"("runId");

-- CreateIndex
CREATE INDEX "CollectorRecord_status_idx" ON "CollectorRecord"("status");
