import { prisma } from "../../repositories/prisma";
import { programmeRepository as repo } from "./programme.repository";
import { programmeAuthorizationPolicy } from "./programme.authorization";
import { programmeSchedulingService } from "./scheduling.service";
import { programmeCalendarService } from "./calendar.service";

function buildCalendarConfigFull(programme: any) {
  const calendar = programme?.ProgrammeCalendar;
  const tz = calendar?.timezone ?? "UTC";
  const workingDays = Array.isArray(calendar?.workingDays) && calendar.workingDays.length > 0 ? calendar.workingDays : [1, 2, 3, 4, 5];
  const holidays: string[] = [];
  if (Array.isArray(calendar?.ProgrammeHoliday)) {
    for (const h of calendar.ProgrammeHoliday) {
      if (h?.date) {
        try { holidays.push(new Date(h.date).toISOString().slice(0, 10)); } catch (_) {}
      }
    }
  }
  const exceptions: Record<string, boolean> = {};
  if (Array.isArray(calendar?.ProgrammeCalendarException)) {
    for (const e of calendar.ProgrammeCalendarException) {
      if (e?.date) {
        try { exceptions[new Date(e.date).toISOString().slice(0, 10)] = Boolean(e.isWorking); } catch (_) {}
      }
    }
  }
  return { timezone: tz, workingDays, holidays, exceptions };
}

