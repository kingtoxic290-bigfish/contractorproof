ALTER TABLE "DisputeHold" ADD COLUMN "disputeId" TEXT;
CREATE INDEX "DisputeHold_disputeId_idx" ON "DisputeHold"("disputeId");
