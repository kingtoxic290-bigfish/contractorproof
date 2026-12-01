-- CreateEnum
CREATE TYPE "public"."CollectionStatus" AS ENUM ('PENDING', 'SUBMITTED', 'PROVIDER_PENDING', 'CONFIRMED', 'FAILED', 'CANCELLED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "public"."CollectionEventStatus" AS ENUM ('RECEIVED', 'PROCESSED', 'DUPLICATE', 'CONFLICT', 'QUARANTINED');

-- CreateTable
CREATE TABLE "public"."CollectionInstruction" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "CollectionStatus" NOT NULL DEFAULT 'PENDING',
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "externalReference" TEXT,
    "providerTransactionRef" TEXT,
    "provider" TEXT,
    "msisdnLast4" TEXT,
    "callbackPayloadHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollectionInstruction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."CollectionEvent" (
    "id" TEXT NOT NULL,
    "collectionInstructionId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "providerRef" TEXT NOT NULL,
    "status" "CollectionEventStatus" NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CollectionInstruction_idempotencyKey_key" ON "public"."CollectionInstruction"("idempotencyKey");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionInstruction_externalReference_key" ON "public"."CollectionInstruction"("externalReference");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionInstruction_providerTransactionRef_key" ON "public"."CollectionInstruction"("providerTransactionRef");

-- CreateIndex
CREATE INDEX "CollectionInstruction_projectId_idx" ON "public"."CollectionInstruction"("projectId");

-- CreateIndex
CREATE INDEX "CollectionInstruction_clientId_idx" ON "public"."CollectionInstruction"("clientId");

-- CreateIndex
CREATE INDEX "CollectionInstruction_status_idx" ON "public"."CollectionInstruction"("status");

-- CreateIndex
CREATE INDEX "CollectionInstruction_externalReference_idx" ON "public"."CollectionInstruction"("externalReference");

-- CreateIndex
CREATE INDEX "CollectionInstruction_providerTransactionRef_idx" ON "public"."CollectionInstruction"("providerTransactionRef");

-- CreateIndex
CREATE INDEX "CollectionEvent_collectionInstructionId_idx" ON "public"."CollectionEvent"("collectionInstructionId");

-- CreateIndex
CREATE INDEX "CollectionEvent_providerRef_idx" ON "public"."CollectionEvent"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionEvent_provider_providerEventId_key" ON "public"."CollectionEvent"("provider", "providerEventId");

-- AddForeignKey
ALTER TABLE "public"."CollectionInstruction" ADD CONSTRAINT "CollectionInstruction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "public"."Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CollectionInstruction" ADD CONSTRAINT "CollectionInstruction_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "public"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."CollectionEvent" ADD CONSTRAINT "CollectionEvent_collectionInstructionId_fkey" FOREIGN KEY ("collectionInstructionId") REFERENCES "public"."CollectionInstruction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
