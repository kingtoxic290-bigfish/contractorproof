import { ApiError } from "../http/errors";
import { resourceRepository } from "../repositories/resource.repository";
import { contractorRepository } from "../repositories/contractor.repository";
import { prisma } from "../repositories/prisma";
import { assertCanWriteProject, assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";
import { programmeRepository } from "./programme/programme.repository";

function requireOwnsContractor(actor: PublicUser, contractorId: string) {
  if (actor.role === "ADMIN") return;
  if (actor.role === "CONTRACTOR") {
    const c = actor as any;
    if (c.contractorId && String(c.contractorId) === String(contractorId)) return;
  }
  throw new ApiError(403, "FORBIDDEN", "contractor ownership required");
}

function parseDate(value: any, field: string): Date {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d.getTime())) throw new ApiError(400, "INVALID_DATE", `invalid ${field}`);
  return d;
}

function roundMinor(value: number): number {
  return Math.round(value * 100) / 100;
}

function resourceUnits(a: any): number {
  if (a.allocationUnits != null) return Number(a.allocationUnits);
  if (a.allocationPercent != null) return Number(a.allocationPercent) / 100;
  return 1;
}

function resourceOwnerId(a: any): string | null {
  if (a.workerId) return a.workerId;
  if (a.equipmentId) return a.equipmentId;
  if (a.teamId) return a.teamId;
  return null;
}

function resourceTypeKey(rType: string): "workerId" | "equipmentId" | "teamId" {
  if (rType === "WORKER") return "workerId";
  if (rType === "EQUIPMENT") return "equipmentId";
  if (rType === "TEAM") return "teamId";
  throw new ApiError(400, "INVALID_RESOURCE_TYPE", "resourceType must be WORKER, EQUIPMENT, or TEAM");
}

