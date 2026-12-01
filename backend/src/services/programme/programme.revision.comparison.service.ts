import { prisma } from "../../repositories/prisma";
import { programmeSchedulingService } from "./scheduling.service";
import { programmeRevisionAuthorizationPolicy } from "./programme.revision.authorization";

function toDateOnlyString(d: any): string | null {
  if (!d) return null;
  try {
    const date = new Date(d);
    if (isNaN(date.getTime())) return null;
    return date.toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

function normalizeCalendar(cal: any) {
  if (!cal) return { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: {} };
  const holidays: string[] = [];
  const hols = cal.holidays ?? [];
  for (const h of hols) {
    if (typeof h === "string") {
      const s = toDateOnlyString(h);
      if (s) holidays.push(s);
    } else if (h?.date) {
      const s = toDateOnlyString(h.date);
      if (s) holidays.push(s);
    }
  }
  const exceptions: Record<string, boolean> = {};
  if (cal.exceptions && Array.isArray(cal.exceptions)) {
    for (const e of cal.exceptions) {
      if (e?.date) {
        const s = toDateOnlyString(e.date);
        if (s) exceptions[s] = Boolean(e.isWorking);
      }
    }
  } else if (cal.exceptions && typeof cal.exceptions === "object") {
    Object.keys(cal.exceptions).forEach((k) => {
      exceptions[k] = Boolean((cal.exceptions as any)[k]);
    });
  }
  return {
    timezone: cal.timezone || "UTC",
    workingDays: Array.isArray(cal.workingDays) ? [...cal.workingDays].sort((a: any, b: any) => a - b) : [1, 2, 3, 4, 5],
    holidays: [...new Set(holidays)].sort(),
    exceptions,
  };
}

function activityKey(a: any): string {
  if (a?.sourceActivityId) return a.sourceActivityId;
  if (a?.id) return a.id;
  if (a?.name) return a.name;
  return JSON.stringify(a);
}

function depKey(d: any): string {
  const pred = d?.predecessorId ?? d?.predecessorActivityId ?? d?.predecessor;
  const succ = d?.successorId ?? d?.successorActivityId ?? d?.successor;
  const type = d?.type ?? "FS";
  return `${pred}|${succ}|${type}`;
}

function milestoneKey(m: any): string {
  if (m?.id) return m.id;
  if (m?.name && m?.activityId) return `${m.name}|${m.activityId}`;
  if (m?.name) return m.name;
  return JSON.stringify(m);
}

export const programmeRevisionComparisonService = {
  async compareRevision(revisionId: string, actor: any) {
    const rev: any = await prisma.programmeRevision.findUnique({
      where: { id: revisionId },
      include: {
        ProjectProgramme: { include: { Project: true, ProgrammeBaseline: { orderBy: { createdAt: "desc" } } } },
        ProgrammeBaseline: true,
        ProgrammeRevisionActivity: { orderBy: { id: "asc" } },
        ProgrammeRevisionDependency: true,
        ProgrammeRevisionCalendar: { include: { ProgrammeRevisionHoliday: true, ProgrammeRevisionException: true } },
        ProgrammeRevisionMilestone: true,
      },
    });
    if (!rev) throw new Error("NOT_FOUND");
    const prog = rev.ProjectProgramme;
    const project = prog.Project;
    if (!project) throw new Error("NOT_FOUND");

    const ctx = {
      projectId: prog.projectId,
      assignedContractorId: project?.contractorId,
      homeownerId: project?.clientId || project?.homeownerId,
      clientId: project?.clientId,
    };

    if (!programmeRevisionAuthorizationPolicy.canReadRevision(actor, ctx)) {
      throw new Error("FORBIDDEN");
    }

    const baseline: any = rev.ProgrammeBaseline;
    if (!baseline) throw new Error("SOURCE_BASELINE_MISSING");

    const baseSnapshot = baseline?.snapshot ?? {};
    const baseActivities = Array.isArray(baseSnapshot.activities) ? baseSnapshot.activities : [];
    const baseDeps = Array.isArray(baseSnapshot.dependencies) ? baseSnapshot.dependencies : [];
    const baseCalRaw = baseSnapshot.calendar ?? {};
    const baseMilestones = Array.isArray(baseSnapshot.milestones) ? baseSnapshot.milestones : [];

    const revActivities = rev.ProgrammeRevisionActivity ?? [];
    const revDeps = rev.ProgrammeRevisionDependency ?? [];
    const revCalRaw = rev.ProgrammeRevisionCalendar
      ? {
          timezone: rev.ProgrammeRevisionCalendar.timezone,
          workingDays: rev.ProgrammeRevisionCalendar.workingDays,
          holidays: (rev.ProgrammeRevisionCalendar.ProgrammeRevisionHoliday ?? []).map((h: any) => ({ date: h.date })),
          exceptions: (rev.ProgrammeRevisionCalendar.ProgrammeRevisionException ?? []).map((e: any) => ({ date: e.date, isWorking: e.isWorking })),
        }
      : {};

    const baseCal = normalizeCalendar(baseCalRaw);
    const revCal = normalizeCalendar(revCalRaw);

    // Build identity maps early
    const baseOrigToKey = new Map<string, string>();
    for (const a of baseActivities) {
      const k = activityKey(a);
      if (a?.id) baseOrigToKey.set(String(a.id), k);
      if (a?.sourceActivityId) baseOrigToKey.set(String(a.sourceActivityId), k);
      baseOrigToKey.set(k, k);
    }
    const revOrigToKey = new Map<string, string>();
    for (const a of revActivities) {
      const k = activityKey(a);
      if ((a as any)?.id) revOrigToKey.set(String((a as any).id), k);
      if ((a as any)?.sourceActivityId) revOrigToKey.set(String((a as any).sourceActivityId), k);
      revOrigToKey.set(k, k);
    }


    const baseById = new Map<string, any>();
    for (const a of baseActivities) {
      baseById.set(activityKey(a), a);
    }
    const revById = new Map<string, any>();
    for (const a of revActivities) {
      revById.set(activityKey(a), a);
    }

    const activityChanges: any[] = [];
    let added = 0, removed = 0, modified = 0, unchanged = 0;
    const compareFields = ["name", "description", "type", "activityType", "isMilestone", "durationDays", "wbsCode", "parentId", "sequence", "calendarId", "notes"];
    for (const [id, raRaw] of revById) {
      const ra: any = raRaw;
      const ba: any = baseById.get(id);
      if (!ba) {
        activityChanges.push({ identity: id, status: "ADDED", proposed: ra });
        added++;
      } else {
        const changedFields: any[] = [];
        for (const k of compareFields) {
          let bv: any = ba[k];
          let rv: any = ra[k];
          if (bv === undefined || bv === null) bv = undefined;
          if (rv === undefined || rv === null) rv = undefined;
          // normalize defaults
          if (k === 'isMilestone') { if (bv === undefined) bv = false; if (rv === undefined) rv = false; }
          if (k === 'durationDays') { if (bv === undefined) bv = 0; if (rv === undefined) rv = 0; }
          if (k === 'sequence') { if (bv === undefined || bv === null) bv = undefined; if (rv === undefined || rv === null) rv = undefined; }
          if (JSON.stringify(bv) !== JSON.stringify(rv)) {
            changedFields.push({ field: k, old: ba[k], proposed: ra[k] });
          }
        }
        if (changedFields.length) {
          activityChanges.push({ identity: id, status: "MODIFIED", changes: changedFields, baseline: ba, proposed: ra });
          modified++;
        } else {
          activityChanges.push({ identity: id, status: "UNCHANGED" });
          unchanged++;
        }
      }
    }
    for (const [id, baRaw] of baseById) {
      if (!revById.has(id)) {
        activityChanges.push({ identity: id, status: "REMOVED", baseline: baRaw });
        removed++;
      }
    }
    activityChanges.sort((a: any, b: any) => String(a.identity).localeCompare(String(b.identity)));

    const baseDepMap = new Map<string, any>();
    for (const d of baseDeps) baseDepMap.set(depKey(d), d);
    const revDepMap = new Map<string, any>();
    for (const d of revDeps) revDepMap.set(depKey(d), d);
    const depChanges: any[] = [];
    let dAdded = 0, dRemoved = 0, dModified = 0, dUnchanged = 0;
    for (const [k, rdRaw] of revDepMap) {
      const rd: any = rdRaw;
      let bd: any = baseDepMap.get(k);
      if (!bd) {
        const predR = rd.predecessorId ?? rd.predecessorActivityId ?? rd.predecessor;
        const succR = rd.successorId ?? rd.successorActivityId ?? rd.successor;
        for (const [bk, bv] of baseDepMap) {
          const predB = bv.predecessorId ?? bv.predecessorActivityId ?? bv.predecessor;
          const succB = bv.successorId ?? bv.successorActivityId ?? bv.successor;
          const predRM = revOrigToKey.get(String(predR)) || predR;
          const succRM = revOrigToKey.get(String(succR)) || succR;
          const predBMm = baseOrigToKey.get(String(predB));
          const succBMm = baseOrigToKey.get(String(succB));
          if ((predRM === predBMm || predRM === String(predB) || String(predB) === String(predR)) && 
              (succRM === succBMm || succRM === String(succB) || String(succB) === String(succR)) &&
              ((bv.type||rd.type) === (rd.type||bv.type))) {
            bd = bv;
            break;
          }
        }
      }
      if (!bd) {
        depChanges.push({ key: k, status: "ADDED", proposed: rd });
        dAdded++;
      } else {
        const changed: any[] = [];
        if ((bd.offsetWorkingDays ?? 0) !== (rd.offsetWorkingDays ?? 0)) {
          changed.push({ field: "offsetWorkingDays", old: bd.offsetWorkingDays ?? 0, proposed: rd.offsetWorkingDays ?? 0 });
        }
        if ((bd.type || "FS") !== (rd.type || "FS")) {
          changed.push({ field: "type", old: bd.type, proposed: rd.type });
        }
        if (changed.length) {
          depChanges.push({ key: k, status: "MODIFIED", changes: changed, baseline: bd, proposed: rd });
          dModified++;
        } else {
          depChanges.push({ key: k, status: "UNCHANGED" });
          dUnchanged++;
        }
      }
    }
    for (const [k, bdRaw] of baseDepMap) {
      if (!revDepMap.has(k)) {
        depChanges.push({ key: k, status: "REMOVED", baseline: bdRaw });
        dRemoved++;
      }
    }
    depChanges.sort((a: any, b: any) => String(a.key).localeCompare(String(b.key)));

    const calChanges: any = {};
    if (baseCal.timezone !== revCal.timezone) calChanges.timezone = { old: baseCal.timezone, proposed: revCal.timezone };
    if (JSON.stringify(baseCal.workingDays) !== JSON.stringify(revCal.workingDays)) calChanges.workingDays = { old: baseCal.workingDays, proposed: revCal.workingDays };
    const baseHolSet = new Set(baseCal.holidays);
    const revHolSet = new Set(revCal.holidays);
    const holAdded = [...revHolSet].filter((h) => !baseHolSet.has(h)).sort();
    const holRemoved = [...baseHolSet].filter((h) => !revHolSet.has(h)).sort();
    if (holAdded.length || holRemoved.length) calChanges.holidays = { added: holAdded, removed: holRemoved };
    const allExKeys = new Set([...Object.keys(baseCal.exceptions || {}), ...Object.keys(revCal.exceptions || {})]);
    const exChanges: any[] = [];
    for (const k of [...allExKeys].sort()) {
      if ((baseCal.exceptions?.[k]) !== (revCal.exceptions?.[k])) {
        exChanges.push({ date: k, old: baseCal.exceptions?.[k], proposed: revCal.exceptions?.[k] });
      }
    }
    if (exChanges.length) calChanges.exceptions = exChanges;

    const baseMsMap = new Map<string, any>();
    for (const m of baseMilestones) baseMsMap.set(milestoneKey(m), m);
    const revMsMap = new Map<string, any>();
    for (const m of rev.milestones) revMsMap.set(milestoneKey(m), m);
    const msChanges: any[] = [];
    for (const [id, rmRaw] of revMsMap) {
      const rm: any = rmRaw;
      const bm = baseMsMap.get(id);
      if (!bm) {
        msChanges.push({ identity: id, status: "ADDED", proposed: rm });
      } else {
        const changed: any[] = [];
        for (const k of ["name", "activityId", "date", "plannedDate"]) {
          if (Object.prototype.hasOwnProperty.call(bm, k) || Object.prototype.hasOwnProperty.call(rm, k)) {
            if (JSON.stringify(bm[k]) !== JSON.stringify(rm[k])) changed.push({ field: k, old: bm[k], proposed: rm[k] });
          }
        }
        if (changed.length) msChanges.push({ identity: id, status: "MODIFIED", changes: changed, baseline: bm, proposed: rm });
        else msChanges.push({ identity: id, status: "UNCHANGED" });
      }
    }
    for (const [id, bmRaw] of baseMsMap) {
      if (!revMsMap.has(id)) msChanges.push({ identity: id, status: "REMOVED", baseline: bmRaw });
    }
    msChanges.sort((a: any, b: any) => String(a.identity).localeCompare(String(b.identity)));

    const baseConfig: any = { timezone: baseCal.timezone, workingDays: baseCal.workingDays, holidays: baseCal.holidays, exceptions: baseCal.exceptions || {} };
    const revConfig: any = { timezone: revCal.timezone, workingDays: revCal.workingDays, holidays: revCal.holidays, exceptions: revCal.exceptions || {} };

    const baseActsForSched = baseActivities.map((a: any) => ({ id: activityKey(a), durationDays: a.durationDays ?? 0, isMilestone: a.isMilestone ?? false }));
    const baseDepForSched = baseDeps.map((d: any) => {
      const pred = d.predecessorId ?? d.predecessorActivityId ?? d.predecessor;
      const succ = d.successorId ?? d.successorActivityId ?? d.successor;
      return { predecessorId: baseOrigToKey.get(String(pred)) || pred, successorId: baseOrigToKey.get(String(succ)) || succ, type: d.type || "FS", offsetWorkingDays: d.offsetWorkingDays ?? 0 };
    });
    const revActsForSched = revActivities.map((a: any) => ({ id: activityKey(a), durationDays: a.durationDays ?? 0, isMilestone: a.isMilestone ?? false }));
    const revDepForSched = revDeps.map((d: any) => {
      const pred = d.predecessorId ?? d.predecessorActivityId ?? d.predecessor;
      const succ = d.successorId ?? d.successorActivityId ?? d.successor;
      return { predecessorId: revOrigToKey.get(String(pred)) || pred, successorId: revOrigToKey.get(String(succ)) || succ, type: d.type || "FS", offsetWorkingDays: d.offsetWorkingDays ?? 0 };
    });

    const baseStartDate = prog.startDate ? new Date(prog.startDate) : new Date();
    const revStartDate = rev.programmeStartDate ? new Date(rev.programmeStartDate) : baseStartDate;

    let baseSchedule: any = null, revSchedule: any = null;
    try {
      baseSchedule = programmeSchedulingService.schedule(baseActsForSched, baseDepForSched as any, baseConfig, baseStartDate);
    } catch (e: any) {
      baseSchedule = { error: e.message };
    }
    try {
      revSchedule = programmeSchedulingService.schedule(revActsForSched, revDepForSched as any, revConfig, revStartDate);
    } catch (e: any) {
      revSchedule = { error: e.message };
    }
    if (baseSchedule && baseSchedule.error) throw new Error(`BASELINE_SCHEDULE_ERROR: ${baseSchedule.error}`);
    if (revSchedule && revSchedule.error) throw new Error(`REVISION_SCHEDULE_ERROR: ${revSchedule.error}`);

    const baseCompletion = baseSchedule && !baseSchedule.error ? new Date(Math.max(...baseSchedule.map((a: any) => new Date(a.ef).getTime()))) : null;
    const revCompletion = revSchedule && !revSchedule.error ? new Date(Math.max(...revSchedule.map((a: any) => new Date(a.ef).getTime()))) : null;

    const baseBySchedId = new Map((baseSchedule || []).map((a: any) => [a.id, a]));
    const revBySchedId = new Map((revSchedule || []).map((a: any) => [a.id, a]));
    const scheduleMovements: any[] = [];
    const allSchedIds = new Set([...baseBySchedId.keys(), ...revBySchedId.keys()]);
    for (const id of [...allSchedIds].sort()) {
      const b: any = baseBySchedId.get(id);
      const r: any = revBySchedId.get(id);
      if (b && r) {
        const moved = b.es?.getTime?.() !== r.es?.getTime?.() || b.ef?.getTime?.() !== r.ef?.getTime?.();
        if (moved || b.isCritical !== r.isCritical || b.totalFloat !== r.totalFloat) {
          scheduleMovements.push({
            activityId: id,
            start: { old: b.es, proposed: r.es, moved: b.es?.getTime?.() !== r.es?.getTime?.() },
            finish: { old: b.ef, proposed: r.ef, moved: b.ef?.getTime?.() !== r.ef?.getTime?.() },
            critical: { old: b.isCritical, proposed: r.isCritical },
            float: { old: b.totalFloat, proposed: r.totalFloat },
          });
        }
      } else if (r && !b) {
        scheduleMovements.push({ activityId: id, status: "ADDED", proposed: r });
      } else if (b && !r) {
        scheduleMovements.push({ activityId: id, status: "REMOVED", baseline: b });
      }
    }

    const origCritical = baseSchedule && !baseSchedule.error ? baseSchedule.filter((a: any) => a.isCritical).map((a: any) => a.id).sort() : [];
    const propCritical = revSchedule && !revSchedule.error ? revSchedule.filter((a: any) => a.isCritical).map((a: any) => a.id).sort() : [];
    const origCriticalSet = new Set(origCritical);
    const propCriticalSet = new Set(propCritical);
    const newlyCritical = propCritical.filter((id: string) => !origCriticalSet.has(id));
    const noLongerCritical = origCritical.filter((id: string) => !propCriticalSet.has(id));
    const remainingCritical = propCritical.filter((id: string) => origCriticalSet.has(id));

    const origDuration = baseCompletion && baseStartDate ? Math.round((baseCompletion.getTime() - baseStartDate.getTime()) / 86400000) : null;
    const propDuration = revCompletion && revStartDate ? Math.round((revCompletion.getTime() - revStartDate.getTime()) / 86400000) : null;

    const changeDays = baseCompletion && revCompletion ? Math.round((revCompletion.getTime() - baseCompletion.getTime()) / 86400000) : null;
    const direction = changeDays === null ? null : changeDays > 0 ? "DELAY" : changeDays < 0 ? "ADVANCE" : "PRESERVE";

    return {
      programmeId: prog.id,
      revisionId: rev.id,
      revisionNumber: rev.revisionNumber,
      sourceBaselineId: baseline?.id,
      revisionStatus: rev.status,
      comparisonGeneratedAt: new Date().toISOString(),
      activitySummary: { added, removed, modified, unchanged },
      activities: { summary: { added, removed, modified, unchanged }, details: activityChanges },
      dependencySummary: { added: dAdded, removed: dRemoved, modified: dModified, unchanged: dUnchanged },
      dependencies: { summary: { added: dAdded, removed: dRemoved, modified: dModified, unchanged: dUnchanged }, details: depChanges },
      calendarChanges: calChanges,
      calendar: calChanges,
      milestoneChanges: msChanges,
      milestones: msChanges,
      scheduleImpact: { originalCompletionDate: baseCompletion, proposedCompletionDate: revCompletion, changeInCalendarDays: changeDays, direction, baseSchedule, revSchedule, movements: scheduleMovements },
      schedule: { originalCompletionDate: baseCompletion, proposedCompletionDate: revCompletion, changeInCalendarDays: changeDays, direction, baseSchedule, revSchedule, movements: scheduleMovements },
      criticalPathChanges: { originalCriticalActivityIds: origCritical, proposedCriticalActivityIds: propCritical, newlyCritical, noLongerCritical, activitiesNoLongerCritical: noLongerCritical, remainingCritical, originalCriticalPathDuration: origDuration, proposedCriticalPathDuration: propDuration },
      criticalPath: { original: origCritical, proposed: propCritical, newlyCritical, noLongerCritical, activitiesNoLongerCritical: noLongerCritical, remainingCritical, originalCriticalPathDuration: origDuration, proposedCriticalPathDuration: propDuration },
      overallCompletionDateImpact: { originalCompletionDate: baseCompletion, proposedCompletionDate: revCompletion, changeInCalendarDays: changeDays, direction },
    };
  },
};
