-- CreateTable
CREATE TABLE "PropensityModel" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "version" TEXT NOT NULL,
    "modelType" TEXT NOT NULL DEFAULT 'RULE',
    "trainingDate" DATETIME,
    "trainingRecordCount" INTEGER NOT NULL DEFAULT 0,
    "features" TEXT,
    "targetVariable" TEXT NOT NULL DEFAULT 'PROBABILITY_OF_QUALIFYING',
    "validationMetrics" TEXT,
    "weights" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT false,
    "dataQualityWarning" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PropensityScoreSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "modelVersion" TEXT NOT NULL,
    "propensityScore" INTEGER NOT NULL,
    "probabilities" TEXT NOT NULL,
    "topPositiveFactors" TEXT NOT NULL,
    "topNegativeFactors" TEXT NOT NULL,
    "confidence" REAL NOT NULL DEFAULT 0.5,
    "dataQualityWarning" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PropensityScoreSnapshot_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PropensityModel_version_key" ON "PropensityModel"("version");

-- CreateIndex
CREATE INDEX "PropensityScoreSnapshot_companyId_idx" ON "PropensityScoreSnapshot"("companyId");

-- CreateIndex
CREATE INDEX "PropensityScoreSnapshot_modelVersion_idx" ON "PropensityScoreSnapshot"("modelVersion");
