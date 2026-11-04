-- CreateTable
CREATE TABLE "PaymentInstruction" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "requestFingerprint" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentInstruction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentApproval" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "approverId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "approvalHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentApproval_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "attemptNo" INTEGER NOT NULL,
    "providerRef" TEXT,
    "status" TEXT NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "error" TEXT,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReconciliation" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "providerEventId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DisputeHold" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "milestoneId" TEXT,
    "reason" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "DisputeHold_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAllocation" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "milestoneId" TEXT NOT NULL,
    "amountMinor" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentInstruction_idempotencyKey_key" ON "PaymentInstruction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentInstruction_projectId_idx" ON "PaymentInstruction"("projectId");

-- CreateIndex
CREATE INDEX "PaymentInstruction_milestoneId_idx" ON "PaymentInstruction"("milestoneId");

-- CreateIndex
CREATE INDEX "PaymentInstruction_contractorId_idx" ON "PaymentInstruction"("contractorId");

-- CreateIndex
CREATE INDEX "PaymentInstruction_clientId_idx" ON "PaymentInstruction"("clientId");

-- CreateIndex
CREATE INDEX "PaymentInstruction_status_idx" ON "PaymentInstruction"("status");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentApproval_instructionId_key" ON "PaymentApproval"("instructionId");

-- CreateIndex
CREATE INDEX "PaymentApproval_approverId_idx" ON "PaymentApproval"("approverId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_instructionId_idx" ON "PaymentAttempt"("instructionId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_providerRef_idx" ON "PaymentAttempt"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_instructionId_attemptNo_key" ON "PaymentAttempt"("instructionId", "attemptNo");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentReconciliation_provider_providerEventId_key" ON "PaymentReconciliation"("provider", "providerEventId");

-- CreateIndex
CREATE INDEX "PaymentReconciliation_instructionId_idx" ON "PaymentReconciliation"("instructionId");

-- CreateIndex
CREATE INDEX "DisputeHold_projectId_idx" ON "DisputeHold"("projectId");

-- CreateIndex
CREATE INDEX "DisputeHold_milestoneId_idx" ON "DisputeHold"("milestoneId");

-- CreateIndex
CREATE INDEX "DisputeHold_active_idx" ON "DisputeHold"("active");

-- CreateIndex
CREATE INDEX "PaymentAllocation_instructionId_idx" ON "PaymentAllocation"("instructionId");

-- CreateIndex
CREATE INDEX "PaymentAllocation_milestoneId_idx" ON "PaymentAllocation"("milestoneId");

-- CreateTable
CREATE TABLE "PaymentReversal" (
    "id" TEXT NOT NULL,
    "instructionId" TEXT NOT NULL,
    "providerRef" TEXT,
    "amountMinor" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReversal_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaymentReversal_instructionId_idx" ON "PaymentReversal"("instructionId");

-- CreateIndex
CREATE INDEX "PaymentReversal_providerRef_idx" ON "PaymentReversal"("providerRef");

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentApproval" ADD CONSTRAINT "PaymentApproval_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentApproval" ADD CONSTRAINT "PaymentApproval_approverId_fkey" FOREIGN KEY ("approverId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliation" ADD CONSTRAINT "PaymentReconciliation_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeHold" ADD CONSTRAINT "DisputeHold_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DisputeHold" ADD CONSTRAINT "DisputeHold_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReversal" ADD CONSTRAINT "PaymentReversal_instructionId_fkey" FOREIGN KEY ("instructionId") REFERENCES "PaymentInstruction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Check constraints
ALTER TABLE "PaymentInstruction" ADD CONSTRAINT "PaymentInstruction_amountMinor_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "PaymentApproval" ADD CONSTRAINT "PaymentApproval_amountMinor_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_attemptNo_nonnegative" CHECK ("attemptNo" >= 0);
ALTER TABLE "PaymentReconciliation" ADD CONSTRAINT "PaymentReconciliation_amountMinor_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT "PaymentAllocation_amountMinor_positive" CHECK ("amountMinor" > 0);
ALTER TABLE "PaymentReversal" ADD CONSTRAINT "PaymentReversal_amountMinor_positive" CHECK ("amountMinor" > 0);
