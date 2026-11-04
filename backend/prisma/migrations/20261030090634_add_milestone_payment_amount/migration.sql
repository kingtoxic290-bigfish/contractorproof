-- AlterTable
ALTER TABLE "Milestone" ADD COLUMN "approvedAmountMinor" INTEGER,
ADD COLUMN "paymentCurrency" TEXT;

-- Check constraints
ALTER TABLE "Milestone" ADD CONSTRAINT "Milestone_approvedAmountMinor_positive" CHECK ("approvedAmountMinor" IS NULL OR "approvedAmountMinor" > 0);
