-- Reconcile Notification email tracking with working-tree schema.prisma (additive)
-- Adds emailSentAt, relaxes emailStatus to nullable (schema: EmailStatus?),
-- and indexes emailStatus. Runs after 20261126180000_add_emailstatus_enum so
-- emailStatus is already the EmailStatus enum.

ALTER TABLE "Notification" ADD COLUMN IF NOT EXISTS "emailSentAt" TIMESTAMP(3);

ALTER TABLE "Notification" ALTER COLUMN "emailStatus" DROP NOT NULL;

CREATE INDEX IF NOT EXISTS "Notification_emailStatus_idx" ON "Notification"("emailStatus");
