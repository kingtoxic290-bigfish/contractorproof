-- Create new enum types
CREATE TYPE "public"."EntryDirection" AS ENUM ('DEBIT', 'CREDIT');
CREATE TYPE "public"."PostingStatus" AS ENUM ('PENDING', 'POSTED', 'REVERSED');
CREATE TYPE "public"."AccountType" AS ENUM ('PROJECT_FUNDING', 'RESERVED_FUNDS', 'PAYMENT_SETTLEMENT', 'RETENTION_HELD', 'ADVANCE_RECOVERY', 'DISPUTE_HELD');

-- CreateTable: Account
CREATE TABLE "Account" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "AccountType" NOT NULL,
    "currency" TEXT NOT NULL,
    "balanceMinor" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable: JournalEntry
CREATE TABLE "JournalEntry" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "description" TEXT,
    "totalDebitMinor" INTEGER NOT NULL DEFAULT 0,
    "totalCreditMinor" INTEGER NOT NULL DEFAULT 0,
    "posted" BOOLEAN NOT NULL DEFAULT false,
    "postedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "JournalEntry_pkey" PRIMARY KEY ("id")
);

-- AlterTable: Add double-entry columns to LedgerEntry
ALTER TABLE "LedgerEntry" ADD COLUMN "journalId" TEXT;
ALTER TABLE "LedgerEntry" ADD COLUMN "accountId" TEXT;
ALTER TABLE "LedgerEntry" ADD COLUMN "direction" "EntryDirection" NOT NULL DEFAULT 'DEBIT';
ALTER TABLE "LedgerEntry" ADD COLUMN "debitMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LedgerEntry" ADD COLUMN "creditMinor" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LedgerEntry" ADD COLUMN "postingStatus" "PostingStatus" NOT NULL DEFAULT 'PENDING';
ALTER TABLE "LedgerEntry" ADD COLUMN "postedAt" TIMESTAMP(3);
ALTER TABLE "LedgerEntry" ADD COLUMN "reversedById" TEXT;
ALTER TABLE "LedgerEntry" ADD COLUMN "reversedAt" TIMESTAMP(3);
ALTER TABLE "LedgerEntry" ADD COLUMN "correctionReference" TEXT;

-- Create indexes
CREATE INDEX "Account_code_idx" ON "Account"("code");
CREATE INDEX "Account_type_idx" ON "Account"("type");
CREATE INDEX "Account_currency_idx" ON "Account"("currency");
CREATE INDEX "JournalEntry_projectId_idx" ON "JournalEntry"("projectId");
CREATE INDEX "JournalEntry_posted_idx" ON "JournalEntry"("posted");
CREATE INDEX "JournalEntry_createdAt_idx" ON "JournalEntry"("createdAt");
CREATE INDEX "LedgerEntry_accountId_idx" ON "LedgerEntry"("accountId");
CREATE INDEX "LedgerEntry_journalId_idx" ON "LedgerEntry"("journalId");
CREATE INDEX "LedgerEntry_postingStatus_idx" ON "LedgerEntry"("postingStatus");

-- Add foreign keys
ALTER TABLE "Account" ADD CONSTRAINT "Account_code_key" UNIQUE ("code");
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "JournalEntry" ADD CONSTRAINT "JournalEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_journalId_fkey" FOREIGN KEY ("journalId") REFERENCES "JournalEntry"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "Account"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_reversedById_fkey" FOREIGN KEY ("reversedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
