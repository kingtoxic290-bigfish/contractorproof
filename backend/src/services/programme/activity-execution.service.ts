import { prisma } from "../../repositories/prisma";
import { programmeAuthorizationPolicy, ProgrammeActor } from "./programme.authorization";
import { programmeSchedulingService } from "./scheduling.service";

type ExecutionStatus = "NOT_STARTED" | "IN_PROGRESS" | "ON_HOLD" | "COMPLETED";

function toDate(d: any): Date | null {
  if (!d) return null;
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? null : dt;
}

function normalizeCalendarFromSnapshot(cal: any) {
  if (!cal) return { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: {} as Record<string, boolean> };
  const holidays: string[] = [];
  for (const h of cal.holidays || []) {
    const raw = typeof h === "string" ? h : h?.date;
    if (raw) { try { holidays.push(new Date(raw).toISOString().slice(0, 10)); } catch {} }
  }
  const exceptions: Record<string, boolean> = {};
  for (const e of cal.exceptions || []) {
    if (e?.date) { try { exceptions[new Date(e.date).toISOString().slice(0, 10)] = Boolean(e.isWorking); } catch {} }
  }
  return { timezone: cal.timezone || "UTC", workingDays: Array.isArray(cal.workingDays) ? cal.workingDays : [1,2,3,4,5], holidays, exceptions };
}

function resolveStableActivityId(activity: any): string {
  return String(activity?.sourceActivityId || activity?.id);
}

async function loadProgrammeCtx(programmeId: string) {
  const prog: any = await prisma.projectProgramme.findUnique({
    where: { id: programmeId },
    include: { Project: true, ProgrammeBaseline: { orderBy: { createdAt: "desc" } }, ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } } },
  });
  if (!prog) throw new Error("NOT_FOUND");
  const project = prog.Project;
  const currentBaseline = prog.ProgrammeBaseline?.find((b: any) => b.id === prog.currentApprovedBaselineId) || null;
  const ctx = {
    projectId: prog.projectId,
    assignedContractorId: project?.contractorId,
    homeownerId: project?.clientId || project?.homeownerId,
    clientId: project?.clientId,
    programmeStatus: prog.status,
  };
  return { prog, project, ctx, currentBaseline };
}

function ensureRead(actor: ProgrammeActor, ctx: any) {
  if (!programmeAuthorizationPolicy.canRead(actor, ctx)) throw new Error("FORBIDDEN");
}

function ensureWrite(actor: ProgrammeActor, ctx: any) {
  if (actor.role !== "CONTRACTOR") throw new Error("FORBIDDEN");
  if (!actor.contractorId || actor.contractorId !== ctx.assignedContractorId) throw new Error("FORBIDDEN");
}

function findActivityInSnapshot(snapshot: any, activityId: string) {
  const acts = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
  return acts.find((a: any) => String(a.id) === String(activityId) || String(a.sourceActivityId || "") === String(activityId)) || null;
}

function getPlannedFromSnapshot(snapshot: any, stableActivityId: string, programmeStart: Date | null) {
  const acts = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
  const deps = Array.isArray(snapshot?.dependencies) ? snapshot.dependencies : [];
  // normalize deps
  const nDeps = deps.map((d: any) => ({
    predecessorId: d.predecessorId ?? d.predecessorActivityId ?? d.predecessor,
    successorId: d.successorId ?? d.successorActivityId ?? d.successor,
    type: d.type || "FS",
    offsetWorkingDays: d.offsetWorkingDays ?? 0,
  }));
  const nActs = acts.map((a: any) => ({ id: a.id, durationDays: a.durationDays ?? 0, isMilestone: !!a.isMilestone, sourceActivityId: a.sourceActivityId }));
  const cal = normalizeCalendarFromSnapshot(snapshot?.calendar);
  const start = programmeStart || (snapshot?.metadata?.startDate ? new Date(snapshot.metadata.startDate) : new Date());
  try {
    const scheduled = programmeSchedulingService.schedule(nActs as any, nDeps as any, cal as any, start);
    const match = scheduled.find((s: any) => String(s.sourceActivityId || s.id) === String(stableActivityId) || String(s.id) === String(stableActivityId) || String(resolveStableActivityId(acts.find((a:any)=>resolveStableActivityId(a)===stableActivityId) || {})) === String(resolveStableActivityId(s)));
    // try direct match by stable
    let found = match;
    if (!found) {
      const target = acts.find((a:any)=>resolveStableActivityId(a)===stableActivityId);
      if (target) found = scheduled.find((s:any)=>String(s.id)===String(target.id));
    }
    if (!found) return null;
    return {
      plannedStart: found.start ? new Date(found.start) : (found.es ? new Date(found.es) : null),
      plannedFinish: found.finish ? new Date(found.finish) : (found.ef ? new Date(found.ef) : null),
    };
  } catch {
    return null;
  }
}

