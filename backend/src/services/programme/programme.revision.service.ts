import { prisma } from "../../repositories/prisma";
import { programmeRevisionRepository as revRepo } from "./programme.revision.repository";
import { programmeRevisionAuthorizationPolicy } from "./programme.revision.authorization";
import { programmeSchedulingService } from "./scheduling.service";
import { programmeCalendarService } from "./calendar.service";
import { ProgrammeRevisionStatus } from "@prisma/client";

function buildCalendarConfigFromRevCalendar(cal: any) {
  const tz = cal?.timezone ?? "UTC";
  const workingDays = Array.isArray(cal?.workingDays) && cal.workingDays.length > 0 ? cal.workingDays : [1, 2, 3, 4, 5];
  const holidays: string[] = [];
  if (Array.isArray(cal?.holidays)) {
    for (const h of cal.holidays) {
      if (h?.date) {
        try { holidays.push(new Date(h.date).toISOString().slice(0, 10)); } catch (_) {}
      }
    }
  }
  const exceptions: Record<string, boolean> = {};
  if (Array.isArray(cal?.exceptions)) {
    for (const e of cal.exceptions) {
      if (e?.date) {
        try { exceptions[new Date(e.date).toISOString().slice(0, 10)] = Boolean(e.isWorking); } catch (_) {}
      }
    }
  }
  return { timezone: tz, workingDays, holidays, exceptions };
}

function buildCalendarConfigFromBaselineSnapshot(snapshot: any) {
  const cal = snapshot?.calendar;
  const tz = cal?.timezone ?? "UTC";
  const workingDays = Array.isArray(cal?.workingDays) && cal.workingDays.length > 0 ? cal.workingDays : [1, 2, 3, 4, 5];
  const holidays: string[] = Array.isArray(cal?.holidays) ? cal.holidays.map((h: any) => (typeof h === "string" ? h : h?.date ? new Date(h.date).toISOString().slice(0, 10) : null)).filter(Boolean) : [];
  const exceptions: Record<string, boolean> = {};
  if (Array.isArray(cal?.exceptions)) {
    for (const e of cal.exceptions) {
      if (e?.date) {
        try { exceptions[new Date(e.date).toISOString().slice(0, 10)] = Boolean(e.isWorking); } catch (_) {}
      }
    }
  }
  return { timezone: tz, workingDays, holidays, exceptions };
}

