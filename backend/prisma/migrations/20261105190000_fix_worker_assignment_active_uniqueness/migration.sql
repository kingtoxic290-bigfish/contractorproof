-- Fix WorkerAssignment active uniqueness: allow historical (isActive=false) rows
-- while preventing duplicate ACTIVE assignments per worker+project.
-- Replaces full unique constraint with partial unique index (PostgreSQL).

ALTER TABLE "WorkerAssignment" DROP CONSTRAINT IF EXISTS "WorkerAssignment_workerId_projectId_isActive_key";

CREATE UNIQUE INDEX IF NOT EXISTS "WorkerAssignment_worker_project_active_unique"
ON "WorkerAssignment" ("workerId", "projectId")
WHERE "isActive" = true;

-- Supporting lookup index (matches schema @@index; safe if Prisma also manages it later).
CREATE INDEX IF NOT EXISTS "WorkerAssignment_workerId_projectId_isActive_idx"
ON "WorkerAssignment" ("workerId", "projectId", "isActive");
