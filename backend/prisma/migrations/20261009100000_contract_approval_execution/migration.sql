ALTER TYPE "ContractStatus" ADD VALUE IF NOT EXISTS 'EXECUTED';

CREATE TYPE "ContractDecisionType" AS ENUM ('APPROVED', 'REJECTED');

ALTER TABLE "Contract"
    ADD COLUMN "executedVersionId" TEXT,
    ADD COLUMN "executedVersionHash" TEXT,
    ADD COLUMN "executedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "Contract_executedVersionId_key"
    ON "Contract"("executedVersionId");

ALTER TABLE "Contract"
    ADD CONSTRAINT "Contract_executedVersionId_fkey"
    FOREIGN KEY ("executedVersionId") REFERENCES "ContractVersion"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Contract"
    ADD CONSTRAINT "Contract_executed_version_hash_consistency"
    CHECK (
        ("executedVersionId" IS NULL AND "executedVersionHash" IS NULL)
        OR ("executedVersionId" IS NOT NULL AND "executedVersionHash" IS NOT NULL)
    );

CREATE UNIQUE INDEX "ContractVersion_contractId_id_key"
    ON "ContractVersion"("contractId", "id");

CREATE TABLE "ContractDecision" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "contractVersionId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorRole" "Role" NOT NULL,
    "decision" "ContractDecisionType" NOT NULL,
    "versionHash" TEXT NOT NULL,
    "decidedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractDecision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ContractDecision_contractId_contractVersionId_actorId_key"
    ON "ContractDecision"("contractId", "contractVersionId", "actorId");

CREATE INDEX "ContractDecision_contractId_contractVersionId_idx"
    ON "ContractDecision"("contractId", "contractVersionId");

CREATE INDEX "ContractDecision_actorId_idx"
    ON "ContractDecision"("actorId");

ALTER TABLE "ContractDecision"
    ADD CONSTRAINT "ContractDecision_contractId_fkey"
    FOREIGN KEY ("contractId") REFERENCES "Contract"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContractDecision"
    ADD CONSTRAINT "ContractDecision_contractVersion_fkey"
    FOREIGN KEY ("contractId", "contractVersionId") REFERENCES "ContractVersion"("contractId", "id")
    ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ContractDecision"
    ADD CONSTRAINT "ContractDecision_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