export const programmeRevisionService = {
  async createRevisionFromCurrentBaseline(actor: any, programmeId: string) {
    const prog: any = await revRepo.findProgrammeById(programmeId);
    if (!prog) throw new Error("NOT_FOUND");
    const project = prog.project;
    const ctx = {
      projectId: prog.projectId,
      assignedContractorId: project?.contractorId,
      homeownerId: project?.clientId || project?.homeownerId,
      clientId: project?.clientId,
      programmeId: prog.id,
    };
    if (!programmeRevisionAuthorizationPolicy.canCreateRevision(actor, ctx)) throw new Error("FORBIDDEN");
    if (!prog.currentApprovedBaselineId) throw new Error("NO_CURRENT_BASELINE");
    const baseline = await revRepo.findBaselineById(prog.currentApprovedBaselineId);
    if (!baseline || baseline.programmeId !== prog.id) throw new Error("INVALID_BASELINE_OWNERSHIP");
    const snapshot: any = baseline.snapshot || {};
    const revisionNumber = await revRepo.getNextRevisionNumber(prog.id);
    const revision = await revRepo.createRevision({
      programmeId: prog.id,
      revisionNumber,
      baseBaselineId: baseline.id,
      status: "DRAFT" as ProgrammeRevisionStatus,
      createdBy: actor.userId || actor.id,
      version: 1,
      programmeStartDate: prog.startDate || snapshot?.metadata?.startDate ? new Date(prog.startDate || snapshot?.metadata?.startDate) : null,
    });
    // Copy activities
    const srcActivities = Array.isArray(snapshot.activities) ? snapshot.activities : [];
    const actMap = new Map<string, string>();
    // Create activities with sourceActivityId
    const actsToCreate: any[] = [];
    for (const sa of srcActivities) {
      const newId = require("crypto").randomUUID ? require("crypto").randomUUID() : Math.random().toString(36).slice(2);
      actMap.set(sa.id, newId);
      actsToCreate.push({
        id: newId,
        revisionId: revision.id,
        sourceActivityId: sa.id,
        name: sa.name,
        durationDays: sa.durationDays ?? 0,
        isMilestone: sa.isMilestone ?? false,
        parentId: sa.parentId ? null : null, // will remap after
        wbsCode: sa.wbsCode || null,
        calendarId: sa.calendarId || null,
        sequence: sa.sequence || null,
      });
    }
    // remap parents
    if (actsToCreate.length > 0) {
      await prisma.programmeRevisionActivity.createMany({ data: actsToCreate });
      // fix parents
      for (const sa of srcActivities) {
        if (sa.parentId && actMap.has(sa.parentId) && actMap.has(sa.id)) {
          await prisma.programmeRevisionActivity.update({ where: { id: actMap.get(sa.id)! }, data: { parentId: actMap.get(sa.parentId)! } });
        }
      }
    }
    // Copy dependencies
    const srcDeps = Array.isArray(snapshot.dependencies) ? snapshot.dependencies : [];
    const depsToCreate: any[] = [];
    for (const sd of srcDeps) {
      const pred = sd.predecessorId ?? sd.predecessorActivityId ?? sd.predecessor;
      const succ = sd.successorId ?? sd.successorActivityId ?? sd.successor;
      const p = actMap.get(pred);
      const s = actMap.get(succ);
      if (p && s) {
        depsToCreate.push({
          id: require("crypto").randomUUID(),
          revisionId: revision.id,
          predecessorId: p,
          successorId: s,
          type: sd.type || "FS",
          offsetWorkingDays: sd.offsetWorkingDays ?? 0,
        });
      }
    }
    if (depsToCreate.length > 0) {
      await prisma.programmeRevisionDependency.createMany({ data: depsToCreate });
    }
    // Copy calendar
    const srcCal = snapshot.calendar;
    if (srcCal) {
      const rCal = await prisma.programmeRevisionCalendar.create({
        data: {
          revisionId: revision.id,
          timezone: srcCal.timezone || "UTC",
          workingDays: Array.isArray(srcCal.workingDays) ? srcCal.workingDays : [1,2,3,4,5],
        },
      });
      const hols = Array.isArray(srcCal.holidays) ? srcCal.holidays : [];
      const holsToCreate: any[] = [];
      for (const h of hols) {
        try {
          holsToCreate.push({ id: require("crypto").randomUUID(), calendarId: rCal.id, date: new Date(typeof h === "string" ? h : h.date) });
        } catch (_) {}
      }
      if (holsToCreate.length > 0) await prisma.programmeRevisionHoliday.createMany({ data: holsToCreate });
      const exs = Array.isArray(srcCal.exceptions) ? srcCal.exceptions : [];
      const exsToCreate: any[] = [];
      for (const e of exs) {
        try {
          exsToCreate.push({ id: require("crypto").randomUUID(), calendarId: rCal.id, date: new Date(e.date), isWorking: Boolean(e.isWorking) });
        } catch (_) {}
      }
      if (exsToCreate.length > 0) await prisma.programmeRevisionException.createMany({ data: exsToCreate });
    } else {
      await prisma.programmeRevisionCalendar.create({ data: { revisionId: revision.id, timezone: "UTC", workingDays: [1,2,3,4,5] } });
    }
    // Copy milestones
    const srcMil = Array.isArray(snapshot.milestones) ? snapshot.milestones : [];
    const milToCreate: any[] = [];
    for (const m of srcMil) {
      milToCreate.push({ id: require("crypto").randomUUID(), revisionId: revision.id, activityId: m.activityId ? actMap.get(m.activityId) || null : null, name: m.name });
    }
    if (milToCreate.length > 0) await prisma.programmeRevisionMilestone.createMany({ data: milToCreate });
    await revRepo.createRevisionEvent({ id: require("crypto").randomUUID(), revisionId: revision.id, eventType: "CREATED", actorId: actor.userId || actor.id, details: { baseBaselineId: baseline.id } });
    return revRepo.findRevisionWithFull(revision.id);
  },

  async updateDraftRevision(actor: any, revisionId: string, updates: any) {
    const rev: any = await revRepo.findRevisionWithFull(revisionId);
    if (!rev) throw new Error("NOT_FOUND");
    const prog: any = rev.programme;
    const project = prog.project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    if (!programmeRevisionAuthorizationPolicy.canManageDraftRevision(actor, ctx)) throw new Error("FORBIDDEN");
    if (rev.status !== "DRAFT") throw new Error("REVISION_NOT_EDITABLE");
    if (updates.version === undefined || updates.version === null) throw new Error("MISSING_REVISION_VERSION");
    if (updates.version !== rev.version) throw new Error("STALE_REVISION_VERSION");
    // Validate activities
    const activities = updates.activities || [];
    const actIds = new Set(activities.map((a: any) => a.id));
    // parent membership
    for (const a of activities) {
      if (a.parentId) {
        if (!actIds.has(a.parentId)) throw new Error("INVALID_PARENT");
        if (a.parentId === a.id) throw new Error("INVALID_PARENT");
      }
    }
    // deps
    const deps = updates.dependencies || [];
    for (const d of deps) {
      if (d.predecessorId === d.successorId) throw new Error("SELF_DEPENDENCY");
      if (!actIds.has(d.predecessorId) || !actIds.has(d.successorId)) throw new Error("DEPENDENCY_OUTSIDE_REVISION");
    }
    // cycle check
    if (deps.length > 0 && activities.length > 0) {
      const succ: any = {}; activities.forEach((a:any)=>succ[a.id]=[]);
      deps.forEach((d:any)=>succ[d.predecessorId].push(d.successorId));
      const color:any={}; const dfs=(n:string)=>{color[n]=1; for(const m of (succ[n]||[])){if(color[m]===1) throw new Error("CIRCULAR_DEPENDENCY"); if(!color[m]) dfs(m);} color[n]=2;};
      activities.forEach((a:any)=>{if(!color[a.id]) dfs(a.id);});
    }
    // Replace data in transaction
    return await prisma.$transaction(async (tx: any) => {
      // get calendar id first
      const calBefore = await tx.programmeRevisionCalendar.findUnique({ where: { revisionId } });
      await tx.programmeRevisionDependency.deleteMany({ where: { revisionId } });
      await tx.programmeRevisionActivity.deleteMany({ where: { revisionId } });
      if (calBefore?.id) {
        await tx.programmeRevisionHoliday.deleteMany({ where: { calendarId: calBefore.id } });
        await tx.programmeRevisionException.deleteMany({ where: { calendarId: calBefore.id } });
      }
      await tx.programmeRevisionMilestone.deleteMany({ where: { revisionId } });
      // recreate
      if (activities.length > 0) {
        const actData = activities.map((a:any)=>({
          id: a.id || require("crypto").randomUUID(),
          revisionId,
          sourceActivityId: a.sourceActivityId || null,
          name: a.name,
          durationDays: a.durationDays ?? 0,
          isMilestone: a.isMilestone ?? false,
          parentId: a.parentId || null,
          wbsCode: a.wbsCode || null,
          calendarId: a.calendarId || null,
          sequence: a.sequence || null,
          startDate: a.startDate ? new Date(a.startDate) : null,
          finishDate: a.finishDate ? new Date(a.finishDate) : null,
          notes: a.notes || null,
        }));
        await tx.programmeRevisionActivity.createMany({ data: actData });
      }
      if (deps.length > 0) {
        const depData = deps.map((d:any)=>({
          id: require("crypto").randomUUID(),
          revisionId,
          predecessorId: d.predecessorId,
          successorId: d.successorId,
          type: d.type || "FS",
          offsetWorkingDays: d.offsetWorkingDays ?? 0,
        }));
        await tx.programmeRevisionDependency.createMany({ data: depData });
      }
      let rCal = await tx.programmeRevisionCalendar.findUnique({ where: { revisionId } });
      const calUp = updates.calendar || {};
      if (!rCal) {
        rCal = await tx.programmeRevisionCalendar.create({ data: { revisionId, timezone: calUp.timezone || "UTC", workingDays: Array.isArray(calUp.workingDays) ? calUp.workingDays : [1,2,3,4,5] } });
      } else {
        rCal = await tx.programmeRevisionCalendar.update({ where: { id: rCal.id }, data: { timezone: calUp.timezone, workingDays: Array.isArray(calUp.workingDays) ? calUp.workingDays : rCal.workingDays } });
      }
      if (Array.isArray(calUp.holidays)) {
        const hdata = calUp.holidays.map((h:any)=>({ id: require("crypto").randomUUID(), calendarId: rCal.id, date: new Date(typeof h === "string" ? h : h.date) }));
        if (hdata.length>0) await tx.programmeRevisionHoliday.createMany({ data: hdata });
      }
      if (Array.isArray(calUp.exceptions)) {
        const edata = calUp.exceptions.map((e:any)=>({ id: require("crypto").randomUUID(), calendarId: rCal.id, date: new Date(e.date), isWorking: Boolean(e.isWorking) }));
        if (edata.length>0) await tx.programmeRevisionException.createMany({ data: edata });
      }
      if (Array.isArray(updates.milestones)) {
        const mdata = updates.milestones.map((m:any)=>({ id: require("crypto").randomUUID(), revisionId, activityId: m.activityId || null, name: m.name }));
        if (mdata.length>0) await tx.programmeRevisionMilestone.createMany({ data: mdata });
      }
      const updated = await tx.programmeRevision.update({ where: { id: revisionId, version: rev.version }, data: { programmeStartDate: updates.programmeStartDate ? new Date(updates.programmeStartDate) : rev.programmeStartDate, version: rev.version + 1 } });
      return tx.programmeRevision.findUnique({ where: { id: revisionId }, include: { activities: true, dependencies: true, calendar: { include: { holidays: true, exceptions: true } }, milestones: true } });
    });
  },
};

