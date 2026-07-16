-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EvidenceSignal" (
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
    "factOrInference" TEXT NOT NULL DEFAULT 'INFERENCE',
    "extractedBy" TEXT NOT NULL DEFAULT 'RULES',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EvidenceSignal_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_EvidenceSignal" ("companyRelevance", "confidence", "createdAt", "description", "extractedBy", "id", "independentSignalGroup", "leadId", "productRelevance", "reliabilityScore", "signalType", "sourceDate", "sourceDomain", "sourceTier", "sourceUrl", "stageRelevance", "status", "timingRelevance", "title", "whatItProves") SELECT "companyRelevance", "confidence", "createdAt", "description", "extractedBy", "id", "independentSignalGroup", "leadId", "productRelevance", "reliabilityScore", "signalType", "sourceDate", "sourceDomain", "sourceTier", "sourceUrl", "stageRelevance", "status", "timingRelevance", "title", "whatItProves" FROM "EvidenceSignal";
DROP TABLE "EvidenceSignal";
ALTER TABLE "new_EvidenceSignal" RENAME TO "EvidenceSignal";
CREATE INDEX "EvidenceSignal_leadId_idx" ON "EvidenceSignal"("leadId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
