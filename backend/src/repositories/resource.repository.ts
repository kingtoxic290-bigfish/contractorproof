import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export const resourceRepository = {
  // --- Equipment ---
  async createEquipment(data: Prisma.EquipmentUncheckedCreateInput) {
    return prisma.equipment.create({ data });
  },
  async listEquipment(contractorId: string) {
    return prisma.equipment.findMany({ where: { contractorId }, orderBy: { createdAt: "asc" } });
  },
  async findEquipment(id: string) {
    return prisma.equipment.findUnique({ where: { id } });
  },
  async updateEquipment(id: string, data: Prisma.EquipmentUncheckedUpdateInput) {
    return prisma.equipment.update({ where: { id }, data });
  },

  // --- Teams ---
  async createTeam(data: Prisma.TeamUncheckedCreateInput) {
    return prisma.team.create({ data });
  },
  async listTeams(contractorId: string) {
    return prisma.team.findMany({ where: { contractorId }, include: { TeamMember: { include: { Worker: true } } }, orderBy: { createdAt: "asc" } });
  },
  async findTeam(id: string) {
    return prisma.team.findUnique({ where: { id }, include: { TeamMember: { include: { Worker: true } } } });
  },
  async addTeamMember(data: Prisma.TeamMemberUncheckedCreateInput) {
    return prisma.teamMember.create({ data });
  },
  async removeTeamMember(teamId: string, workerId: string) {
    return prisma.teamMember.delete({ where: { teamId_workerId: { teamId, workerId } } });
  },

  // --- Resource calendars ---
  async upsertResourceCalendar(resourceType: string, resourceId: string, data: any) {
    const where: any = {};
    if (resourceType === "WORKER") where.workerId = resourceId;
    else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
    else if (resourceType === "TEAM") where.teamId = resourceId;
    else throw new Error("INVALID_RESOURCE_TYPE");
    return prisma.resourceCalendar.upsert({
      where,
      create: { ...data, [resourceType === "WORKER" ? "workerId" : resourceType === "EQUIPMENT" ? "equipmentId" : "teamId"]: resourceId },
      update: { timezone: data.timezone, workingDays: data.workingDays, updatedAt: new Date() },
      include: { holidays: true, exceptions: true },
    } as any);
  },
  async findResourceCalendar(resourceType: string, resourceId: string) {
    const where: any = {};
    if (resourceType === "WORKER") where.workerId = resourceId;
    else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
    else if (resourceType === "TEAM") where.teamId = resourceId;
    else return null;
    return prisma.resourceCalendar.findUnique({ where, include: { holidays: true, exceptions: true } } as any);
  },
  async createResourceHoliday(data: Prisma.ResourceHolidayUncheckedCreateInput) {
    return prisma.resourceHoliday.create({ data });
  },
  async createResourceCalendarException(data: Prisma.ResourceCalendarExceptionUncheckedCreateInput) {
    return prisma.resourceCalendarException.create({ data });
  },

  // --- Resource unavailability ---
  async createResourceUnavailability(data: Prisma.ResourceUnavailabilityUncheckedCreateInput) {
    return prisma.resourceUnavailability.create({ data });
  },
  async listResourceUnavailability(resourceType: string, resourceId: string) {
    const where: any = {};
    if (resourceType === "WORKER") where.workerId = resourceId;
    else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
    else if (resourceType === "TEAM") where.teamId = resourceId;
    else return [];
    return prisma.resourceUnavailability.findMany({ where, orderBy: { startDate: "asc" } });
  },

  // --- Resource allocations ---
  async createResourceAllocation(data: Prisma.ResourceAllocationUncheckedCreateInput) {
    return prisma.resourceAllocation.create({ data });
  },
  async listResourceAllocations(projectId?: string, programmeId?: string, activityId?: string, resourceType?: string, resourceId?: string) {
    const where: any = {};
    if (projectId) where.projectId = projectId;
    if (programmeId) where.programmeId = programmeId;
    if (activityId) where.activityId = activityId;
    if (resourceType && resourceId) {
      if (resourceType === "WORKER") where.workerId = resourceId;
      else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
      else if (resourceType === "TEAM") where.teamId = resourceId;
    }
    return prisma.resourceAllocation.findMany({ where, include: { Worker: true, Equipment: true, Team: true }, orderBy: { plannedStartDate: "asc" } });
  },
  async findResourceAllocation(id: string) {
    return prisma.resourceAllocation.findUnique({ where: { id }, include: { Worker: true, Equipment: true, Team: true } });
  },
  async updateResourceAllocation(id: string, data: Prisma.ResourceAllocationUncheckedUpdateInput) {
    return prisma.resourceAllocation.update({ where: { id }, data });
  },
  async deleteResourceAllocation(id: string) {
    return prisma.resourceAllocation.delete({ where: { id } });
  },
  async listAllocationsForActivity(activityId: string) {
    return prisma.resourceAllocation.findMany({
      where: { activityId },
      include: { Worker: true, Equipment: true, Team: true },
      orderBy: { plannedStartDate: "asc" },
    });
  },
  async listAllocationsForResource(resourceType: string, resourceId: string) {
    const where: any = {};
    if (resourceType === "WORKER") where.workerId = resourceId;
    else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
    else if (resourceType === "TEAM") where.teamId = resourceId;
    else return [];
    return prisma.resourceAllocation.findMany({ where, include: { Worker: true, Equipment: true, Team: true }, orderBy: { plannedStartDate: "asc" } });
  },
  // Overlapping allocations for a resource within a date range
  async findOverlappingAllocations(resourceType: string, resourceId: string, startDate: Date, endDate: Date | null, excludeId?: string) {
    const where: any = {};
    if (resourceType === "WORKER") where.workerId = resourceId;
    else if (resourceType === "EQUIPMENT") where.equipmentId = resourceId;
    else if (resourceType === "TEAM") where.teamId = resourceId;
    else return [];
    if (excludeId) where.id = { not: excludeId };
    const rows = await prisma.resourceAllocation.findMany({
      where,
      include: { ProgrammeActivity: { select: { id: true, name: true, programmeId: true } } },
    });
    const start = startDate.getTime();
    const end = endDate ? endDate.getTime() : new Date("9999-12-31T00:00:00Z").getTime();
    return rows.filter((a: any) => {
      const aStart = new Date(a.plannedStartDate).getTime();
      const aEnd = a.plannedFinishDate ? new Date(a.plannedFinishDate).getTime() : new Date("9999-12-31T00:00:00Z").getTime();
      return aStart <= end && start <= aEnd;
    });
  },
  // Cost aggregation
  async allocationCostByActivity(programmeId: string) {
    return prisma.resourceAllocation.groupBy({
      by: ["activityId"],
      where: { programmeId },
      _sum: { plannedHours: true },
    } as any);
  },
  async allocationCostByResource(projectId: string) {
    return prisma.resourceAllocation.findMany({
      where: { projectId },
      include: { Worker: true, Equipment: true, Team: true },
    });
  },
};
