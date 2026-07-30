-- CreateTable
CREATE TABLE "LeadOutcome" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "reason" TEXT,
    "note" TEXT,
    "orderValue" REAL,
    "grossMarginPct" REAL,
    "recordedBy" TEXT NOT NULL DEFAULT 'USER',
    "occurredAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LeadOutcome_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "DiscoveredLead" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "LeadOutcome_leadId_idx" ON "LeadOutcome"("leadId");

-- CreateIndex
CREATE INDEX "LeadOutcome_stage_idx" ON "LeadOutcome"("stage");

-- CreateIndex
CREATE INDEX "LeadOutcome_occurredAt_idx" ON "LeadOutcome"("occurredAt");