export const activityExecutionService = {
  async recordProgress(actor: ProgrammeActor, programmeId: string, activityId: string, input: any) {
    const { prog, ctx } = await loadProgrammeCtx(programmeId);
    ensureWrite(actor, ctx);
    if (prog.status !== "APPROVED") throw new Error("PROGRAMME_NOT_APPROVED");
    if (!prog.currentApprovedBaselineId) throw new Error("NO_CURRENT_BASELINE");
    const baseline = prog.currentApprovedBaseline;
    if (!baseline?.snapshot) throw new Error("INVALID_BASELINE");
    const snapshot: any = baseline.snapshot;
    const act = findActivityInSnapshot(snapshot, activityId);
    if (!act) throw new Error("ACTIVITY_NOT_IN_APPROVED_BASELINE");
    const stableActivityId = resolveStableActivityId(act);

    const percent = Number(input.percentComplete);
    if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error("INVALID_PERCENT_COMPLETE");
    const status = String(input.status || (percent >= 100 ? "COMPLETED" : percent > 0 ? "IN_PROGRESS" : "NOT_STARTED")) as ExecutionStatus;
    if (!["NOT_STARTED","IN_PROGRESS","ON_HOLD","COMPLETED"].includes(status)) throw new Error("INVALID_STATUS");
    const actualStartDate = toDate(input.actualStartDate);
    const actualFinishDate = toDate(input.actualFinishDate);
    if (actualStartDate && actualFinishDate && actualFinishDate < actualStartDate) throw new Error("INVALID_DATES");
    if (status === "COMPLETED") {
      if (!actualFinishDate && percent < 100) throw new Error("COMPLETION_REQUIRES_FINISH_DATE");
      if (percent !== 100) throw new Error("COMPLETION_REQUIRES_100_PERCENT");
    }
    if (percent === 100 && !actualFinishDate && status !== "COMPLETED") {
      // normalize
    }
    // correction if reducing or rework
    const existingExec: any = await prisma.activityExecution.findUnique({ where: { programmeId_stableActivityId: { programmeId, stableActivityId } } });
    const isCorrection = !!(existingExec && percent < (existingExec.percentComplete ?? 0));
    const correctionReason = input.correctionReason ? String(input.correctionReason) : null;
    if (isCorrection && !correctionReason) throw new Error("CORRECTION_REASON_REQUIRED");

    const reportedById = (actor.userId || actor.id) as string;
    const result = await prisma.$transaction(async (tx) => {
      let exec = await tx.activityExecution.findUnique({ where: { programmeId_stableActivityId: { programmeId, stableActivityId } } });
      if (!exec) {
        exec = await tx.activityExecution.create({
          data: {
            programmeId,
            projectId: prog.projectId,
            stableActivityId,
            baselineId: baseline.id,
            status,
            percentComplete: percent,
            actualStartDate,
            actualFinishDate: status === "COMPLETED" && !actualFinishDate ? new Date() : actualFinishDate,
            remainingDurationDays: input.remainingDurationDays != null ? Number(input.remainingDurationDays) : null,
          },
        });
      }
      const finishForCompleted = status === "COMPLETED" ? (actualFinishDate || exec.actualFinishDate || new Date()) : actualFinishDate;
      const update = await tx.activityProgressUpdate.create({
        data: {
          executionId: exec.id,
          programmeId,
          projectId: prog.projectId,
          stableActivityId,
          baselineId: baseline.id,
          status,
          percentComplete: percent,
          actualStartDate,
          actualFinishDate: finishForCompleted,
          remainingDurationDays: input.remainingDurationDays != null ? Number(input.remainingDurationDays) : null,
          progressNote: input.progressNote ? String(input.progressNote) : null,
          delayHoldReason: input.delayHoldReason ? String(input.delayHoldReason) : null,
          correctionReason,
          isCorrection,
          reportedById,
        },
      });
    // evidence links (validated to project; no arbitrary cross-project IDs)
    const evidenceRefs = Array.isArray(input.evidence) ? input.evidence : [];
    if (evidenceRefs.length) {
      for (const ev of evidenceRefs) {
        if (ev?.evidenceId) {
          const row = await (tx as any).evidence.findUnique({ where: { id: String(ev.evidenceId) }, include: { Milestone: true } });
          if (!row || (row as any).Milestone?.projectId !== prog.projectId) throw new Error("INVALID_EVIDENCE_LINK");
        }
      }
    }
    for (const ev of evidenceRefs) {
      await tx.activityProgressEvidence.create({
        data: {
          executionId: exec.id,
          progressUpdateId: update.id,
          evidenceId: ev?.evidenceId || null,
          projectDocumentId: ev?.projectDocumentId || null,
          fileName: ev?.fileName || null,
          storageKey: ev?.storageKey || null,
          mimeType: ev?.mimeType || null,
        },
      });
    }
      exec = await tx.activityExecution.update({
        where: { id: exec.id },
        data: {
          status,
          percentComplete: percent,
          actualStartDate: actualStartDate ?? exec.actualStartDate,
          actualFinishDate: finishForCompleted ?? exec.actualFinishDate,
          remainingDurationDays: input.remainingDurationDays != null ? Number(input.remainingDurationDays) : exec.remainingDurationDays,
          baselineId: baseline.id,
          lastProgressUpdateId: update.id,
        },
      });
      return { execution: exec, update };
    });
    return result;
  },

  async getActivityExecution(actor: ProgrammeActor, programmeId: string, activityId: string) {
    const { prog, ctx, currentBaseline } = await loadProgrammeCtx(programmeId);
    ensureRead(actor, ctx);
    if (!currentBaseline?.snapshot) throw new Error("NO_CURRENT_BASELINE");
    const act = findActivityInSnapshot(currentBaseline.snapshot, activityId);
    if (!act) throw new Error("NOT_FOUND");
    const stableActivityId = resolveStableActivityId(act);
    const exec = await prisma.activityExecution.findUnique({
      where: { programmeId_stableActivityId: { programmeId, stableActivityId } },
      include: { progressUpdates: { orderBy: { reportedAt: "desc" }, take: 1, include: { User: { select: { id: true, email: true } }, ActivityProgressEvidence: true } }, ActivityProgressEvidence: true },
    });
    return { stableActivityId, activityName: act.name, execution: exec };
  },

  async getActivityHistory(actor: ProgrammeActor, programmeId: string, activityId: string) {
    const { prog, ctx, currentBaseline } = await loadProgrammeCtx(programmeId);
    ensureRead(actor, ctx);
    if (!currentBaseline?.snapshot) throw new Error("NO_CURRENT_BASELINE");
    const act = findActivityInSnapshot(currentBaseline.snapshot, activityId);
    if (!act) throw new Error("NOT_FOUND");
    const stableActivityId = resolveStableActivityId(act);
    const history = await prisma.activityProgressUpdate.findMany({
      where: { programmeId, stableActivityId },
      orderBy: { reportedAt: "asc" },
      include: { User: { select: { id: true, email: true } }, ActivityProgressEvidence: true },
    });
    return { stableActivityId, activityName: act.name, history };
  },

  async getProjectExecution(actor: ProgrammeActor, programmeId: string) {
    const { prog, ctx, currentBaseline } = await loadProgrammeCtx(programmeId);
    ensureRead(actor, ctx);
    if (!currentBaseline?.snapshot) return { programmeId, activities: [], summary: { total: 0 } };
    const snapshot: any = currentBaseline.snapshot;
    const acts = Array.isArray(snapshot.activities) ? snapshot.activities : [];
    const execs = await prisma.activityExecution.findMany({ where: { programmeId }, include: { lastProgressUpdate: { include: { User: { select: { id: true, email: true } }, ActivityProgressEvidence: true } } } });
    const byStable = new Map(execs.map((e: any) => [e.stableActivityId, e]));
    const startDate = prog.startDate || (snapshot?.metadata?.startDate ? new Date(snapshot.metadata.startDate) : null);
    const rows = acts.map((a: any) => {
      const stable = resolveStableActivityId(a);
      const exec = byStable.get(stable);
      const planned = getPlannedFromSnapshot(snapshot, stable, startDate);
      const actualStart = exec?.actualStartDate || null;
      const actualFinish = exec?.actualFinishDate || null;
      const plannedStart = planned?.plannedStart || null;
      const plannedFinish = planned?.plannedFinish || null;
      const startVarianceDays = plannedStart && actualStart ? Math.round((new Date(actualStart).getTime() - new Date(plannedStart).getTime()) / 86400000) : null;
      const finishVarianceDays = plannedFinish && actualFinish ? Math.round((new Date(actualFinish).getTime() - new Date(plannedFinish).getTime()) / 86400000) : null;
      return {
        activityId: a.id,
        stableActivityId: stable,
        name: a.name,
        plannedStartDate: plannedStart,
        plannedFinishDate: plannedFinish,
        actualStartDate: actualStart,
        actualFinishDate: actualFinish,
        percentComplete: exec?.percentComplete ?? 0,
        status: exec?.status ?? "NOT_STARTED",
        startedLate: startVarianceDays != null ? startVarianceDays > 0 : null,
        finishedLate: finishVarianceDays != null ? finishVarianceDays > 0 : null,
        startVarianceCalendarDays: startVarianceDays,
        finishVarianceCalendarDays: finishVarianceDays,
        execution: exec || null,
      };
    });
    const completed = rows.filter((r: any) => r.status === "COMPLETED").length;
    const inProgress = rows.filter((r: any) => r.status === "IN_PROGRESS").length;
    const avg = rows.length ? Math.round(rows.reduce((s: number, r: any) => s + (r.percentComplete || 0), 0) / rows.length) : 0;
    return { programmeId, projectId: prog.projectId, baselineId: prog.currentApprovedBaselineId, activities: rows, summary: { total: rows.length, completed, inProgress, averagePercentComplete: avg } };
  },

  async getProgressEvidence(actor: ProgrammeActor, programmeId: string, activityId: string) {
    const { prog, ctx, currentBaseline } = await loadProgrammeCtx(programmeId);
    ensureRead(actor, ctx);
    if (!currentBaseline?.snapshot) throw new Error("NO_CURRENT_BASELINE");
    const act = findActivityInSnapshot(currentBaseline.snapshot, activityId);
    if (!act) throw new Error("NOT_FOUND");
    const stableActivityId = resolveStableActivityId(act);
    const links = await prisma.activityProgressEvidence.findMany({
      where: { ActivityExecution: { programmeId, stableActivityId } },
      include: { ActivityProgressUpdate: { select: { id: true, reportedAt: true, status: true, percentComplete: true } } },
      orderBy: { id: "desc" },
    });
    return { stableActivityId, evidence: links };
  },
};
