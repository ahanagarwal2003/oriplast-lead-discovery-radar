-- CreateTable
CREATE TABLE "CreditReservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tool" TEXT NOT NULL,
    "action" TEXT NOT NULL DEFAULT 'default',
    "subjectId" TEXT,
    "usageDate" TEXT NOT NULL,
    "slot" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RESERVED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "settledAt" DATETIME
);

-- CreateTable
CREATE TABLE "SchedulerLock" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "holder" TEXT NOT NULL,
    "acquiredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE INDEX "CreditReservation_tool_usageDate_status_idx" ON "CreditReservation"("tool", "usageDate", "status");

-- CreateIndex
CREATE INDEX "CreditReservation_subjectId_idx" ON "CreditReservation"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "CreditReservation_tool_action_usageDate_slot_key" ON "CreditReservation"("tool", "action", "usageDate", "slot");

-- CreateIndex
CREATE INDEX "SchedulerLock_expiresAt_idx" ON "SchedulerLock"("expiresAt");
