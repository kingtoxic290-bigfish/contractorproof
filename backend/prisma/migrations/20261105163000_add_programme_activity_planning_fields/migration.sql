-- AlterTable
ALTER TABLE "ProgrammeActivity" ADD COLUMN IF NOT EXISTS "description" TEXT;
ALTER TABLE "ProgrammeActivity" ADD COLUMN IF NOT EXISTS "responsibleLabel" TEXT;
ALTER TABLE "ProgrammeActivity" ADD COLUMN IF NOT EXISTS "responsibleWorkerId" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "ProgrammeActivity_responsibleWorkerId_idx" ON "ProgrammeActivity"("responsibleWorkerId");

-- AddForeignKey (additive; uses Worker table if present)
DO $$ BEGIN
  ALTER TABLE "ProgrammeActivity" ADD CONSTRAINT "ProgrammeActivity_responsibleWorkerId_fkey" FOREIGN KEY ("responsibleWorkerId") REFERENCES "Worker"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null; WHEN undefined_table THEN null; END $$;
