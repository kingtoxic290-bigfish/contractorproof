-- Create enum types
CREATE TYPE "public"."BeneficiaryStatus" AS ENUM ('PENDING', 'VERIFIED', 'SUSPENDED', 'REJECTED');
CREATE TYPE "public"."BeneficiaryVerificationMethod" AS ENUM ('MANUAL', 'BANK_API', 'DOCUMENT');
CREATE TYPE "public"."DepositStatus" AS ENUM ('PENDING', 'CONFIRMED', 'REJECTED');
CREATE TYPE "public"."LedgerEntryType" AS ENUM ('DEPOSIT', 'RESERVE', 'RELEASE', 'PAYMENT', 'RETENTION', 'ADVANCE_RECOVERY', 'DISPUTE', 'ADJUSTMENT');
CREATE TYPE "public"."PaymentTransactionState" AS ENUM ('INITIATED', 'PENDING', 'CONFIRMED', 'FAILED', 'REVERSED');

-- CreateTable
CREATE TABLE "ContractorBeneficiary" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "accountHolder" TEXT NOT NULL,
    "status" "BeneficiaryStatus" NOT NULL DEFAULT 'PENDING',
    "verificationMethod" "BeneficiaryVerificationMethod",
    "verifiedAt" TIMESTAMP(3),
    "verifiedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContractorBeneficiary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BeneficiaryVerification" (
    "id" TEXT NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "method" "BeneficiaryVerificationMethod" NOT NULL,
    "status" "BeneficiaryStatus" NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "verifiedById" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeneficiaryVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BeneficiaryAccountChange" (
    "id" TEXT NOT NULL,
    "beneficiaryId" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountNumber" TEXT NOT NULL,
    "accountHolder" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "changedById" TEXT NOT NULL,
    "previousVersionId" TEXT,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeneficiaryAccountChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectFunding" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "confirmedDepositMinor" INTEGER NOT NULL DEFAULT 0,
    "reservedMinor" INTEGER NOT NULL DEFAULT 0,
    "confirmedPaymentMinor" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectFunding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectDeposit" (
    "id" TEXT NOT NULL,
    "fundingId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "DepositStatus" NOT NULL DEFAULT 'PENDING',
    "confirmedAt" TIMESTAMP(3),
    "reference" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectDeposit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "type" "LedgerEntryType" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "balanceAfterMinor" INTEGER NOT NULL,
    "reference" TEXT,
    "referenceType" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAgreement" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "contractValueMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "retentionPercent" INTEGER NOT NULL DEFAULT 0,
    "advancePaymentMinor" INTEGER NOT NULL DEFAULT 0,
    "clientApprovalAuthority" TEXT,
    "disputeRules" TEXT,
    "cancellationRules" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAgreement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAgreementVersion" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "versionNumber" INTEGER NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAgreementVersion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "state" "PaymentTransactionState" NOT NULL DEFAULT 'INITIATED',
    "bankReference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "beneficiarySnapshot" JSON,
    "agreementVersionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "PaymentInstruction" ADD COLUMN "beneficiaryId" TEXT,
ADD COLUMN "agreementVersionId" TEXT;

-- AlterTable
ALTER TABLE "PaymentApproval" ADD COLUMN "beneficiarySnapshot" JSON,
ADD COLUMN "agreementVersionId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "ContractorBeneficiary_contractorId_key" ON "ContractorBeneficiary"("contractorId");

-- CreateIndex
CREATE INDEX "ContractorBeneficiary_status_idx" ON "ContractorBeneficiary"("status");

-- CreateIndex
CREATE INDEX "BeneficiaryVerification_beneficiaryId_idx" ON "BeneficiaryVerification"("beneficiaryId");

-- CreateIndex
CREATE INDEX "BeneficiaryVerification_beneficiaryId_createdAt_idx" ON "BeneficiaryVerification"("beneficiaryId", "createdAt");

-- CreateIndex
CREATE INDEX "BeneficiaryAccountChange_beneficiaryId_idx" ON "BeneficiaryAccountChange"("beneficiaryId");

-- CreateIndex
CREATE INDEX "BeneficiaryAccountChange_beneficiaryId_changedAt_idx" ON "BeneficiaryAccountChange"("beneficiaryId", "changedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectFunding_projectId_key" ON "ProjectFunding"("projectId");

-- CreateIndex
CREATE INDEX "ProjectDeposit_fundingId_idx" ON "ProjectDeposit"("fundingId");

-- CreateIndex
CREATE INDEX "ProjectDeposit_status_idx" ON "ProjectDeposit"("status");

-- CreateIndex
CREATE INDEX "LedgerEntry_projectId_idx" ON "LedgerEntry"("projectId");

-- CreateIndex
CREATE INDEX "LedgerEntry_projectId_createdAt_idx" ON "LedgerEntry"("projectId", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_type_idx" ON "LedgerEntry"("type");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAgreement_projectId_key" ON "PaymentAgreement"("projectId");

-- CreateIndex
CREATE INDEX "PaymentAgreement_isActive_idx" ON "PaymentAgreement"("isActive");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAgreementVersion_agreementId_versionNumber_key" ON "PaymentAgreementVersion"("agreementId", "versionNumber");

-- CreateIndex
CREATE INDEX "PaymentAgreementVersion_agreementId_idx" ON "PaymentAgreementVersion"("agreementId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_instructionId_key" ON "PaymentTransaction"("instructionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentTransaction_idempotencyKey_key" ON "PaymentTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentTransaction_state_idx" ON "PaymentTransaction"("state");

-- AddForeignKey
ALTER TABLE "ContractorBeneficiary" ADD CONSTRAINT "ContractorBeneficiary_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContractorBeneficiary" ADD CONSTRAINT "ContractorBeneficiary_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "BeneficiaryVerification" ADD CONSTRAINT "BeneficiaryVerification_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "ContractorBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BeneficiaryVerification" ADD CONSTRAINT "BeneficiaryVerification_verifiedById_fkey" FOREIGN KEY ("verifiedById") REFERENCES "User"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "BeneficiaryAccountChange" ADD CONSTRAINT "BeneficiaryAccountChange_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "ContractorBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BeneficiaryAccountChange" ADD CONSTRAINT "BeneficiaryAccountChange_changedById_fkey" FOREIGN KEY ("changedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectFunding" ADD CONSTRAINT "ProjectFunding_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectDeposit" ADD CONSTRAINT "ProjectDeposit_fundingId_fkey" FOREIGN KEY ("fundingId") REFERENCES "ProjectFunding"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "PaymentAgreement" ADD CONSTRAINT "PaymentAgreement_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAgreementVersion" ADD CONSTRAINT "PaymentAgreementVersion_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "PaymentAgreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAgreementVersion" ADD CONSTRAINT "PaymentAgreementVersion_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_agreementVersionId_fkey" FOREIGN KEY ("agreementVersionId") REFERENCES "PaymentAgreementVersion"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "ContractorBeneficiary"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_agreementVersionId_fkey" FOREIGN KEY ("agreementVersionId") REFERENCES "PaymentAgreementVersion"("id") ON DELETE SET NULL;

-- AddForeignKey
ALTER TABLE "PaymentApproval" ADD CONSTRAINT "PaymentApproval_agreementVersionId_fkey" FOREIGN KEY ("agreementVersionId") REFERENCES "PaymentAgreementVersion"("id") ON DELETE SET NULL;
