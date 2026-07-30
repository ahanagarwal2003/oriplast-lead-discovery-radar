-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SourcePage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "rawResultId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "extractedText" TEXT,
    "summary" TEXT,
    "extractedContacts" TEXT,
    "firecrawlRawJson" TEXT,
    "extractor" TEXT NOT NULL DEFAULT 'FIRECRAWL',
    "extractedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'EXTRACTED',
    "error" TEXT,
    CONSTRAINT "SourcePage_rawResultId_fkey" FOREIGN KEY ("rawResultId") REFERENCES "RawSearchResult" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_SourcePage" ("error", "extractedAt", "extractedContacts", "extractedText", "firecrawlRawJson", "id", "rawResultId", "status", "summary", "url") SELECT "error", "extractedAt", "extractedContacts", "extractedText", "firecrawlRawJson", "id", "rawResultId", "status", "summary", "url" FROM "SourcePage";
DROP TABLE "SourcePage";
ALTER TABLE "new_SourcePage" RENAME TO "SourcePage";
CREATE INDEX "SourcePage_extractor_idx" ON "SourcePage"("extractor");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
