-- Add EmailStatus enum type and migrate Notification.emailStatus from TEXT to enum
ALTER TABLE "Notification" ALTER COLUMN "emailStatus" DROP DEFAULT;

CREATE TYPE "EmailStatus" AS ENUM ('NOT_APPLICABLE', 'PENDING', 'SENT', 'FAILED');

ALTER TABLE "Notification" ALTER COLUMN "emailStatus" TYPE "EmailStatus" USING "emailStatus"::"EmailStatus";

ALTER TABLE "Notification" ALTER COLUMN "emailStatus" SET DEFAULT 'NOT_APPLICABLE';
