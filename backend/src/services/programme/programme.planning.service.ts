import { prisma } from "../../repositories/prisma";
import { assertCanReadProject } from "../access.service";
import { activityExecutionService } from "./activity-execution.service";
import { programmeSchedulingService } from "./scheduling.service";
import type { PublicUser } from "../../types";

function buildCalendarConfigFull(prog: any) {
  const cal = prog.calendar;
  const holidays: string[] = [];
  const exceptions: Record<string, boolean> = {};
  if (cal?.holidays) for (const h of cal.holidays) holidays.push(new Date(h.date).toISOString().slice(0, 10));
  if (cal?.exceptions) for (const e of cal.exceptions) exceptions[new Date(e.date).toISOString().slice(0, 10)] = !!e.isWorking;
  return { timezone: cal?.timezone || "UTC", workingDays: cal?.workingDays?.length ? cal.workingDays : [1,2,3,4,5], holidays, exceptions };
}

async function loadProgrammeForProject(actor: PublicUser, projectId: string) {
  await assertCanReadProject(actor, projectId);
  const prog: any = await prisma.projectProgramme.findUnique({ where: { projectId }, include: { ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } } } });
  return prog;
}

export const programmePlanningService = {
  async getCalendarEvents(actor: PublicUser, projectId: string) {
    const prog = await loadProgrammeForProject(actor, projectId);
    if (!prog) return { projectId, programmeId: null, events: [], calendar: null };
    const config = buildCalendarConfigFull(prog);
    let scheduled: any[] = [];
    try {
      if (prog.startDate) {
        const acts = prog.ProgrammeActivity.map((a: any) => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone, name: a.name }));
        const deps = prog.ActivityDependency.map((d: any) => ({ predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: d.offsetWorkingDays }));
        scheduled = programmeSchedulingService.schedule(acts as any, deps as any, config as any, new Date(prog.startDate));
      }
    } catch {}
    const byId = new Map(scheduled.map((s: any) => [s.id, s]));
    const events = prog.ProgrammeActivity.map((a: any) => {
      const s = byId.get(a.id);
      return {
        activityId: a.id,
        name: a.name,
        isMilestone: !!a.isMilestone,
        durationDays: a.durationDays,
        parentId: a.parentId,
        responsibleLabel: (a as any).responsibleLabel ?? null,
        startDate: s?.start || s?.es || null,
        finishDate: s?.finish || s?.ef || null,
        isCritical: !!s?.isCritical,
      };
    }).filter((e: any) => e.startDate || e.finishDate || e.isMilestone);
    return { projectId, programmeId: prog.id, status: prog.status, startDate: prog.startDate, events, calendar: prog.ProgrammeCalendar };
  },

  async getPlanningSummary(actor: PublicUser, projectId: string) {
    const prog = await loadProgrammeForProject(actor, projectId);
    if (!prog) return { projectId, programmeId: null, available: false, reason: "No programme found for this project." };
    let execution: any = null;
    try {
      if (prog.status === "APPROVED") execution = await activityExecutionService.getProjectExecution(actor as any, prog.id);
    } catch {}
    const cal = await this.getCalendarEvents(actor, projectId);
    const today = new Date().toISOString().slice(0,10);
    const rows = (execution?.activities || cal.events.map((e:any)=>({ ...e, percentComplete:0, status:"NOT_STARTED", plannedStartDate:e.startDate, plannedFinishDate:e.finishDate, activityId:e.activityId }))).map((a:any)=>{
      const plannedFinish = a.plannedFinishDate || a.finishDate || null;
      const finishStr = plannedFinish ? new Date(plannedFinish).toISOString().slice(0,10) : null;
      const notDone = (a.status || "NOT_STARTED") !== "COMPLETED";
      const overdue = !!(notDone && finishStr && finishStr < today);
      const upcoming = !!(notDone && finishStr && finishStr >= today && finishStr <= new Date(Date.now()+14*86400000).toISOString().slice(0,10));
      return { ...a, overdue, upcoming };
    });
    const total = rows.length;
    const completed = rows.filter((r:any)=>r.status==="COMPLETED").length;
    const inProgress = rows.filter((r:any)=>r.status==="IN_PROGRESS").length;
    const notStarted = rows.filter((r:any)=>!r.status || r.status==="NOT_STARTED").length;
    const overdue = rows.filter((r:any)=>r.overdue).length;
    const upcoming = rows.filter((r:any)=>r.upcoming).length;
    const avg = total ? Math.round(rows.reduce((s:number,r:any)=>s+(Number(r.percentComplete)||0),0)/total) : 0;
    const forecastDates = rows.map((r:any)=>r.plannedFinishDate||r.finishDate).filter(Boolean).map((d:any)=>new Date(d).getTime());
    const forecastCompletionDate = forecastDates.length ? new Date(Math.max(...forecastDates)).toISOString() : null;
    return {
      projectId, programmeId: prog.id, status: prog.status, available: true,
      summary: { total, completed, inProgress, notStarted, overdue, upcoming, averagePercentComplete: avg },
      forecastCompletionDate,
      forecastLabel: "Calculated forecast from the current programme schedule/execution data. This is not a contractual completion date and does not approve EOT, payment, escrow release, or completion.",
      activities: rows,
    };
  },
};
