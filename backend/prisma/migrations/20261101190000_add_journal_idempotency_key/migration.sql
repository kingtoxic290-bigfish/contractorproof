ALTER TABLE "JournalEntry" ADD COLUMN "idempotencyKey" TEXT;
CREATE UNIQUE INDEX "JournalEntry_idempotencyKey_key" ON "JournalEntry"("idempotencyKey");