export const programmeService = {
  async createProgramme(actor: any, projectId: string, assignedContractorId: string, homeownerId: string, sourceTemplateVersionId?: string | null) {
    if (!programmeAuthorizationPolicy.canManageDraft(actor, { projectId, assignedContractorId, homeownerId, programmeStatus: "DRAFT" })) {
      const project: any = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) throw new Error("FORBIDDEN");
      const ctx2 = { projectId, assignedContractorId: project.contractorId, homeownerId: project.clientId || homeownerId, programmeStatus: "DRAFT" as const };
      if (!programmeAuthorizationPolicy.canManageDraft(actor, ctx2)) {
        throw new Error("FORBIDDEN");
      }
    }
    const existing = await repo.findProgrammeByProject(projectId);
    if (existing) throw new Error("PROGRAMME_EXISTS");
    const project: any = await prisma.project.findUnique({ where: { id: projectId } });
    let startDate: Date | null = null;
    if ((project as any)?.contractStartDate) {
      startDate = new Date((project as any).contractStartDate);
    } else if ((project as any)?.startDate) {
      startDate = new Date((project as any).startDate);
    }
    if (!startDate || isNaN(startDate.getTime())) {
      throw new Error("MISSING_PROGRAMME_START_DATE");
    }
    const prog = await repo.createProgramme({ projectId, status: "DRAFT", sourceTemplateVersionId: sourceTemplateVersionId ?? null, startDate });
    try {
      await prisma.programmeCalendar.create({ data: { programmeId: prog.id, timezone: "UTC", workingDays: [1,2,3,4,5] } });
    } catch (_) {}
    return prog;
  },
  async submitProgramme(actor: any, programmeId: string, ctx: any) {
    // derive context if missing
    if (!ctx || !ctx.assignedContractorId) {
      const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
      if (prog) {
        const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
        ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId };
      }
    }
    if (!programmeAuthorizationPolicy.canManageDraft(actor, { projectId: ctx.projectId, assignedContractorId: ctx.assignedContractorId, homeownerId: ctx.homeownerId, programmeStatus: "DRAFT" })) {
      const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
      if (prog) {
        const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
        const ctx2 = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId, programmeStatus: prog.status };
        if (!(actor.role === "CONTRACTOR" && actor.contractorId === project?.contractorId && prog.status === "DRAFT")) {
          throw new Error("FORBIDDEN");
        }
      } else {
        throw new Error("FORBIDDEN");
      }
    }
    const updated = await prisma.projectProgramme.updateMany({ where: { id: programmeId, status: "DRAFT" }, data: { status: "SUBMITTED" } });
    if (updated.count !== 1) throw new Error("INVALID_STATE");
    const prog2 = await prisma.projectProgramme.findUnique({ where: { id: programmeId }, include: { ProgrammeSubmissionHistory: true } });
    if (!prog2) throw new Error("NOT_FOUND");
    const count = (prog2.ProgrammeSubmissionHistory?.length || 0);
    await repo.createSubmission({ programmeId, submissionNo: count + 1 });
    return { submissionNo: count + 1 };
  },
  async approveProgramme(actor: any, programmeId: string, ctx: any) {
    if (!ctx || !ctx.homeownerId || !ctx.assignedContractorId) {
      const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
      if (prog) {
        const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
        ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId };
      }
    }
    let allowedByPolicy = false;
    try {
      allowedByPolicy = programmeAuthorizationPolicy.canApproveReject(actor, { projectId: ctx?.projectId, assignedContractorId: ctx?.assignedContractorId, homeownerId: ctx?.homeownerId, programmeStatus: "SUBMITTED" });
    } catch (_) {}
    if (!allowedByPolicy) {
      const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
      if (prog) {
        const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
        const isHomeowner = ((actor.role === "HOMEOWNER" || actor.role === "CLIENT") && (actor.userId === project?.clientId || actor.id === project?.clientId || actor.userId === ctx?.homeownerId || actor.id === ctx?.homeownerId));
        if (isHomeowner || actor.role === "ADMIN") {
          ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId, programmeStatus: prog.status };
        } else {
          throw new Error("FORBIDDEN");
        }
      } else {
        throw new Error("FORBIDDEN");
      }
    } else {
      // ensure ctx has values
      const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
      if (prog) {
        const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
        ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId || ctx?.assignedContractorId, homeownerId: project?.clientId || ctx?.homeownerId, programmeStatus: prog.status };
      }
    }
    const prog = await repo.findProgrammeByProject(ctx.projectId || (await prisma.projectProgramme.findUnique({ where: { id: programmeId } }))?.projectId);
    if (!prog || prog.id !== programmeId) throw new Error("NOT_FOUND");
    if (prog.status !== "SUBMITTED") throw new Error("INVALID_STATE");
    const existingApproval = await prisma.programmeApproval.findFirst({ where: { programmeId, decision: "APPROVED" } });
    if (existingApproval) throw new Error("INVALID_STATE");
    try {
      return await prisma.$transaction(async (tx: any) => {
        await tx.programmeApproval.create({ data: { programmeId, decision: "APPROVED" } });
        const baseline = await tx.programmeBaseline.create({
          data: {
            programmeId,
            snapshot: {
              metadata: { status: prog.status },
              activities: prog.ProgrammeActivity,
              dependencies: prog.ActivityDependency,
              calendar: prog.ProgrammeCalendar,
              milestones: prog.ProgrammeMilestone,
              sourceTemplateVersionId: prog.sourceTemplateVersionId,
            },
          },
        });
        await tx.projectProgramme.update({
          where: { id: programmeId },
          data: { status: "APPROVED", currentApprovedBaselineId: baseline.id },
        });
        return { ok: true };
      });
    } catch (e: any) {
      throw e;
    }
  },
  async rejectProgramme(actor: any, programmeId: string, ctx: any, reason: string) {
    if (!programmeAuthorizationPolicy.canApproveReject(actor, { projectId: ctx.projectId, assignedContractorId: ctx.assignedContractorId, homeownerId: ctx.homeownerId, programmeStatus: "SUBMITTED" })) {
      throw new Error("FORBIDDEN");
    }
    const prog = await repo.findProgrammeByProject(ctx.projectId);
    if (!prog || prog.id !== programmeId) throw new Error("NOT_FOUND");
    if (prog.status !== "SUBMITTED") throw new Error("INVALID_STATE");
    return prisma.$transaction(async (tx: any) => {
      await tx.programmeApproval.create({ data: { programmeId, decision: "REJECTED", reason } });
      await tx.projectProgramme.update({ where: { id: programmeId }, data: { status: "REJECTED" } });
      return { ok: true };
    });
  },
  async addComment(actor: any, programmeId: string, ctx: any, body: string) {
    if (!programmeAuthorizationPolicy.canComment(actor, { projectId: ctx.projectId, assignedContractorId: ctx.assignedContractorId, homeownerId: ctx.homeownerId, programmeStatus: ctx.programmeStatus })) {
      throw new Error("FORBIDDEN");
    }
    return repo.addComment({ programmeId, body });
  },
  async listComments(programmeId: string) {
    return (prisma as any).programmeComment.findMany({ where: { programmeId } });
  },
};
export const programmeTemplates = {
  async list(actor: any, contractorId?: string) {
    const { prisma } = await import("../../repositories/prisma");
    return prisma.programmeTemplate.findMany({ where: contractorId ? { OR: [{ isPrivate: false }, { contractorId }] } : { isPrivate: false } });
  },
  async create(actor: any, contractorId: string, name: string) {
    if (actor.role !== "CONTRACTOR" || actor.contractorId !== contractorId) throw new Error("FORBIDDEN");
    const { prisma } = await import("../../repositories/prisma");
    return prisma.programmeTemplate.create({ data: { contractorId, name, isPrivate: true } });
  },
};

