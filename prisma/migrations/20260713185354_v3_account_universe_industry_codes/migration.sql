-- CreateTable
CREATE TABLE "IndustryCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "system" TEXT NOT NULL,
    "version" TEXT,
    "section" TEXT,
    "division" TEXT,
    "group" TEXT,
    "class" TEXT,
    "subclass" TEXT,
    "code" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "parentCode" TEXT,
    "countryApplicability" TEXT NOT NULL DEFAULT 'IN',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "IndustryCrosswalk" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromCodeId" TEXT NOT NULL,
    "toCodeId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL DEFAULT 'RELATED',
    "confidence" REAL NOT NULL DEFAULT 0.8,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IndustryCrosswalk_fromCodeId_fkey" FOREIGN KEY ("fromCodeId") REFERENCES "IndustryCode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "IndustryCrosswalk_toCodeId_fkey" FOREIGN KEY ("toCodeId") REFERENCES "IndustryCode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ProductIndustryFit" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "industryCodeId" TEXT NOT NULL,
    "product" TEXT NOT NULL,
    "customerRole" TEXT,
    "typicalRequirement" TEXT,
    "requirementFrequency" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "orderPotentialBand" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "seasonalPattern" TEXT,
    "demandClass" TEXT NOT NULL DEFAULT 'PROJECT',
    "fitScore" INTEGER NOT NULL DEFAULT 50,
    "exclusionConditions" TEXT,
    "recommendedCampaignType" TEXT NOT NULL DEFAULT 'INDUSTRY_CODE_UNIVERSE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ProductIndustryFit_industryCodeId_fkey" FOREIGN KEY ("industryCodeId") REFERENCES "IndustryCode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AccountIndustryCode" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT NOT NULL,
    "industryCodeId" TEXT NOT NULL,
    "primary" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountIndustryCode_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AccountIndustryCode_industryCodeId_fkey" FOREIGN KEY ("industryCodeId") REFERENCES "IndustryCode" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SourceGovernance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "companyId" TEXT,
    "sourceType" TEXT NOT NULL,
    "sourceName" TEXT NOT NULL,
    "sourceUrl" TEXT,
    "ownership" TEXT,
    "publicOrPrivate" TEXT NOT NULL DEFAULT 'PUBLIC',
    "consentStatus" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "termsReviewed" BOOLEAN NOT NULL DEFAULT false,
    "permittedUse" TEXT,
    "retentionCategory" TEXT,
    "contactSourceDisclosure" TEXT,
    "suppression" BOOLEAN NOT NULL DEFAULT false,
    "lastVerifiedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SourceGovernance_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AccountRelationship" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "fromCompanyId" TEXT NOT NULL,
    "toCompanyId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL,
    "strength" TEXT NOT NULL DEFAULT 'MEDIUM',
    "sourceEvidence" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AccountRelationship_fromCompanyId_fkey" FOREIGN KEY ("fromCompanyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AccountRelationship_toCompanyId_fkey" FOREIGN KEY ("toCompanyId") REFERENCES "Company" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Company" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "domain" TEXT,
    "website" TEXT,
    "industry" TEXT,
    "country" TEXT,
    "state" TEXT,
    "city" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "linkedinUrl" TEXT,
    "description" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "lifecycleStage" TEXT NOT NULL DEFAULT 'UNIVERSE_RECORD',
    "accountType" TEXT,
    "originSource" TEXT NOT NULL DEFAULT 'WEB_SEARCH',
    "originCampaignId" TEXT,
    "fitScore" INTEGER NOT NULL DEFAULT 0,
    "fitBand" TEXT NOT NULL DEFAULT 'POOR_FIT',
    "fitBreakdown" TEXT,
    "fitScoredAt" DATETIME,
    "buyingSignalScore" INTEGER NOT NULL DEFAULT 0,
    "propensityScore" INTEGER,
    "propensityModelVersion" TEXT,
    "propensityConfidence" REAL,
    "actionabilityScore" INTEGER NOT NULL DEFAULT 0,
    "commercialPotentialBand" TEXT NOT NULL DEFAULT 'UNKNOWN',
    "employeeBand" TEXT,
    "revenueBand" TEXT,
    "yearsOperating" INTEGER,
    "branchCount" INTEGER,
    "productsCarried" TEXT,
    "brandsCarried" TEXT,
    "marketsServed" TEXT,
    "competitorBrands" TEXT,
    "missingCategories" TEXT,
    "gapOpportunity" TEXT,
    "switchPitch" TEXT
);
INSERT INTO "new_Company" ("city", "country", "createdAt", "description", "domain", "email", "id", "industry", "linkedinUrl", "name", "phone", "state", "updatedAt", "website") SELECT "city", "country", "createdAt", "description", "domain", "email", "id", "industry", "linkedinUrl", "name", "phone", "state", "updatedAt", "website" FROM "Company";
DROP TABLE "Company";
ALTER TABLE "new_Company" RENAME TO "Company";
CREATE INDEX "Company_lifecycleStage_idx" ON "Company"("lifecycleStage");
CREATE INDEX "Company_originSource_idx" ON "Company"("originSource");
CREATE INDEX "Company_fitBand_idx" ON "Company"("fitBand");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE INDEX "IndustryCode_system_idx" ON "IndustryCode"("system");

-- CreateIndex
CREATE INDEX "IndustryCode_code_idx" ON "IndustryCode"("code");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryCode_system_code_key" ON "IndustryCode"("system", "code");

-- CreateIndex
CREATE INDEX "IndustryCrosswalk_fromCodeId_idx" ON "IndustryCrosswalk"("fromCodeId");

-- CreateIndex
CREATE INDEX "IndustryCrosswalk_toCodeId_idx" ON "IndustryCrosswalk"("toCodeId");

-- CreateIndex
CREATE UNIQUE INDEX "IndustryCrosswalk_fromCodeId_toCodeId_key" ON "IndustryCrosswalk"("fromCodeId", "toCodeId");

-- CreateIndex
CREATE INDEX "ProductIndustryFit_industryCodeId_idx" ON "ProductIndustryFit"("industryCodeId");

-- CreateIndex
CREATE INDEX "ProductIndustryFit_product_idx" ON "ProductIndustryFit"("product");

-- CreateIndex
CREATE INDEX "AccountIndustryCode_companyId_idx" ON "AccountIndustryCode"("companyId");

-- CreateIndex
CREATE INDEX "AccountIndustryCode_industryCodeId_idx" ON "AccountIndustryCode"("industryCodeId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountIndustryCode_companyId_industryCodeId_key" ON "AccountIndustryCode"("companyId", "industryCodeId");

-- CreateIndex
CREATE INDEX "SourceGovernance_companyId_idx" ON "SourceGovernance"("companyId");

-- CreateIndex
CREATE INDEX "SourceGovernance_sourceType_idx" ON "SourceGovernance"("sourceType");

-- CreateIndex
CREATE INDEX "AccountRelationship_fromCompanyId_idx" ON "AccountRelationship"("fromCompanyId");

-- CreateIndex
CREATE INDEX "AccountRelationship_toCompanyId_idx" ON "AccountRelationship"("toCompanyId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountRelationship_fromCompanyId_toCompanyId_relationType_key" ON "AccountRelationship"("fromCompanyId", "toCompanyId", "relationType");
