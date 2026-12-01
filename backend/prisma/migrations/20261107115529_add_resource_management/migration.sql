-- CreateEnum
CREATE TYPE "ResourceCategory" AS ENUM ('LABOUR', 'EQUIPMENT', 'TEAM', 'SUPERVISOR', 'SPECIALIST_TRADE');

-- CreateEnum
CREATE TYPE "ResourceStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'MAINTENANCE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "UnavailabilityType" AS ENUM ('LEAVE', 'MAINTENANCE', 'DOWNTIME', 'OTHER');

-- CreateTable
CREATE TABLE "Equipment" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "type" TEXT,
    "make" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "registrationNo" TEXT,
    "capacity" TEXT,
    "unit" TEXT,
    "hourlyRateMinor" INTEGER,
    "dailyRateMinor" INTEGER,
    "status" "ResourceStatus" NOT NULL DEFAULT 'ACTIVE',
    "skills" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceCalendar" (
    "id" TEXT NOT NULL,
    "workerId" TEXT,
    "equipmentId" TEXT,
    "teamId" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "workingDays" INTEGER[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceHoliday" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceHoliday_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceCalendarException" (
    "id" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "isWorking" BOOLEAN NOT NULL,

    CONSTRAINT "ResourceCalendarException_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceUnavailability" (
    "id" TEXT NOT NULL,
    "workerId" TEXT,
    "equipmentId" TEXT,
    "teamId" TEXT,
    "type" "UnavailabilityType" NOT NULL DEFAULT 'OTHER',
    "title" TEXT NOT NULL,
    "description" TEXT,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "isAllDay" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceUnavailability_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResourceAllocation" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "programmeId" TEXT NOT NULL,
    "activityId" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "workerId" TEXT,
    "equipmentId" TEXT,
    "teamId" TEXT,
    "category" "ResourceCategory" NOT NULL,
    "status" "AllocationStatus" NOT NULL DEFAULT 'PLANNED',
    "plannedStartDate" TIMESTAMP(3) NOT NULL,
    "plannedFinishDate" TIMESTAMP(3),
    "actualStartDate" TIMESTAMP(3),
    "actualFinishDate" TIMESTAMP(3),
    "allocationUnits" DECIMAL(6,2),
    "allocationPercent" INTEGER,
    "plannedHours" DECIMAL(8,2),
    "plannedQuantity" DECIMAL(10,2),
    "role" TEXT,
    "responsibilities" TEXT,
    "costRateMinor" INTEGER,
    "costCurrency" TEXT DEFAULT 'TZS',
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResourceAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Team" (
    "id" TEXT NOT NULL,
    "contractorId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" "ResourceStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Team_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "workerId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "leftAt" TIMESTAMP(3),
    "isActive" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Equipment_contractorId_idx" ON "Equipment"("contractorId");
CREATE INDEX "Equipment_status_idx" ON "Equipment"("status");
CREATE INDEX "Equipment_category_idx" ON "Equipment"("category");

CREATE UNIQUE INDEX "ResourceCalendar_workerId_key" ON "ResourceCalendar"("workerId");
CREATE UNIQUE INDEX "ResourceCalendar_equipmentId_key" ON "ResourceCalendar"("equipmentId");
CREATE UNIQUE INDEX "ResourceCalendar_teamId_key" ON "ResourceCalendar"("teamId");
CREATE INDEX "ResourceCalendar_workerId_idx" ON "ResourceCalendar"("workerId");
CREATE INDEX "ResourceCalendar_equipmentId_idx" ON "ResourceCalendar"("equipmentId");
CREATE INDEX "ResourceCalendar_teamId_idx" ON "ResourceCalendar"("teamId");

CREATE INDEX "ResourceHoliday_calendarId_idx" ON "ResourceHoliday"("calendarId");
CREATE INDEX "ResourceCalendarException_calendarId_idx" ON "ResourceCalendarException"("calendarId");

CREATE INDEX "ResourceUnavailability_workerId_idx" ON "ResourceUnavailability"("workerId");
CREATE INDEX "ResourceUnavailability_equipmentId_idx" ON "ResourceUnavailability"("equipmentId");
CREATE INDEX "ResourceUnavailability_teamId_idx" ON "ResourceUnavailability"("teamId");
CREATE INDEX "ResourceUnavailability_startDate_endDate_idx" ON "ResourceUnavailability"("startDate", "endDate");

CREATE INDEX "ResourceAllocation_projectId_idx" ON "ResourceAllocation"("projectId");
CREATE INDEX "ResourceAllocation_programmeId_idx" ON "ResourceAllocation"("programmeId");
CREATE INDEX "ResourceAllocation_activityId_idx" ON "ResourceAllocation"("activityId");
CREATE INDEX "ResourceAllocation_workerId_idx" ON "ResourceAllocation"("workerId");
CREATE INDEX "ResourceAllocation_equipmentId_idx" ON "ResourceAllocation"("equipmentId");
CREATE INDEX "ResourceAllocation_teamId_idx" ON "ResourceAllocation"("teamId");
CREATE INDEX "ResourceAllocation_status_idx" ON "ResourceAllocation"("status");
CREATE INDEX "ResourceAllocation_plannedStartDate_plannedFinishDate_idx" ON "ResourceAllocation"("plannedStartDate", "plannedFinishDate");

CREATE INDEX "Team_contractorId_idx" ON "Team"("contractorId");
CREATE INDEX "Team_status_idx" ON "Team"("status");
CREATE INDEX "Team_name_idx" ON "Team"("name");

CREATE INDEX "TeamMember_teamId_idx" ON "TeamMember"("teamId");
CREATE INDEX "TeamMember_workerId_idx" ON "TeamMember"("workerId");
CREATE UNIQUE INDEX "TeamMember_teamId_workerId_key" ON "TeamMember"("teamId", "workerId");

-- AddForeignKey
ALTER TABLE "Equipment" ADD CONSTRAINT "Equipment_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ResourceCalendar" ADD CONSTRAINT "ResourceCalendar_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceCalendar" ADD CONSTRAINT "ResourceCalendar_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceCalendar" ADD CONSTRAINT "ResourceCalendar_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ResourceHoliday" ADD CONSTRAINT "ResourceHoliday_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ResourceCalendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceCalendarException" ADD CONSTRAINT "ResourceCalendarException_calendarId_fkey" FOREIGN KEY ("calendarId") REFERENCES "ResourceCalendar"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ResourceUnavailability" ADD CONSTRAINT "ResourceUnavailability_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceUnavailability" ADD CONSTRAINT "ResourceUnavailability_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceUnavailability" ADD CONSTRAINT "ResourceUnavailability_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_equipmentId_fkey" FOREIGN KEY ("equipmentId") REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_activityId_fkey" FOREIGN KEY ("activityId") REFERENCES "ProgrammeActivity"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "ProjectProgramme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Team" ADD CONSTRAINT "Team_contractorId_fkey" FOREIGN KEY ("contractorId") REFERENCES "Contractor"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "Team"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_workerId_fkey" FOREIGN KEY ("workerId") REFERENCES "Worker"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddCheckConstraint
ALTER TABLE "ResourceCalendar" ADD CONSTRAINT "ResourceCalendar_exactly_one_resource_chk" CHECK (
  (CASE WHEN "workerId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "equipmentId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "teamId" IS NOT NULL THEN 1 ELSE 0 END) = 1
);

ALTER TABLE "ResourceUnavailability" ADD CONSTRAINT "ResourceUnavailability_exactly_one_resource_chk" CHECK (
  (CASE WHEN "workerId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "equipmentId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "teamId" IS NOT NULL THEN 1 ELSE 0 END) = 1
);

ALTER TABLE "ResourceAllocation" ADD CONSTRAINT "ResourceAllocation_exactly_one_resource_chk" CHECK (
  (CASE WHEN "workerId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "equipmentId" IS NOT NULL THEN 1 ELSE 0 END +
   CASE WHEN "teamId" IS NOT NULL THEN 1 ELSE 0 END) = 1
);
