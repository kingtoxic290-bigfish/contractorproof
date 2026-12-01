-- Make CollectionEvent.collectionInstructionId nullable and change FK to SET NULL
-- This allows quarantine events for unknown provider references to be persisted
-- without a corresponding CollectionInstruction.

-- Drop the existing foreign key
ALTER TABLE "CollectionEvent" DROP CONSTRAINT "CollectionEvent_collectionInstructionId_fkey";

-- Make the column nullable
ALTER TABLE "CollectionEvent" ALTER COLUMN "collectionInstructionId" DROP NOT NULL;

-- Add the foreign key back with ON DELETE SET NULL
ALTER TABLE "CollectionEvent" ADD CONSTRAINT "CollectionEvent_collectionInstructionId_fkey"
  FOREIGN KEY ("collectionInstructionId") REFERENCES "CollectionInstruction"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;