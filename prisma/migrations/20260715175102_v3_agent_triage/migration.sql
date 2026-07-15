-- CreateTable
CREATE TABLE "AgentRecommendation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "queue" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "confidence" REAL NOT NULL,
    "reasoning" TEXT NOT NULL,
    "evidence" TEXT,
    "source" TEXT NOT NULL DEFAULT 'RULES',
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "humanAction" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME
);

-- CreateIndex
CREATE INDEX "AgentRecommendation_queue_status_idx" ON "AgentRecommendation"("queue", "status");

-- CreateIndex
CREATE UNIQUE INDEX "AgentRecommendation_queue_targetId_key" ON "AgentRecommendation"("queue", "targetId");
