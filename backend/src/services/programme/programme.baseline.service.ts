import { prisma } from "../../repositories/prisma";
import { programmeSchedulingService } from "./scheduling.service";
import { programmeCalendarService } from "./calendar.service";
import { programmeAuthorizationPolicy, ProgrammeActor } from "./programme.authorization";

const DAY_MS = 86400000;

function toDateOnly(d: any): string | null {
  if (!d) return null;
  try { return new Date(d).toISOString().slice(0, 10); } catch { return null; }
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
  return { timezone: cal.timezone || "UTC", workingDays: Array.isArray(cal.workingDays) ? cal.workingDays : [1, 2, 3, 4, 5], holidays, exceptions };
}

function calendarWorkingDaysDiff(cal: any, start: Date | null, end: Date | null): number | null {
  if (!start || !end) return null;
  try {
    const c = normalizeCalendarFromSnapshot(cal);
    const s = new Date(start.getTime());
    s.setUTCHours(0, 0, 0, 0);
    const e = new Date(end.getTime());
    e.setUTCHours(0, 0, 0, 0);
    const count = programmeCalendarService.countWorkingDays(s, e, c);
    return count;
  } catch { return null; }
}

function calendarDayDiff(start: Date | null, end: Date | null): number | null {
  if (!start || !end) return null;
  return Math.round((new Date(end).getTime() - new Date(start).getTime()) / DAY_MS);
}

function scheduleStatus(baselineFinish: Date | null, currentFinish: Date | null, actualFinish: Date | null, status: string, pct: number): string {
  if (status === "COMPLETED") {
    if (actualFinish && baselineFinish && actualFinish.getTime() <= baselineFinish.getTime()) return "on-track";
    if (actualFinish && baselineFinish && actualFinish.getTime() > baselineFinish.getTime()) return "delayed";
    return "on-track";
  }
  if (currentFinish && baselineFinish) {
    const v = calendarDayDiff(baselineFinish, currentFinish);
    if (v != null && v > 0) return "delayed";
    if (v != null && v < 0) return "ahead";
    return "on-track";
  }
  if (pct > 0 && pct < 100 && status === "IN_PROGRESS") return "in-progress";
  return "not-started";
}

