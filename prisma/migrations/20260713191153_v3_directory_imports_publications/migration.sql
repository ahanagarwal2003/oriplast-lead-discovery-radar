-- CreateTable
CREATE TABLE "DirectoryImport" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "searchDefinition" TEXT,
    "importedBy" TEXT,
    "recordCount" INTEGER NOT NULL DEFAULT 0,
    "promotedCount" INTEGER NOT NULL DEFAULT 0,
    "duplicateCount" INTEGER NOT NULL DEFAULT 0,
    "creditCost" REAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "error" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "DirectoryRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "importId" TEXT NOT NULL,
    "sourceRecordId" TEXT,
    "company" TEXT NOT NULL,
    "industryCode" TEXT,
    "geography" TEXT,
    "website" TEXT,
    "contactName" TEXT,
    "role" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "employeeCount" TEXT,
    "revenueBand" TEXT,
    "productsServices" TEXT,
    "dataConfidence" INTEGER NOT NULL DEFAULT 50,
    "creditConsumed" REAL NOT NULL DEFAULT 0,
    "qualificationStatus" TEXT NOT NULL DEFAULT 'UNREVIEWED',
    "companyId" TEXT,
    "duplicateRisk" TEXT NOT NULL DEFAULT 'NONE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DirectoryRecord_importId_fkey" FOREIGN KEY ("importId") REFERENCES "DirectoryImport" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PublicationSource" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "sector" TEXT,
    "geography" TEXT,
    "sourceTier" INTEGER NOT NULL DEFAULT 3,
    "frequency" TEXT,
    "accessMethod" TEXT NOT NULL DEFAULT 'SEARCH',
    "rssAvailable" BOOLEAN NOT NULL DEFAULT false,
    "rssUrl" TEXT,
    "searchAvailable" BOOLEAN NOT NULL DEFAULT true,
    "scrapingStatus" TEXT NOT NULL DEFAULT 'UNCERTAIN',
    "loginRequired" BOOLEAN NOT NULL DEFAULT false,
    "collectorType" TEXT NOT NULL DEFAULT 'FIRECRAWL',
    "homepageUrl" TEXT,
    "lastCheckedAt" DATETIME,
    "signalYield" INTEGER NOT NULL DEFAULT 0,
    "qualifiedYield" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateIndex
CREATE INDEX "DirectoryImport_source_idx" ON "DirectoryImport"("source");

-- CreateIndex
CREATE INDEX "DirectoryRecord_importId_idx" ON "DirectoryRecord"("importId");

-- CreateIndex
CREATE INDEX "DirectoryRecord_qualificationStatus_idx" ON "DirectoryRecord"("qualificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "PublicationSource_name_key" ON "PublicationSource"("name");

-- CreateIndex
CREATE INDEX "PublicationSource_sector_idx" ON "PublicationSource"("sector");
