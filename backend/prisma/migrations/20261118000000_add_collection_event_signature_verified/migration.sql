-- AddCollectionEventSignatureVerified
-- Adds a non-null boolean flag to CollectionEvent recording whether the
-- provider webhook signature was cryptographically verified before the event
-- was persisted. Historical events default to false: the existing persistence
-- model did not record signature verification, so we do not retroactively
-- claim verification for events created before this flag existed.

ALTER TABLE "CollectionEvent" ADD COLUMN IF NOT EXISTS "signatureVerified" BOOLEAN NOT NULL DEFAULT false;