export const programmeRevisionServiceExt = {
  async submitRevision(actor: any, revisionId: string) {
    const rev: any = await revRepo.findRevisionWithFull(revisionId);
    if (!rev) throw new Error("NOT_FOUND");
    const prog: any = rev.programme;
    const project = prog.project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    if (!programmeRevisionAuthorizationPolicy.canSubmitWithdrawDraft(actor, ctx)) throw new Error("FORBIDDEN");
    if (rev.status !== "DRAFT") throw new Error("INVALID_STATE");
    // validate schedule
    const acts = (rev.activities || []).map((a: any) => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone }));
    const deps = (rev.dependencies || []).map((d: any) => ({ predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: d.offsetWorkingDays }));
    const cal = rev.calendar ? buildCalendarConfigFromRevCalendar(rev.calendar) : { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: {} };
    const start = rev.programmeStartDate || prog.startDate || new Date();
    try {
      programmeSchedulingService.schedule(acts, deps, cal as any, new Date(start));
    } catch (e: any) {
      throw e;
    }
    const updated = await prisma.$transaction(async (tx: any) => {
      const r = await tx.programmeRevision.update({ where: { id: revisionId }, data: { status: "SUBMITTED" as ProgrammeRevisionStatus, submittedBy: actor.userId || actor.id, submittedAt: new Date() } });
      await tx.programmeRevisionEvent.create({ data: { id: require("crypto").randomUUID(), revisionId, eventType: "SUBMITTED", actorId: actor.userId || actor.id, details: {} } });
      return r;
    });
    return updated;
  },

  async withdrawRevision(actor: any, revisionId: string) {
    const rev: any = await revRepo.findRevisionWithFull(revisionId);
    if (!rev) throw new Error("NOT_FOUND");
    const prog: any = rev.programme;
    const project = prog.project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    if (!programmeRevisionAuthorizationPolicy.canSubmitWithdrawDraft(actor, ctx) && actor.role !== "ADMIN") throw new Error("FORBIDDEN");
    if (rev.status !== "DRAFT" && rev.status !== "SUBMITTED") throw new Error("INVALID_STATE");
    const updated = await prisma.$transaction(async (tx: any) => {
      const r = await tx.programmeRevision.update({ where: { id: revisionId }, data: { status: "WITHDRAWN" as ProgrammeRevisionStatus } });
      await tx.programmeRevisionEvent.create({ data: { id: require("crypto").randomUUID(), revisionId, eventType: "WITHDRAWN", actorId: actor.userId || actor.id, details: {} } });
      return r;
    });
    return updated;
  },

  async rejectRevision(actor: any, revisionId: string, decisionReason?: string) {
    const rev: any = await revRepo.findRevisionWithFull(revisionId);
    if (!rev) throw new Error("NOT_FOUND");
    const prog: any = rev.programme;
    const project = prog.project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    if (!programmeRevisionAuthorizationPolicy.canApproveRejectRevision(actor, ctx)) throw new Error("FORBIDDEN");
    if (rev.status !== "SUBMITTED") throw new Error("INVALID_STATE");
    const updated = await prisma.$transaction(async (tx: any) => {
      const r = await tx.programmeRevision.update({ where: { id: revisionId }, data: { status: "REJECTED" as ProgrammeRevisionStatus, reviewedBy: actor.userId || actor.id, reviewedAt: new Date(), decisionReason } });
      await tx.programmeRevisionEvent.create({ data: { id: require("crypto").randomUUID(), revisionId, eventType: "REJECTED", actorId: actor.userId || actor.id, details: { decisionReason } } });
      return r;
    });
    return updated;
  },
};

