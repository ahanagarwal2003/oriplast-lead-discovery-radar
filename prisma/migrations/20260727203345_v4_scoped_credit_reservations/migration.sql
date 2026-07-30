-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_CreditReservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tool" TEXT NOT NULL,
    "action" TEXT NOT NULL DEFAULT 'default',
    "subjectId" TEXT,
    "usageDate" TEXT NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'DAILY',
    "scopeKey" TEXT NOT NULL DEFAULT '',
    "slot" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "estimatedUnits" INTEGER NOT NULL DEFAULT 1,
    "actualUnits" INTEGER,
    "campaignId" TEXT,
    "runId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" DATETIME
);
INSERT INTO "new_CreditReservation" ("action", "createdAt", "id", "settledAt", "slot", "status", "subjectId", "tool", "usageDate") SELECT "action", "createdAt", "id", "settledAt", "slot", "status", "subjectId", "tool", "usageDate" FROM "CreditReservation";
DROP TABLE "CreditReservation";
ALTER TABLE "new_CreditReservation" RENAME TO "CreditReservation";
CREATE UNIQUE INDEX "CreditReservation_idempotencyKey_key" ON "CreditReservation"("idempotencyKey");
CREATE INDEX "CreditReservation_tool_usageDate_status_idx" ON "CreditReservation"("tool", "usageDate", "status");
CREATE INDEX "CreditReservation_scope_scopeKey_status_idx" ON "CreditReservation"("scope", "scopeKey", "status");
CREATE INDEX "CreditReservation_subjectId_idx" ON "CreditReservation"("subjectId");
CREATE INDEX "CreditReservation_campaignId_idx" ON "CreditReservation"("campaignId");
CREATE UNIQUE INDEX "CreditReservation_tool_action_scope_scopeKey_slot_key" ON "CreditReservation"("tool", "action", "scope", "scopeKey", "slot");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
