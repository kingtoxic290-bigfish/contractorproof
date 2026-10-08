CREATE TABLE "ContractVersion" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractVersion_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContractVersion_contractId_versionNumber_key"
    ON "ContractVersion"("contractId", "versionNumber");
CREATE INDEX "ContractVersion_contractId_idx"
    ON "ContractVersion"("contractId");
CREATE INDEX "ContractVersion_contentHash_idx"
    ON "ContractVersion"("contentHash");
CREATE INDEX "ContractVersion_createdById_idx"
    ON "ContractVersion"("createdById");

ALTER TABLE "ContractVersion"
    ADD CONSTRAINT "ContractVersion_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "Contract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContractVersion"
    ADD CONSTRAINT "ContractVersion_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