function workingDaysInRange(start: Date, end: Date, workingDays: number[], holidays: Set<string>, exceptions: Map<string, boolean>): number {
  let count = 0;
  const cur = new Date(start);
  cur.setUTCHours(0, 0, 0, 0);
  const endDay = new Date(end);
  endDay.setUTCHours(0, 0, 0, 0);
  while (cur <= endDay) {
    const day = cur.getUTCDay();
    const iso = cur.toISOString().slice(0, 10);
    const exc = exceptions.get(iso);
    const isWorking = exc !== undefined ? exc : workingDays.includes(day);
    if (isWorking && !holidays.has(iso)) count++;
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return count;
}

export const resourceService = {
  // =========================================================================
  // Resource register
  // =========================================================================

  async createEquipment(actor: PublicUser, contractorId: string, input: any) {
    requireOwnsContractor(actor, contractorId);
    if (actor.role === "CONTRACTOR") {
      const c = await contractorRepository.getContractorById(contractorId);
      if (!c || String(c.userId) !== String(actor.id)) throw new ApiError(403, "FORBIDDEN", "not your contractor");
    }
    return resourceRepository.createEquipment({
      contractorId,
      name: input.name?.trim() || "",
      category: input.category || null,
      type: input.type || null,
      make: input.make || null,
      model: input.model || null,
      serialNumber: input.serialNumber || null,
      registrationNo: input.registrationNo || null,
      capacity: input.capacity || null,
      unit: input.unit || null,
      hourlyRateMinor: input.hourlyRateMinor == null ? null : Number(input.hourlyRateMinor),
      dailyRateMinor: input.dailyRateMinor == null ? null : Number(input.dailyRateMinor),
      status: "ACTIVE",
      skills: Array.isArray(input.skills) ? input.skills : [],
    } as any);
  },

  async listEquipment(actor: PublicUser, contractorId: string) {
    requireOwnsContractor(actor, contractorId);
    return resourceRepository.listEquipment(contractorId);
  },

  async createTeam(actor: PublicUser, contractorId: string, input: any) {
    requireOwnsContractor(actor, contractorId);
    if (actor.role === "CONTRACTOR") {
      const c = await contractorRepository.getContractorById(contractorId);
      if (!c || String(c.userId) !== String(actor.id)) throw new ApiError(403, "FORBIDDEN", "not your contractor");
    }
    const memberIds = Array.isArray(input.memberIds) ? input.memberIds : [];
    return prisma.$transaction(async (tx: any) => {
      const team = await tx.team.create({
        data: { contractorId, name: input.name?.trim() || "", description: input.description || null, status: "ACTIVE" },
      });
      for (const wid of memberIds) {
        await tx.teamMember.create({ data: { teamId: team.id, workerId: wid } });
      }
      return tx.team.findUnique({ where: { id: team.id }, include: { members: { include: { Worker: true } } } });
    });
  },

  async listTeams(actor: PublicUser, contractorId: string) {
    requireOwnsContractor(actor, contractorId);
    return resourceRepository.listTeams(contractorId);
  },

  async addTeamMember(actor: PublicUser, teamId: string, workerId: string) {
    const team = await resourceRepository.findTeam(teamId);
    if (!team) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
    requireOwnsContractor(actor, String(team.contractorId));
    const worker = await prisma.worker.findUnique({ where: { id: workerId } });
    if (!worker || String(worker.contractorId) !== String(team.contractorId)) throw new ApiError(404, "WORKER_NOT_FOUND", "worker not found or not in contractor");
    return resourceRepository.addTeamMember({ teamId, workerId } as any);
  },

  async removeTeamMember(actor: PublicUser, teamId: string, workerId: string) {
    const team = await resourceRepository.findTeam(teamId);
    if (!team) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
    requireOwnsContractor(actor, String(team.contractorId));
    return resourceRepository.removeTeamMember(teamId, workerId);
  },

  // =========================================================================
  // Activity resource allocation
  // =========================================================================

  async allocateResource(actor: PublicUser, projectId: string, input: any) {
    if (actor.role !== "ADMIN") await assertCanWriteProject(actor, projectId);
    else { const p = await prisma.project.findUnique({ where: { id: projectId } }); if (!p) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found"); }

    const programme: any = await programmeRepository.findProgrammeByProject(projectId);
    if (!programme) throw new ApiError(404, "PROGRAMME_NOT_FOUND", "programme not found for project");

    const project: any = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    const projectContractorId = project.contractorId;

    const activity: any = await prisma.programmeActivity.findUnique({ where: { id: input.activityId } });
    if (!activity || String(activity.programmeId) !== String(programme.id)) throw new ApiError(404, "ACTIVITY_NOT_FOUND", "activity not found in programme");

    const plannedStart = parseDate(input.plannedStartDate, "plannedStartDate");
    const plannedFinish = input.plannedFinishDate ? parseDate(input.plannedFinishDate, "plannedFinishDate") : null;
    if (plannedFinish && plannedFinish < plannedStart) throw new ApiError(400, "INVALID_DATE_RANGE", "finish cannot be before start");

    const allocationUnits = input.allocationUnits == null ? null : Number(input.allocationUnits);
    const allocationPercent = input.allocationPercent == null ? null : Number(input.allocationPercent);
    if (allocationUnits != null && (allocationUnits < 0 || allocationUnits > 10)) throw new ApiError(400, "INVALID_UNITS", "allocationUnits must be between 0 and 10");
    if (allocationPercent != null && (allocationPercent < 1 || allocationPercent > 100)) throw new ApiError(400, "INVALID_PERCENT", "allocationPercent must be between 1 and 100");

    const plannedHours = input.plannedHours == null ? null : Number(input.plannedHours);
    const plannedQuantity = input.plannedQuantity == null ? null : Number(input.plannedQuantity);

    const rType = input.resourceType;
    const fkField = resourceTypeKey(rType);
    const resourceId = input[fkField] || input.resourceId;

    // Verify resource exists and belongs to the project's contractor
    if (rType === "WORKER") {
      const w = await prisma.worker.findUnique({ where: { id: resourceId } });
      if (!w || String(w.contractorId) !== String(projectContractorId)) throw new ApiError(403, "FORBIDDEN", "worker not available to this contractor");
      if (String(w.status) !== "ACTIVE") throw new ApiError(409, "RESOURCE_INACTIVE", "worker is not active");
    } else if (rType === "EQUIPMENT") {
      const e = await prisma.equipment.findUnique({ where: { id: resourceId } });
      if (!e || String(e.contractorId) !== String(projectContractorId)) throw new ApiError(403, "FORBIDDEN", "equipment not available to this contractor");
      if (String(e.status) !== "ACTIVE") throw new ApiError(409, "RESOURCE_INACTIVE", "equipment is not active");
    } else if (rType === "TEAM") {
      const t = await resourceRepository.findTeam(resourceId);
      if (!t || String(t.contractorId) !== String(projectContractorId)) throw new ApiError(403, "FORBIDDEN", "team not available to this contractor");
      if (String(t.status) !== "ACTIVE") throw new ApiError(409, "RESOURCE_INACTIVE", "team is not active");
    } else {
      throw new ApiError(400, "INVALID_RESOURCE_TYPE", "resourceType must be WORKER, EQUIPMENT, or TEAM");
    }

    const data: any = {
      projectId,
      programmeId: programme.id,
      activityId: input.activityId,
      resourceType: rType,
      [fkField]: resourceId,
      category: input.category || "LABOUR",
      status: input.status || "PLANNED",
      plannedStartDate: plannedStart,
      plannedFinishDate: plannedFinish || null,
      allocationUnits,
      allocationPercent,
      plannedHours,
      plannedQuantity,
      role: input.role || null,
      responsibilities: input.responsibilities || null,
      costRateMinor: input.costRateMinor == null ? null : Number(input.costRateMinor),
      costCurrency: input.costCurrency || "TZS",
      createdBy: actor.id,
    };
    return resourceRepository.createResourceAllocation(data);
  },

  async listAllocationsForActivity(actor: PublicUser, activityId: string) {
    const activity = await prisma.programmeActivity.findUnique({ where: { id: activityId }, include: { ProjectProgramme: { include: { Project: true } } } });
    if (!activity) throw new ApiError(404, "ACTIVITY_NOT_FOUND", "activity not found");
    if (actor.role !== "ADMIN") {
      const proj = activity.ProjectProgramme.Project;
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(proj.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "contractor ownership required");
      }
      if (actor.role === "CLIENT" && String(proj.clientId) !== String(actor.id)) throw new ApiError(403, "FORBIDDEN", "client ownership required");
    }
    return resourceRepository.listAllocationsForActivity(activityId);
  },

  async listAllocationsForResource(actor: PublicUser, resourceType: string, resourceId: string) {
    if (!["WORKER", "EQUIPMENT", "TEAM"].includes(resourceType)) throw new ApiError(400, "INVALID_RESOURCE_TYPE", "invalid resourceType");
    if (resourceType === "WORKER") {
      const w = await prisma.worker.findUnique({ where: { id: resourceId } });
      if (!w) throw new ApiError(404, "WORKER_NOT_FOUND", "worker not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(w.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "worker not owned by your contractor");
      }
    } else if (resourceType === "EQUIPMENT") {
      const e = await prisma.equipment.findUnique({ where: { id: resourceId } });
      if (!e) throw new ApiError(404, "EQUIPMENT_NOT_FOUND", "equipment not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(e.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "equipment not owned by your contractor");
      }
    } else {
      const t = await resourceRepository.findTeam(resourceId);
      if (!t) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(t.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "team not owned by your contractor");
      }
    }
    return resourceRepository.listAllocationsForResource(resourceType, resourceId);
  },

  async updateResourceAllocation(actor: PublicUser, allocationId: string, input: any) {
    const alloc = await resourceRepository.findResourceAllocation(allocationId);
    if (!alloc) throw new ApiError(404, "ALLOCATION_NOT_FOUND", "allocation not found");
    if (actor.role !== "ADMIN") await assertCanWriteProject(actor, String(alloc.projectId));

    const data: any = {};
    if (input.status) data.status = input.status;
    if (input.plannedStartDate !== undefined) data.plannedStartDate = parseDate(input.plannedStartDate, "plannedStartDate");
    if (input.plannedFinishDate !== undefined) data.plannedFinishDate = input.plannedFinishDate ? parseDate(input.plannedFinishDate, "plannedFinishDate") : null;
    if (input.allocationUnits !== undefined) data.allocationUnits = Number(input.allocationUnits);
    if (input.allocationPercent !== undefined) data.allocationPercent = Number(input.allocationPercent);
    if (input.plannedHours !== undefined) data.plannedHours = Number(input.plannedHours);
    if (input.plannedQuantity !== undefined) data.plannedQuantity = Number(input.plannedQuantity);
    if (input.role !== undefined) data.role = input.role;
    if (input.responsibilities !== undefined) data.responsibilities = input.responsibilities;
    if (input.costRateMinor !== undefined) data.costRateMinor = Number(input.costRateMinor);
    return resourceRepository.updateResourceAllocation(allocationId, data);
  },

  async removeResourceAllocation(actor: PublicUser, allocationId: string) {
    const alloc = await resourceRepository.findResourceAllocation(allocationId);
    if (!alloc) throw new ApiError(404, "ALLOCATION_NOT_FOUND", "allocation not found");
    if (actor.role !== "ADMIN") await assertCanWriteProject(actor, String(alloc.projectId));
    return resourceRepository.deleteResourceAllocation(allocationId);
  },

  // =========================================================================
  // Resource availability
  // =========================================================================

  async getResourceAvailability(actor: PublicUser, resourceType: string, resourceId: string, startDate: string, endDate: string) {
    if (!["WORKER", "EQUIPMENT", "TEAM"].includes(resourceType)) throw new ApiError(400, "INVALID_RESOURCE_TYPE", "invalid resourceType");
    const start = parseDate(startDate, "startDate");
    const end = parseDate(endDate, "endDate");
    if (end < start) throw new ApiError(400, "INVALID_DATE_RANGE", "end cannot be before start");

    if (resourceType === "WORKER") {
      const w = await prisma.worker.findUnique({ where: { id: resourceId } });
      if (!w) throw new ApiError(404, "WORKER_NOT_FOUND", "worker not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(w.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "worker not owned by your contractor");
      }
    } else if (resourceType === "EQUIPMENT") {
      const e = await prisma.equipment.findUnique({ where: { id: resourceId } });
      if (!e) throw new ApiError(404, "EQUIPMENT_NOT_FOUND", "equipment not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(e.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "equipment not owned by your contractor");
      }
    } else {
      const t = await resourceRepository.findTeam(resourceId);
      if (!t) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(t.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "team not owned by your contractor");
      }
    }

    const cal: any = await resourceRepository.findResourceCalendar(resourceType, resourceId);
    const workingDays = cal?.workingDays?.length ? cal.workingDays : [1, 2, 3, 4, 5];
    const holidays = new Set<string>((cal?.holidays || []).map((h: any) => new Date(h.date).toISOString().slice(0, 10)));
    const exceptions = new Map<string, boolean>((cal?.exceptions || []).map((e: any) => [new Date(e.date).toISOString().slice(0, 10), e.isWorking]));

    const totalWorkingDays = workingDaysInRange(start, end, workingDays, holidays, exceptions);

    const unavailability = await resourceRepository.listResourceUnavailability(resourceType, resourceId);
    let unavailableDays = 0;
    for (const u of unavailability) {
      const uStart = new Date(u.startDate);
      uStart.setUTCHours(0, 0, 0, 0);
      const uEnd = u.endDate ? new Date(u.endDate) : uStart;
      uEnd.setUTCHours(0, 0, 0, 0);
      const overlapStart = uStart > start ? uStart : start;
      const overlapEnd = uEnd < end ? uEnd : end;
      if (overlapStart <= overlapEnd) {
        unavailableDays += workingDaysInRange(overlapStart, overlapEnd, workingDays, holidays, exceptions);
      }
    }

    const allocations = await resourceRepository.listAllocationsForResource(resourceType, resourceId);
    let allocatedUnits = 0;
    for (const a of allocations) {
      const aStart = new Date(a.plannedStartDate);
      aStart.setUTCHours(0, 0, 0, 0);
      const aEnd = a.plannedFinishDate ? new Date(a.plannedFinishDate) : aStart;
      aEnd.setUTCHours(0, 0, 0, 0);
      const overlapStart = aStart > start ? aStart : start;
      const overlapEnd = aEnd < end ? aEnd : end;
      if (overlapStart <= overlapEnd) {
        const units = resourceUnits(a);
        const days = workingDaysInRange(overlapStart, overlapEnd, workingDays, holidays, exceptions);
        allocatedUnits += units * days;
      }
    }

    const availableUnits = Math.max(0, totalWorkingDays - allocatedUnits - unavailableDays);
    const utilizationPercent = totalWorkingDays > 0 ? Math.min(100, Math.round(((allocatedUnits + unavailableDays) / totalWorkingDays) * 100)) : 0;

    return {
      resourceType,
      resourceId,
      startDate: start.toISOString().slice(0, 10),
      endDate: end.toISOString().slice(0, 10),
      totalWorkingDays,
      unavailableDays,
      allocatedUnits: roundMinor(allocatedUnits),
      availableUnits: roundMinor(availableUnits),
      utilizationPercent,
      workingDays,
      holidays: Array.from(holidays),
      allocations: allocations.filter((a: any) => {
        const aStart = new Date(a.plannedStartDate);
        const aEnd = a.plannedFinishDate ? new Date(a.plannedFinishDate) : aStart;
        return aStart <= end && aStart >= start;
      }),
    };
  },

  async setResourceCalendar(actor: PublicUser, resourceType: string, resourceId: string, input: any) {
    if (!["WORKER", "EQUIPMENT", "TEAM"].includes(resourceType)) throw new ApiError(400, "INVALID_RESOURCE_TYPE", "invalid resourceType");
    if (resourceType === "WORKER") {
      const w = await prisma.worker.findUnique({ where: { id: resourceId } });
      if (!w) throw new ApiError(404, "WORKER_NOT_FOUND", "worker not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(w.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "worker not owned by your contractor");
      }
    } else if (resourceType === "EQUIPMENT") {
      const e = await prisma.equipment.findUnique({ where: { id: resourceId } });
      if (!e) throw new ApiError(404, "EQUIPMENT_NOT_FOUND", "equipment not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(e.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "equipment not owned by your contractor");
      }
    } else {
      const t = await resourceRepository.findTeam(resourceId);
      if (!t) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(t.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "team not owned by your contractor");
      }
    }
    const workingDays = Array.isArray(input.workingDays) ? input.workingDays : [1, 2, 3, 4, 5];
    return resourceRepository.upsertResourceCalendar(resourceType, resourceId, { timezone: input.timezone || "UTC", workingDays });
  },

  async createResourceUnavailability(actor: PublicUser, resourceType: string, resourceId: string, input: any) {
    if (!["WORKER", "EQUIPMENT", "TEAM"].includes(resourceType)) throw new ApiError(400, "INVALID_RESOURCE_TYPE", "invalid resourceType");
    if (resourceType === "WORKER") {
      const w = await prisma.worker.findUnique({ where: { id: resourceId } });
      if (!w) throw new ApiError(404, "WORKER_NOT_FOUND", "worker not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(w.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "worker not owned by your contractor");
      }
    } else if (resourceType === "EQUIPMENT") {
      const e = await prisma.equipment.findUnique({ where: { id: resourceId } });
      if (!e) throw new ApiError(404, "EQUIPMENT_NOT_FOUND", "equipment not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(e.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "equipment not owned by your contractor");
      }
    } else {
      const t = await resourceRepository.findTeam(resourceId);
      if (!t) throw new ApiError(404, "TEAM_NOT_FOUND", "team not found");
      if (actor.role === "CONTRACTOR") {
        const own = await contractorRepository.getContractorByUserId(actor.id);
        if (!own || String(t.contractorId) !== String(own.id)) throw new ApiError(403, "FORBIDDEN", "team not owned by your contractor");
      }
    }
    const start = parseDate(input.startDate, "startDate");
    const end = input.endDate ? parseDate(input.endDate, "endDate") : null;
    if (end && end < start) throw new ApiError(400, "INVALID_DATE_RANGE", "end cannot be before start");
    const fkField = resourceTypeKey(resourceType);
    return resourceRepository.createResourceUnavailability({
      resourceType,
      [fkField]: resourceId,
      type: input.type || "OTHER",
      title: input.title?.trim() || "Unavailability",
      description: input.description || null,
      startDate: start,
      endDate: end || null,
      isAllDay: input.isAllDay !== false,
      createdBy: actor.id,
    } as any);
  },

  // =========================================================================
  // Over-allocation detection
  // =========================================================================

  async detectOverAllocations(actor: PublicUser, projectId: string, startDate?: string, endDate?: string) {
    if (actor.role !== "ADMIN") await assertCanReadProject(actor, projectId);
    const start = startDate ? parseDate(startDate, "startDate") : new Date("2000-01-01");
    const end = endDate ? parseDate(endDate, "endDate") : new Date("9999-12-31");

    const allocations = await resourceRepository.listResourceAllocations(projectId);
    // Build per-resource demand maps, expanding teams to their members
    const workerDemand = new Map<string, any[]>();   // workerId -> allocations
    const equipmentDemand = new Map<string, any[]>(); // equipmentId -> allocations
    const teamDemand = new Map<string, any[]>();      // teamId -> allocations

    for (const a of allocations) {
      if (a.workerId) {
        if (!workerDemand.has(a.workerId)) workerDemand.set(a.workerId, []);
        workerDemand.get(a.workerId)!.push(a);
      }
      if (a.equipmentId) {
        if (!equipmentDemand.has(a.equipmentId)) equipmentDemand.set(a.equipmentId, []);
        equipmentDemand.get(a.equipmentId)!.push(a);
      }
      if (a.teamId) {
        if (!teamDemand.has(a.teamId)) teamDemand.set(a.teamId, []);
        teamDemand.get(a.teamId)!.push(a);
      }
    }

    const conflicts: any[] = [];
    const checkedResources = new Set<string>();

    // Helper: check all allocations touching a given worker (direct + via teams)
    async function checkWorkerDemand(workerId: string) {
      if (checkedResources.has(`WORKER:${workerId}`)) return;
      checkedResources.add(`WORKER:${workerId}`);

      const w = await prisma.worker.findUnique({ where: { id: workerId } });
      if (!w) return;

      // Collect all allocation objects that affect this worker:
      // 1. Direct worker allocations
      // 2. Team allocations where this worker is a member
      const direct = workerDemand.get(workerId) || [];
      const teamIds = new Set<string>();
      for (const [tid, tAllocs] of teamDemand) {
        const team = await resourceRepository.findTeam(tid);
        if (team && team.TeamMember && team.TeamMember.some((m: any) => String(m.workerId) === String(workerId) && String(m.isActive) !== "false")) {
          teamIds.add(tid);
          for (const ta of tAllocs) direct.push(ta);
        }
      }

      const cal: any = await resourceRepository.findResourceCalendar("WORKER", workerId);
      const workingDays = cal?.workingDays?.length ? cal.workingDays : [1, 2, 3, 4, 5];
      const holidays = new Set<string>((cal?.holidays || []).map((h: any) => new Date(h.date).toISOString().slice(0, 10)));
      const exceptions = new Map<string, boolean>((cal?.exceptions || []).map((e: any) => [new Date(e.date).toISOString().slice(0, 10), e.isWorking]));

      // Pairwise overlap check among all allocations touching this worker
      for (let i = 0; i < direct.length; i++) {
        for (let j = i + 1; j < direct.length; j++) {
          const a = direct[i]; const b = direct[j];
          if (a.id === b.id) continue;
          const aStart = new Date(a.plannedStartDate); const aEnd = a.plannedFinishDate ? new Date(a.plannedFinishDate) : aStart;
          const bStart = new Date(b.plannedStartDate); const bEnd = b.plannedFinishDate ? new Date(b.plannedFinishDate) : bStart;
          const overlapStart = aStart > bStart ? aStart : bStart;
          const overlapEnd = aEnd < bEnd ? aEnd : bEnd;
          if (overlapStart > overlapEnd) continue;
          const overlapDays = workingDaysInRange(overlapStart, overlapEnd, workingDays, holidays, exceptions);
          if (overlapDays === 0) continue;
          const aUnits = resourceUnits(a);
          const bUnits = resourceUnits(b);
          const combined = aUnits + bUnits;
          if (combined > 1.0) {
            conflicts.push({
              type: "OVER_ALLOCATION",
              severity: combined >= 2.0 ? "critical" : "warning",
              resourceType: "WORKER",
              resourceId: workerId,
              overlapStart: overlapStart.toISOString().slice(0, 10),
              overlapEnd: overlapEnd.toISOString().slice(0, 10),
              overlapDays,
              combinedUnits: roundMinor(combined),
              capacityUnits: 1.0,
              excessUnits: roundMinor(combined - 1.0),
              activities: [
                { allocationId: a.id, activityId: a.activityId, activityName: (a as any).ProgrammeActivity?.name, units: roundMinor(aUnits), status: a.status, via: a.workerId === workerId ? "direct" : "team" },
                { allocationId: b.id, activityId: b.activityId, activityName: (b as any).ProgrammeActivity?.name, units: roundMinor(bUnits), status: b.status, via: b.workerId === workerId ? "direct" : "team" },
              ],
            });
          }
        }
      }
    }

    // Check each worker (direct + team membership)
    for (const workerId of workerDemand.keys()) {
      await checkWorkerDemand(workerId);
    }
    // Also check workers who are team members but may not have direct allocations
    for (const [tid, tAllocs] of teamDemand) {
      const team = await resourceRepository.findTeam(tid);
      if (team && team.TeamMember) {
        for (const m of team.TeamMember) {
          if (String(m.isActive) !== "false") {
            await checkWorkerDemand(m.workerId);
          }
        }
      }
    }

    // Check equipment double-booking
    for (const [equipmentId, allocs] of equipmentDemand) {
      if (checkedResources.has(`EQUIPMENT:${equipmentId}`)) continue;
      checkedResources.add(`EQUIPMENT:${equipmentId}`);
      const e = await prisma.equipment.findUnique({ where: { id: equipmentId } });
      if (!e) continue;
      const cal: any = await resourceRepository.findResourceCalendar("EQUIPMENT", equipmentId);
      const workingDays = cal?.workingDays?.length ? cal.workingDays : [1, 2, 3, 4, 5];
      const holidays = new Set<string>((cal?.holidays || []).map((h: any) => new Date(h.date).toISOString().slice(0, 10)));
      const exceptions = new Map<string, boolean>((cal?.exceptions || []).map((e: any) => [new Date(e.date).toISOString().slice(0, 10), e.isWorking]));

      for (let i = 0; i < allocs.length; i++) {
        for (let j = i + 1; j < allocs.length; j++) {
          const a = allocs[i]; const b = allocs[j];
          if (a.id === b.id) continue;
          const aStart = new Date(a.plannedStartDate); const aEnd = a.plannedFinishDate ? new Date(a.plannedFinishDate) : aStart;
          const bStart = new Date(b.plannedStartDate); const bEnd = b.plannedFinishDate ? new Date(b.plannedFinishDate) : bStart;
          const overlapStart = aStart > bStart ? aStart : bStart;
          const overlapEnd = aEnd < bEnd ? aEnd : bEnd;
          if (overlapStart > overlapEnd) continue;
          const overlapDays = workingDaysInRange(overlapStart, overlapEnd, workingDays, holidays, exceptions);
          if (overlapDays === 0) continue;
          const aUnits = resourceUnits(a);
          const bUnits = resourceUnits(b);
          const combined = aUnits + bUnits;
          if (combined > 1.0) {
            conflicts.push({
              type: "OVER_ALLOCATION",
              severity: combined >= 2.0 ? "critical" : "warning",
              resourceType: "EQUIPMENT",
              resourceId: equipmentId,
              overlapStart: overlapStart.toISOString().slice(0, 10),
              overlapEnd: overlapEnd.toISOString().slice(0, 10),
              overlapDays,
              combinedUnits: roundMinor(combined),
              capacityUnits: 1.0,
              excessUnits: roundMinor(combined - 1.0),
              activities: [
                { allocationId: a.id, activityId: a.activityId, activityName: (a as any).ProgrammeActivity?.name, units: roundMinor(aUnits), status: a.status },
                { allocationId: b.id, activityId: b.activityId, activityName: (b as any).ProgrammeActivity?.name, units: roundMinor(bUnits), status: b.status },
              ],
            });
          }
        }
      }
    }

    return { projectId, conflicts, checkedRange: { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) } };
  },

  async getResourceShortages(actor: PublicUser, projectId: string) {
    if (actor.role !== "ADMIN") await assertCanReadProject(actor, projectId);
    const allocations = await resourceRepository.listResourceAllocations(projectId);
    const programme = await prisma.projectProgramme.findUnique({ where: { projectId } });
    if (!programme) throw new ApiError(404, "PROGRAMME_NOT_FOUND", "programme not found");

    const activities = await prisma.programmeActivity.findMany({ where: { programmeId: programme.id } });
    const shortages: any[] = [];

    for (const act of activities) {
      const actAllocs = allocations.filter((a: any) => String(a.activityId) === String(act.id) && a.status === "ACTIVE");
      if (!act.isMilestone && act.durationDays > 0 && actAllocs.length === 0) {
        shortages.push({
          activityId: act.id,
          activityName: act.name,
          type: "NO_RESOURCE_ASSIGNED",
          severity: "warning",
          durationDays: act.durationDays,
        });
      }
    }

    return { projectId, shortages };
  },

  // =========================================================================
  // Resource costing
  // =========================================================================

  async calculateResourceCosts(actor: PublicUser, projectId: string) {
    if (actor.role !== "ADMIN") await assertCanReadProject(actor, projectId);
    const allocations = await resourceRepository.listResourceAllocations(projectId);
    const byActivity = new Map<string, any[]>();
    const byResource = new Map<string, any>();
    let projectTotalMinor = 0;

    for (const a of allocations) {
      const rate = Number(a.costRateMinor ?? 0);
      const hours = Number(a.plannedHours ?? 0);
      const costMinor = roundMinor(rate * hours);
      projectTotalMinor += costMinor;
      const entry = { ...a, costMinor };

      if (!byActivity.has(String(a.activityId))) byActivity.set(String(a.activityId), []);
      byActivity.get(String(a.activityId))!.push(entry);

      const rId = resourceOwnerId(a) || a.id;
      if (!byResource.has(rId)) byResource.set(rId, { resourceType: a.resourceType, resourceId: rId, totalCostMinor: 0, allocationCount: 0, allocations: [] });
      const rEntry = byResource.get(rId)!;
      rEntry.totalCostMinor += costMinor;
      rEntry.allocationCount += 1;
      rEntry.allocations.push(entry);
    }

    const costByActivity = Array.from(byActivity.entries()).map(([activityId, allocs]) => ({
      activityId,
      totalCostMinor: allocs.reduce((s: number, a: any) => s + a.costMinor, 0),
      allocationCount: allocs.length,
    }));

    const costByResource = Array.from(byResource.values()).map((r: any) => ({
      resourceType: r.resourceType,
      resourceId: r.resourceId,
      totalCostMinor: r.totalCostMinor,
      allocationCount: r.allocationCount,
    }));

    return {
      projectId,
      totalPlannedCostMinor: projectTotalMinor,
      totalPlannedCostCurrency: "TZS",
      costByActivity,
      costByResource,
      note: "Contractor-private cost rates; not client-approved financial information. Rates are estimates, not contract amounts. Team costing sums allocations at team level; worker-level breakdown requires team membership expansion.",
    };
  },

  // =========================================================================
  // Resource levelling (identification only — no automatic changes)
  // =========================================================================

  async identifyLevelingConflicts(actor: PublicUser, projectId: string) {
    if (actor.role !== "ADMIN") await assertCanReadProject(actor, projectId);
    const overAlloc = await this.detectOverAllocations(actor, projectId);
    const shortages = await this.getResourceShortages(actor, projectId);

    const suggestions: any[] = [];
    for (const conflict of overAlloc.conflicts) {
      suggestions.push({
        type: "REASSIGN_RESOURCE",
        conflictId: conflict.activities.map((a: any) => a.allocationId),
        message: `Resource ${conflict.resourceType} ${conflict.resourceId} is over-allocated by ${conflict.excessUnits.toFixed(2)} units during ${conflict.overlapStart} to ${conflict.overlapEnd}. Consider reassigning activity "${conflict.activities[1]?.activityName}" to an alternative resource or adjusting dates.`,
        affectsApprovedSchedule: false,
        requiresRevisionWorkflow: true,
      });
    }

    return {
      projectId,
      overAllocations: overAlloc.conflicts,
      shortages: shortages.shortages,
      suggestions,
      safeguard: "Resource allocation does not modify approved schedule dates, dependencies, baselines, or milestones automatically. All allocation changes are advisory only and require the existing revision workflow to affect the approved schedule.",
    };
  },

  // =========================================================================
  // Resource loading for visualization
  // =========================================================================

  async getResourceLoading(actor: PublicUser, projectId: string, groupBy: "day" | "week" | "month" = "day") {
    if (actor.role !== "ADMIN") await assertCanReadProject(actor, projectId);
    const allocations = await resourceRepository.listResourceAllocations(projectId);
    const buckets: any[] = [];
    for (const a of allocations) {
      const start = new Date(a.plannedStartDate);
      start.setUTCHours(0, 0, 0, 0);
      const end = a.plannedFinishDate ? new Date(a.plannedFinishDate) : start;
      end.setUTCHours(0, 0, 0, 0);
      const units = resourceUnits(a);
      let cur = new Date(start);
      while (cur <= end) {
        const iso = cur.toISOString().slice(0, 10);
        buckets.push({ date: iso, units: roundMinor(units), resourceType: a.resourceType, resourceId: resourceOwnerId(a) || a.id, activityId: a.activityId, activityName: (a as any).ProgrammeActivity?.name });
        cur.setUTCDate(cur.getUTCDate() + 1);
      }
    }
    return { projectId, groupBy, loading: buckets };
  },
};