export const programmeRevisionApprovalService = {
  async approveRevision(actor: any, revisionId: string) {
    return await prisma.$transaction(async (tx: any) => {
      const rev = await tx.programmeRevision.findUnique({
        where: { id: revisionId },
        include: {
          programme: { include: { project: true, currentApprovedBaseline: true } },
          baseBaseline: true,
          activities: true,
          dependencies: true,
          calendar: { include: { holidays: true, exceptions: true } },
          milestones: true,
        },
      });
      if (!rev) throw new Error("NOT_FOUND");
      if (rev.status !== "SUBMITTED") throw new Error("INVALID_STATE");
      const prog = rev.programme;
      const project = prog.project;
      const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
      if (!programmeRevisionAuthorizationPolicy.canApproveRejectRevision(actor, ctx)) throw new Error("FORBIDDEN");
      // verify source baseline still current
      if (!prog.currentApprovedBaselineId || prog.currentApprovedBaselineId !== rev.baseBaselineId) {
        throw new Error("SOURCE_BASELINE_NOT_CURRENT");
      }
      // revalidate and recalculate
      const acts = (rev.activities || []).map((a: any) => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone }));
      const deps = (rev.dependencies || []).map((d: any) => ({ predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: d.offsetWorkingDays }));
      const cal = rev.calendar ? buildCalendarConfigFromRevCalendar(rev.calendar) : { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: {} };
      const start = rev.programmeStartDate || prog.startDate || new Date();
      try {
        programmeSchedulingService.schedule(acts, deps, cal as any, new Date(start));
      } catch (e: any) {
        throw e;
      }
      // create immutable baseline snapshot
      const snapshot = {
        metadata: { status: "REVISION_APPROVED", revisionId: rev.id, revisionNumber: rev.revisionNumber },
        activities: rev.activities,
        dependencies: rev.dependencies,
        calendar: rev.calendar,
        milestones: rev.milestones,
      };
      const baseline = await tx.programmeBaseline.create({
        data: {
          programmeId: prog.id,
          snapshot,
          revisionId: rev.id,
        },
      });
      await tx.programmeRevision.update({
        where: { id: revisionId },
        data: { status: "APPROVED" as ProgrammeRevisionStatus, reviewedBy: actor.userId || actor.id, reviewedAt: new Date() },
      });
      const advanced = await tx.projectProgramme.updateMany({
        where: { id: prog.id, currentApprovedBaselineId: rev.baseBaselineId },
        data: { currentApprovedBaselineId: baseline.id, startDate: rev.programmeStartDate || prog.startDate },
      });
      if (advanced.count !== 1) throw new Error("SOURCE_BASELINE_NOT_CURRENT");
      await tx.programmeRevisionEvent.create({
        data: { id: require("crypto").randomUUID(), revisionId, eventType: "APPROVED", actorId: actor.userId || actor.id, details: { baselineId: baseline.id } },
      });
      return { revisionId, baselineId: baseline.id };
    });
  },
};