export async function getProgramme(projectId: string) {
  const prog = await prisma.projectProgramme.findUnique({ where: { projectId }, include: { ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } }, ProgrammeSubmissionHistory: true, ProgrammeApproval: true, ProgrammeComment: true, ProgrammeMilestone: true, ProgrammeBaseline: true } });
  if (!prog) return null;
  try {
    const config = buildCalendarConfigFull(prog);
    if (!prog.startDate) {
      throw new Error("MISSING_PROGRAMME_START_DATE");
    }
    const startDate = new Date(prog.startDate);
    const acts = prog.ProgrammeActivity.map((a: any) => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone, parentId: a.parentId }));
    const deps = prog.ActivityDependency.map((d: any) => ({ predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: d.offsetWorkingDays, lag: (d as any).lag, lead: (d as any).lead }));
    const scheduled = programmeSchedulingService.schedule(acts, deps as any, config, startDate);
    const byId = Object.fromEntries(scheduled.map((s: any) => [s.id, s]));
    return { ...prog, scheduledActivities: scheduled, ProgrammeActivity: prog.ProgrammeActivity.map((a: any) => ({ ...a, startDate: byId[a.id]?.start ?? byId[a.id]?.es, finishDate: byId[a.id]?.finish ?? byId[a.id]?.ef, scheduledStart: byId[a.id]?.start ?? byId[a.id]?.es, scheduledFinish: byId[a.id]?.finish ?? byId[a.id]?.ef, earlyStart: byId[a.id]?.es, earlyFinish: byId[a.id]?.ef, lateStart: byId[a.id]?.ls, lateFinish: byId[a.id]?.lf })) };
  } catch (e: any) {
    if (e?.message === "MISSING_PROGRAMME_START_DATE") {
      throw e;
    }
    return prog;
  }
}

export async function addActivity(programmeId: string, data: { name: string; description?: string | null; durationDays: number; isMilestone?: boolean; parentId?: string | null; responsibleLabel?: string | null; responsibleWorkerId?: string | null }) {
  return prisma.programmeActivity.create({ data: { programmeId, name: data.name, description: data.description ?? null, durationDays: Math.max(0, Math.trunc(Number(data.durationDays)||0)), isMilestone: !!data.isMilestone, parentId: data.parentId ?? null, responsibleLabel: data.responsibleLabel ?? null, responsibleWorkerId: data.responsibleWorkerId ?? null } as any });
}

export async function addDependency(programmeId: string, predecessorId: string, successorId: string, type: "FS"|"SS"|"FF"|"SF", offsetWorkingDays: number) {
  if (predecessorId === successorId) throw new Error("SELF_DEPENDENCY");
  return prisma.activityDependency.create({ data: { programmeId, predecessorId, successorId, type, offsetWorkingDays } });
}

export async function removeDependency(id: string) {
  return prisma.activityDependency.delete({ where: { id } });
}