export const programmeBaselineService = {
  async createBaseline(actor: ProgrammeActor, programmeId: string, input: { name: string; description?: string }) {
    const prog: any = await prisma.projectProgramme.findUnique({
      where: { id: programmeId },
      include: {
        Project: true,
        ProgrammeBaseline: { orderBy: { createdAt: "desc" } },
        ProgrammeActivity: true,
        ActivityDependency: true,
        ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } },
        ProgrammeMilestone: true,
      },
    });
    if (!prog) throw new Error("NOT_FOUND");
    const project: any = prog.Project;
    const currentBaseline = prog.ProgrammeBaseline?.find((b: any) => b.id === prog.currentApprovedBaselineId) || null;
    const ctx: any = {
      projectId: prog.projectId,
      assignedContractorId: project?.contractorId,
      homeownerId: project?.clientId || project?.homeownerId,
      clientId: project?.clientId,
      programmeStatus: prog.status,
    };
    if (!programmeAuthorizationPolicy.canRead(actor, ctx)) throw new Error("FORBIDDEN");
    const canCreate = actor.role === "ADMIN" || (actor.role === "CONTRACTOR" && Boolean(actor.contractorId) && actor.contractorId === ctx.assignedContractorId);
    if (!canCreate) throw new Error("FORBIDDEN");
    if (prog.status !== "APPROVED") throw new Error("PROGRAMME_NOT_APPROVED");
    if (!prog.currentApprovedBaselineId) throw new Error("NO_CURRENT_BASELINE");

    const cal = prog.ProgrammeCalendar ? normalizeCalendarFromSnapshot({
      timezone: prog.ProgrammeCalendar.timezone,
      workingDays: prog.ProgrammeCalendar.workingDays,
      holidays: (prog.ProgrammeCalendar.ProgrammeHoliday ?? []).map((h: any) => ({ date: h.date })),
      exceptions: (prog.ProgrammeCalendar.ProgrammeCalendarException ?? []).map((e: any) => ({ date: e.date, isWorking: e.isWorking })),
    }) : { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: {} };

    const acts = prog.ProgrammeActivity.map((a: any) => ({
      id: a.id,
      durationDays: Number(a.durationDays ?? 0),
      isMilestone: Boolean(a.isMilestone),
      parentId: a.parentId ?? null,
    }));
    const deps = prog.ActivityDependency.map((d: any) => ({
      predecessorId: d.predecessorId,
      successorId: d.successorId,
      type: d.type,
      offsetWorkingDays: Number(d.offsetWorkingDays ?? 0),
    }));
    const start = prog.startDate ? new Date(prog.startDate) : new Date();
    let scheduled: any[] = [];
    try {
      scheduled = programmeSchedulingService.schedule(acts, deps, cal, new Date(start.getTime()));
    } catch {}

    const scheduledById = new Map(scheduled.map((s: any) => [s.id, s]));

    const snapshot: any = {
      metadata: {
        name: String(input.name || "Baseline").trim(),
        description: input.description ?? null,
        createdBy: actor.userId || actor.id,
        createdAt: new Date().toISOString(),
        approvalReference: prog.currentApprovedBaselineId,
        programmeRevision: currentBaseline?.revisionId ?? null,
        status: "CAPTURED",
        sourceProgrammeId: prog.id,
        startDate: prog.startDate ? prog.startDate.toISOString() : null,
      },
      activities: prog.ProgrammeActivity.map((a: any) => ({
        id: a.id,
        name: a.name,
        description: a.description,
        durationDays: Number(a.durationDays ?? 0),
        isMilestone: Boolean(a.isMilestone),
        parentId: a.parentId ?? null,
        responsibleLabel: a.responsibleLabel ?? null,
      })),
      dependencies: prog.ActivityDependency.map((d: any) => ({
        predecessorId: d.predecessorId,
        successorId: d.successorId,
        type: d.type,
        offsetWorkingDays: Number(d.offsetWorkingDays ?? 0),
      })),
      calendar: prog.ProgrammeCalendar ? {
        timezone: prog.ProgrammeCalendar.timezone,
        workingDays: prog.ProgrammeCalendar.workingDays,
        holidays: (prog.ProgrammeCalendar.ProgrammeHoliday ?? []).map((h: any) => ({ date: h.date })),
        exceptions: (prog.ProgrammeCalendar.ProgrammeCalendarException ?? []).map((e: any) => ({ date: e.date, isWorking: e.isWorking })),
      } : null,
      milestones: prog.ProgrammeMilestone.map((m: any) => ({
        id: m.id,
        name: m.name,
        activityId: m.activityId,
        date: m.plannedDate ? m.plannedDate.toISOString() : (m.date ? m.date.toISOString() : null),
      })),
      scheduledDates: {},
    };
    for (const s of scheduled) {
      snapshot.scheduledDates[s.id] = {
        start: s.start ? new Date(s.start).toISOString() : null,
        finish: s.finish ? new Date(s.finish).toISOString() : null,
        es: s.es ? new Date(s.es).toISOString() : null,
        ef: s.ef ? new Date(s.ef).toISOString() : null,
        ls: s.ls ? new Date(s.ls).toISOString() : null,
        lf: s.lf ? new Date(s.lf).toISOString() : null,
        durationDays: s.durationDays,
        totalFloat: s.totalFloat,
        freeFloat: s.freeFloat,
        isCritical: Boolean(s.isCritical),
        isSummary: Boolean(s.isSummary),
      };
    }

    const baseline = await prisma.programmeBaseline.create({
      data: {
        programmeId: prog.id,
        revisionId: currentBaseline?.revisionId ?? null,
        snapshot,
      },
    });
    return baseline;
  },

  async listBaselinesForProgramme(programmeId: string) {
    const prog = await prisma.projectProgramme.findUnique({
      where: { id: programmeId },
      include: { Project: true, ProgrammeBaseline: { orderBy: { createdAt: "desc" } } },
    });
    if (!prog) throw new Error("NOT_FOUND");
    const currentBaseline = prog.ProgrammeBaseline?.find((b: any) => b.id === prog.currentApprovedBaselineId) || null;
    return { baselines: prog.ProgrammeBaseline, currentApprovedBaselineId: prog.currentApprovedBaselineId, currentApprovedBaseline: currentBaseline };
  },

  async compareBaseline(actor: ProgrammeActor, programmeId: string, baselineId: string) {
    const baseline: any = await prisma.programmeBaseline.findUnique({
      where: { id: baselineId },
      include: { ProjectProgramme: { include: { Project: true, ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } }, ProgrammeMilestone: true, ActivityExecution: true } } },
    });
    if (!baseline) throw new Error("NOT_FOUND");
    const prog = baseline.ProjectProgramme;
    if (!prog) throw new Error("NOT_FOUND");
    const project: any = prog.Project;
    const ctx: any = {
      projectId: prog.projectId,
      assignedContractorId: project?.contractorId,
      homeownerId: project?.clientId || project?.homeownerId,
      clientId: project?.clientId,
      programmeStatus: prog.status,
    };
    if (!programmeAuthorizationPolicy.canRead(actor, ctx)) throw new Error("FORBIDDEN");

    const snap: any = baseline.snapshot || {};
    const baseActivities = Array.isArray(snap.activities) ? snap.activities : [];
    const baseDeps = Array.isArray(snap.dependencies) ? snap.dependencies : [];
    const baseCalRaw = snap.calendar ?? {};
    const baseMilestones = Array.isArray(snap.milestones) ? snap.milestones : [];
    const baseScheduled = snap.scheduledDates ?? {};

    // Build identity map for baseline activities (id or sourceActivityId -> stable key)
    const baseByStable = new Map<string, any>();
    for (const a of baseActivities) {
      const stable = String(a.sourceActivityId || a.id);
      baseByStable.set(stable, a);
    }

    // Current scheduled dates via scheduling engine
    const cal = normalizeCalendarFromSnapshot(baseCalRaw);
    const curActs = prog.ProgrammeActivity.map((a: any) => ({
      id: a.id,
      durationDays: Number(a.durationDays ?? 0),
      isMilestone: Boolean(a.isMilestone),
      parentId: a.parentId ?? null,
    }));
    const curDeps = prog.ActivityDependency.map((d: any) => ({
      predecessorId: d.predecessorId,
      successorId: d.successorId,
      type: d.type,
      offsetWorkingDays: Number(d.offsetWorkingDays ?? 0),
    }));
    const start = prog.startDate ? new Date(prog.startDate) : new Date();
    let curScheduled: any[] = [];
    try {
      curScheduled = programmeSchedulingService.schedule(curActs, curDeps, cal, new Date(start.getTime()));
    } catch {}
    const curByStable = new Map<string, any>();
    for (const s of curScheduled) {
      const stable = String(s.sourceActivityId || s.id);
      curByStable.set(stable, s);
    }

    // Actual dates from executions
    const execs = await prisma.activityExecution.findMany({ where: { programmeId } });
    const execByStable = new Map(execs.map((e: any) => [e.stableActivityId, e]));

    const activityRows: any[] = [];
    let ahead = 0, onTrack = 0, delayed = 0, notStarted = 0, inProgress = 0, completed = 0;
    let delayedMilestones = 0;
    let criticalAffected = 0;

    const allStable = new Set([...baseByStable.keys(), ...curByStable.keys(), ...execByStable.keys()]);
    for (const stable of [...allStable].sort()) {
      const baseAct = baseByStable.get(stable);
      const curSched = curByStable.get(stable);
      const exec = execByStable.get(stable);

      const baseSchedInfo = baseScheduled[baseAct?.id || stable] || baseScheduled[stable] || {};
      const baselineStart = baseSchedInfo.start ? new Date(baseSchedInfo.start) : (baseSchedInfo.es ? new Date(baseSchedInfo.es) : null);
      const baselineFinish = baseSchedInfo.finish ? new Date(baseSchedInfo.finish) : (baseSchedInfo.ef ? new Date(baseSchedInfo.ef) : null);
      const baselineDuration = baseSchedInfo.durationDays ?? (baseAct ? Number(baseAct.durationDays ?? 0) : 0);
      const baselineCritical = baseSchedInfo.isCritical ?? false;

      const currentStart = curSched?.start ? new Date(curSched.start) : (curSched?.es ? new Date(curSched.es) : null);
      const currentFinish = curSched?.finish ? new Date(curSched.finish) : (curSched?.ef ? new Date(curSched.ef) : null);
      const currentDuration = curSched?.durationDays ?? (curSched?.duration ?? 0);
      const currentCritical = Boolean(curSched?.isCritical);
      const currentTotalFloat = curSched?.totalFloat ?? 0;
      const currentFreeFloat = curSched?.freeFloat ?? 0;

      const actualStart = exec?.actualStartDate ? new Date(exec.actualStartDate) : null;
      const actualFinish = exec?.actualFinishDate ? new Date(exec.actualFinishDate) : null;
      const execStatus = exec?.status ?? "NOT_STARTED";
      const execPct = exec?.percentComplete ?? 0;

      const startVarianceCalendar = calendarDayDiff(baselineStart, currentStart);
      const startVarianceWorking = calendarWorkingDaysDiff(baseCalRaw, baselineStart, currentStart);
      const finishVarianceCalendar = calendarDayDiff(baselineFinish, currentFinish);
      const finishVarianceWorking = calendarWorkingDaysDiff(baseCalRaw, baselineFinish, currentFinish);
      const durationVariance = Number(currentDuration) - Number(baselineDuration);
      const actualStartVarianceCalendar = calendarDayDiff(baselineStart, actualStart);
      const actualFinishVarianceCalendar = calendarDayDiff(baselineFinish, actualFinish);

      const status = scheduleStatus(baselineFinish, currentFinish, actualFinish, execStatus, execPct);
      if (status === "ahead") ahead++;
      else if (status === "delayed") delayed++;
      else if (status === "on-track") onTrack++;
      else if (status === "in-progress") inProgress++;
      else notStarted++;
      if (execStatus === "COMPLETED") completed++;

      const baseMilestone = baseMilestones.find((m: any) => String(m.activityId || m.id) === stable) || (baseAct?.isMilestone ? baseAct : null);
      const isMilestone = Boolean(baseAct?.isMilestone || baseMilestone || curSched?.isMilestone);
      if (isMilestone && status === "delayed") delayedMilestones++;
      if (isMilestone && status === "ahead") ahead; // counted already

      if (currentCritical && baselineCritical && status === "delayed") criticalAffected++;

      activityRows.push({
        stableActivityId: stable,
        name: baseAct?.name || curSched?.id || stable,
        isMilestone,
        isSummary: Boolean(curSched?.isSummary || baseAct?.parentId === undefined && false),
        baselineStart: baselineStart ? baselineStart.toISOString().slice(0, 10) : null,
        baselineFinish: baselineFinish ? baselineFinish.toISOString().slice(0, 10) : null,
        baselineDurationDays: baselineDuration,
        currentStart: currentStart ? currentStart.toISOString().slice(0, 10) : null,
        currentFinish: currentFinish ? currentFinish.toISOString().slice(0, 10) : null,
        currentDurationDays: currentDuration,
        forecastStart: currentStart ? currentStart.toISOString().slice(0, 10) : null,
        forecastFinish: currentFinish ? currentFinish.toISOString().slice(0, 10) : null,
        actualStart: actualStart ? actualStart.toISOString().slice(0, 10) : null,
        actualFinish: actualFinish ? actualFinish.toISOString().slice(0, 10) : null,
        startVarianceCalendarDays: startVarianceCalendar,
        startVarianceWorkingDays: startVarianceWorking,
        finishVarianceCalendarDays: finishVarianceCalendar,
        finishVarianceWorkingDays: finishVarianceWorking,
        durationVarianceDays: durationVariance,
        actualStartVarianceCalendarDays: actualStartVarianceCalendar,
        actualFinishVarianceCalendarDays: actualFinishVarianceCalendar,
        status,
        executionStatus: execStatus,
        percentComplete: execPct,
        baselineCritical,
        currentCritical,
        currentTotalFloat,
        currentFreeFloat,
        scheduleChanged: (startVarianceCalendar != null && startVarianceCalendar !== 0) || (finishVarianceCalendar != null && finishVarianceCalendar !== 0) || durationVariance !== 0,
      });
    }

    activityRows.sort((a: any, b: any) => String(a.name).localeCompare(String(b.name)));

    // Project level
    const baseCompletion = baseActivities.length ? new Date(Math.max(...baseActivities.map((a: any) => {
      const info = baseScheduled[a.id] || {};
      return info.finish ? new Date(info.finish).getTime() : (info.ef ? new Date(info.ef).getTime() : 0);
    }).filter((t: any) => t))) : null;
    const curCompletion = curScheduled.length ? new Date(Math.max(...curScheduled.map((s: any) => s.finish ? new Date(s.finish).getTime() : (s.ef ? new Date(s.ef).getTime() : 0)).filter((t: any) => t))) : null;
    const overallFinishVarianceCalendar = calendarDayDiff(baseCompletion, curCompletion);
    const overallFinishVarianceWorking = calendarWorkingDaysDiff(baseCalRaw, baseCompletion, curCompletion);

    const baselineStartDate = baseActivities.length ? new Date(Math.min(...baseActivities.map((a: any) => {
      const info = baseScheduled[a.id] || {};
      return info.start ? new Date(info.start).getTime() : (info.es ? new Date(info.es).getTime() : Infinity);
    }).filter((t: any) => t !== Infinity))) : null;
    const currentStartDate = curScheduled.length ? new Date(Math.min(...curScheduled.map((s: any) => s.start ? new Date(s.start).getTime() : (s.es ? new Date(s.es).getTime() : Infinity)).filter((t: any) => t !== Infinity))) : null;

    return {
      programmeId,
      baselineId,
      baselineName: snap.metadata?.name || "Baseline",
      baselineCreatedAt: snap.metadata?.createdAt || baseline.createdAt,
      baselineApprovalReference: snap.metadata?.approvalReference,
      baselineRevision: snap.metadata?.programmeRevision,
      comparisonGeneratedAt: new Date().toISOString(),
      calendar: cal,
      baselineStart: baselineStartDate ? baselineStartDate.toISOString().slice(0, 10) : null,
      baselineFinish: baseCompletion ? baseCompletion.toISOString().slice(0, 10) : null,
      currentStart: currentStartDate ? currentStartDate.toISOString().slice(0, 10) : null,
      currentFinish: curCompletion ? curCompletion.toISOString().slice(0, 10) : null,
      forecastStart: currentStartDate ? currentStartDate.toISOString().slice(0, 10) : null,
      forecastFinish: curCompletion ? curCompletion.toISOString().slice(0, 10) : null,
      overallFinishVarianceCalendarDays: overallFinishVarianceCalendar,
      overallFinishVarianceWorkingDays: overallFinishVarianceWorking,
      activitySummary: { total: activityRows.length, ahead, onTrack, delayed, notStarted, inProgress, completed },
      delayedMilestones,
      criticalActivitiesAffected: criticalAffected,
      activities: activityRows,
    };
  },
};
