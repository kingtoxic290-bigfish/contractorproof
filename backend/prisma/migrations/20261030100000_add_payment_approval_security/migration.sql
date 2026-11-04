-- Add security fields to PaymentApproval
ALTER TABLE "PaymentApproval" ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'TZS';
ALTER TABLE "PaymentApproval" ADD COLUMN "beneficiaryId" TEXT;
ALTER TABLE "PaymentApproval" ADD COLUMN "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Add index on beneficiaryId
CREATE INDEX "PaymentApproval_beneficiaryId_idx" ON "PaymentApproval"("beneficiaryId");

-- Add foreign key for beneficiaryId
ALTER TABLE "PaymentApproval" ADD CONSTRAINT "PaymentApproval_beneficiaryId_fkey" FOREIGN KEY ("beneficiaryId") REFERENCES "ContractorBeneficiary"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