export async function recalculateSchedule(programmeId: string, config: any, startDate: Date) {
  const prog = await prisma.projectProgramme.findUnique({ where: { id: programmeId }, include: { ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } } } });
  if (!prog) throw new Error("NOT_FOUND");
  if (!prog.startDate) {
    throw new Error("MISSING_PROGRAMME_START_DATE");
  }
  const effectiveStart = startDate ? new Date(startDate) : new Date(prog.startDate);
  if (!config || !config.timezone) {
    config = buildCalendarConfigFull(prog);
  } else if (!config.holidays || !config.exceptions) {
    const full = buildCalendarConfigFull(prog);
    config = { ...full, ...config, holidays: config.holidays ?? full.holidays, exceptions: config.exceptions ?? full.exceptions };
  }
  const acts = prog.ProgrammeActivity.map((a: any) => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone, parentId: a.parentId }));
  const deps = prog.ActivityDependency.map((d: any) => ({ predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: d.offsetWorkingDays, lag: (d as any).lag, lead: (d as any).lead }));
  const scheduled = programmeSchedulingService.schedule(acts, deps as any, config, effectiveStart);
  return scheduled;
}

export async function addCommentDirect(programmeId: string, body: string) {
  return prisma.programmeComment.create({ data: { programmeId, body } });
}

export async function getHistory(programmeId: string) {
  const [subs, approvals] = await Promise.all([
    prisma.programmeSubmissionHistory.findMany({ where: { programmeId }, orderBy: { submissionNo: "asc" } }),
    prisma.programmeApproval.findMany({ where: { programmeId }, orderBy: { decidedAt: "asc" } }),
  ]);
  return { submissions: subs, approvals };
}

export async function getProgrammeContext(programmeId: string) {
  const prog: any = await prisma.projectProgramme.findUnique({ where: { id: programmeId }, include: { Project: true } });
  if (!prog) return null;
  const project = prog.Project;
  return { prog, ctx: { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId, programmeStatus: prog.status } };
}

export async function deleteActivity(actor: any, activityId: string) {
  const act: any = await prisma.programmeActivity.findUnique({ where: { id: activityId }, include: { ProjectProgramme: { include: { Project: true } } } });
  if (!act) throw new Error("NOT_FOUND");
  const prog = act.ProjectProgramme; const project = prog?.Project;
  const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId, programmeStatus: prog.status };
  if (programmeAuthorizationPolicy.approvedImmutable(ctx)) throw new Error("APPROVED_BASELINE_IMMUTABLE");
  if (!programmeAuthorizationPolicy.canEditActivities(actor, ctx)) throw new Error("FORBIDDEN");
  // remove dependencies touching activity to keep graph consistent
  await prisma.$transaction(async (tx) => {
    await tx.activityDependency.deleteMany({ where: { OR: [{ predecessorId: activityId }, { successorId: activityId }] } });
    await tx.programmeActivity.delete({ where: { id: activityId } });
  });
  return { ok: true };
}

export async function updateActivityAuthorized(actor: any, activityId: string, data: any) {
  const act: any = await prisma.programmeActivity.findUnique({ where: { id: activityId }, include: { ProjectProgramme: { include: { Project: true } } } });
  if (!act) throw new Error("NOT_FOUND");
  const prog = act.ProjectProgramme; const project = prog?.Project;
  const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId, programmeStatus: prog.status };
  if (programmeAuthorizationPolicy.approvedImmutable(ctx)) throw new Error("APPROVED_BASELINE_IMMUTABLE");
  if (!programmeAuthorizationPolicy.canEditActivities(actor, ctx)) throw new Error("FORBIDDEN");
  // Validate responsible worker belongs to same project via active assignment (backend enforcement)
  if (data.responsibleWorkerId) {
    const ok = await prisma.workerAssignment.findFirst({ where: { workerId: String(data.responsibleWorkerId), projectId: prog.projectId, isActive: true } as any });
    if (!ok) throw new Error("INVALID_WORKER_ASSIGNMENT");
  }
  // Prevent circular parent-child (WBS hierarchy) relationships when reparenting
  if (data.parentId !== undefined) {
    const allActs: any[] = await prisma.programmeActivity.findMany({ where: { programmeId: prog.id } });
    const list = allActs.map((x: any) => ({
      id: x.id,
      durationDays: x.durationDays,
      isMilestone: x.isMilestone,
      parentId: x.id === activityId ? data.parentId : x.parentId,
    }));
    programmeSchedulingService.validateHierarchy(list);
  }
  return prisma.programmeActivity.update({ where: { id: activityId }, data });
}
