import { prisma } from "../repositories/prisma";
import { Request, Response } from "express";
import * as svc from "../services/programme/programme.service";
import { programmeRepository as repo } from "../services/programme/programme.repository";
import { programmeAuthorizationPolicy } from "../services/programme/programme.authorization";
import { programmeBaselineService } from "../services/programme/programme.baseline.service";

async function ensureCalendarEditable(req: Request, res: Response, programmeId: string) {
  const actor: any = (req as any).user || {};
  const prog = await prisma.projectProgramme.findUnique({ where: { id: programmeId } });
  if (!prog) { res.status(404).json({ error: "NOT_FOUND" }); return null; }
  const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
  const ctx: any = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId, programmeStatus: prog.status };
  if ((programmeAuthorizationPolicy as any).approvedImmutable && (programmeAuthorizationPolicy as any).approvedImmutable(ctx)) { res.status(403).json({ error: "FORBIDDEN" }); return null; }
  if (actor?.role === "HOMEOWNER" || actor?.role === "CLIENT") { res.status(403).json({ error: "FORBIDDEN" }); return null; }
  if (actor?.role === "CONTRACTOR") {
    const actorContractorId = actor.contractorId || (actor.contractor && actor.contractor.id);
    if (!actorContractorId || actorContractorId !== ctx.assignedContractorId) { res.status(403).json({ error: "FORBIDDEN" }); return null; }
    return prog;
  }
  if (actor?.role === "ADMIN") return prog;
  res.status(403).json({ error: "FORBIDDEN" }); return null;
}

export async function createProgramme(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const r = await svc.programmeService.createProgramme(actor, req.body.projectId, req.body.assignedContractorId, req.body.homeownerId, req.body.sourceTemplateVersionId);
    res.status(201).json(r);
  } catch (e: any) {
    if (e?.message === "MISSING_PROGRAMME_START_DATE") return res.status(400).json({ error: "MISSING_PROGRAMME_START_DATE" });
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getProgramme(req: Request, res: Response) {
  try {
    const p = await svc.getProgramme(req.params.projectId);
    if (!p) return res.status(404).json({ error: "NOT_FOUND" });
    res.json(p);
  } catch (e: any) {
    if (e?.message === "MISSING_PROGRAMME_START_DATE") return res.status(400).json({ error: "MISSING_PROGRAMME_START_DATE" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function submitProgramme(req: Request, res: Response) {
  const actor: any = (req as any).user || {};
  let projectId = req.body.projectId;
  let assignedContractorId = req.body.assignedContractorId;
  let homeownerId = req.body.homeownerId;
  if (!projectId || !assignedContractorId) {
    const prog = await prisma.projectProgramme.findUnique({ where: { id: req.params.programmeId } });
    if (prog) {
      projectId = projectId || prog.projectId;
      const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
      assignedContractorId = assignedContractorId || project?.contractorId;
      homeownerId = homeownerId || project?.clientId;
    }
  }
  try {
    const r = await svc.programmeService.submitProgramme(actor, req.params.programmeId, { projectId, assignedContractorId, homeownerId });
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "INVALID_STATE") return res.status(400).json({ error: e.message });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: e.message });
    return res.status(400).json({ error: e.message });
  }
}

export async function approveProgramme(req: Request, res: Response) {
  const actor: any = (req as any).user || {};
  let { projectId, assignedContractorId, homeownerId } = req.body || {};
  if (!projectId || !homeownerId) {
    const prog = await prisma.projectProgramme.findUnique({ where: { id: req.params.programmeId } });
    if (prog) {
      projectId = projectId || prog.projectId;
      const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
      assignedContractorId = assignedContractorId || project?.contractorId;
      homeownerId = homeownerId || project?.clientId || project?.homeownerId || actor.userId || actor.id;
    }
  }
  try {
    const r = await svc.programmeService.approveProgramme(actor, req.params.programmeId, { projectId, assignedContractorId, homeownerId });
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "INVALID_STATE") return res.status(400).json({ error: e.message });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: e.message });
    return res.status(400).json({ error: e.message });
  }
}

export async function rejectProgramme(req: Request, res: Response) {
  const actor: any = (req as any).user || {};
  let { projectId, assignedContractorId, homeownerId, reason } = req.body || {};
  if (!projectId) {
    const prog = await prisma.projectProgramme.findUnique({ where: { id: req.params.programmeId } });
    if (prog) {
      projectId = projectId || prog.projectId;
      const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
      assignedContractorId = assignedContractorId || project?.contractorId;
      homeownerId = homeownerId || project?.clientId || project?.homeownerId;
    }
  }
  try {
    const r = await svc.programmeService.rejectProgramme(actor, req.params.programmeId, { projectId, assignedContractorId, homeownerId }, reason);
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "INVALID_STATE") return res.status(400).json({ error: e.message });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: e.message });
    return res.status(400).json({ error: e.message });
  }
}

function pickActivityFields(body: any) {
  const out: any = {};
  if (body == null || typeof body !== "object") return out;
  for (const k of ["name","description","durationDays","isMilestone","parentId","responsibleLabel","responsibleWorkerId"]) if (body[k] !== undefined) out[k] = body[k];
  if (out.durationDays !== undefined) out.durationDays = Math.max(0, Math.trunc(Number(out.durationDays)||0));
  if (out.parentId === "") out.parentId = null;
  if (out.responsibleWorkerId === "") out.responsibleWorkerId = null;
  if (out.responsibleLabel === "") out.responsibleLabel = null;
  return out;
}

export async function addActivity(req: Request, res: Response) {
  try {
    const a = await svc.addActivity(req.params.programmeId, pickActivityFields(req.body));
    res.status(201).json(a);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function updateActivity(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const data = pickActivityFields(req.body);
    const a = await (svc as any).updateActivityAuthorized(actor, req.params.activityId, data);
    res.json(a);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "APPROVED_BASELINE_IMMUTABLE") return res.status(409).json({ error: "APPROVED_BASELINE_IMMUTABLE", message: "Approved programmes are edited through programme revisions, not by changing the approved baseline directly." });
    if (e?.message === "INVALID_WORKER_ASSIGNMENT") return res.status(400).json({ error: "INVALID_WORKER_ASSIGNMENT", message: "Responsible worker must be actively assigned to this project." });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function addDependency(req: Request, res: Response) {
  try {
    const d = await svc.addDependency(req.params.programmeId, req.body.predecessorId, req.body.successorId, req.body.type, req.body.offsetWorkingDays);
    res.status(201).json(d);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function removeDependency(req: Request, res: Response) {
  try {
    await svc.removeDependency(req.params.dependencyId);
    res.status(204).send();
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function recalculate(req: Request, res: Response) {
  try {
    const r = await svc.recalculateSchedule(req.params.programmeId, req.body?.config || {}, req.body?.startDate ? new Date(req.body.startDate) : (undefined as any));
    res.json(r);
  } catch (e: any) {
    if (e?.message === "MISSING_PROGRAMME_START_DATE") return res.status(400).json({ error: "MISSING_PROGRAMME_START_DATE" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function getSchedule(req: Request, res: Response) {
  try {
    const r = await svc.recalculateSchedule(req.params.programmeId, req.body?.config || {}, req.body?.startDate ? new Date(req.body.startDate) : (undefined as any));
    res.json(r);
  } catch (e: any) {
    if (e?.message === "MISSING_PROGRAMME_START_DATE") return res.status(400).json({ error: "MISSING_PROGRAMME_START_DATE" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function addComment(req: Request, res: Response) {
  try {
    const c = await (svc as any).addCommentDirect ? await (svc as any).addCommentDirect(req.params.programmeId, req.body.body) : null;
    res.status(201).json(c);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function listComments(req: Request, res: Response) {
  try {
    const p = await svc.getProgramme(req.params.projectId);
    res.json(p?.ProgrammeComment ?? []);
  } catch (e) {
    res.json([]);
  }
}
export async function getHistory(req: Request, res: Response) {
  try {
    const h = await (svc as any).getHistory ? await (svc as any).getHistory(req.params.programmeId) : [];
    res.json(h);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function listTemplates(req: Request, res: Response) {
  try {
    const t = await (await import("../services/programme/programme.service")).programmeTemplates.list((req as any).user, req.query.contractorId as string);
    res.json(t);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function createTemplate(req: Request, res: Response) {
  try {
    const t = await (await import("../services/programme/programme.service")).programmeTemplates.create((req as any).user, req.body.contractorId, req.body.name);
    res.status(201).json(t);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getCalendar(req: Request, res: Response) {
  try {
    // Allow both programmeId and calendarId lookup for flexibility
    const key = req.params.programmeId || req.params.calendarId;
    if (!key) return res.status(400).json({ error: "BAD_REQUEST" });
    let c = await prisma.programmeCalendar.findUnique({ where: { programmeId: key }, include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } });
    if (!c) {
      c = await prisma.programmeCalendar.findUnique({ where: { id: key }, include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } });
    }
    res.json(c);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function updateCalendar(req: Request, res: Response) {
  try {
    const prog = await prisma.projectProgramme.findUnique({ where: { id: req.params.programmeId } });
    if (!prog) return res.status(404).json({ error: "NOT_FOUND" });
    const actor: any = (req as any).user || {};
    const project: any = await prisma.project.findUnique({ where: { id: prog.projectId } });
    const ctx: any = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId, programmeStatus: prog.status as any };
    if ((programmeAuthorizationPolicy as any).approvedImmutable && (programmeAuthorizationPolicy as any).approvedImmutable(ctx)) return res.status(403).json({ error: "FORBIDDEN" });
    if (actor?.role === "HOMEOWNER" || actor?.role === "CLIENT") return res.status(403).json({ error: "FORBIDDEN" });
    if (actor?.role === "CONTRACTOR") {
      if (!actor.contractorId || actor.contractorId !== ctx.assignedContractorId) return res.status(403).json({ error: "FORBIDDEN" });
    } else if (actor?.role !== "ADMIN") {
      return res.status(403).json({ error: "FORBIDDEN" });
    }
    const c = await prisma.programmeCalendar.upsert({ where: { programmeId: req.params.programmeId }, create: { programmeId: req.params.programmeId, timezone: req.body.timezone ?? "UTC", workingDays: req.body.workingDays ?? [1,2,3,4,5] }, update: { timezone: req.body.timezone, workingDays: req.body.workingDays } });
    try {
      const config = { timezone: c.timezone, workingDays: c.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule(req.params.programmeId, config, prog.startDate ? new Date(prog.startDate) : undefined as any);
    } catch (_) {}
    res.json(c);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function addHoliday(req: Request, res: Response) {
  try {
    let progCal: any = await prisma.programmeCalendar.findUnique({ where: { id: req.params.calendarId } });
    if (!progCal && req.params.calendarId) {
      progCal = await prisma.programmeCalendar.findUnique({ where: { programmeId: req.params.calendarId } });
      if (!progCal) {
        // try to find by scanning? but just in case - look up if calendarId matches any calendar's id and also check by programme
      }
    }
    if (!progCal) {
      // try finding calendar by joining through programme? fallback: search all calendars
      const cands = await prisma.programmeCalendar.findMany({ where: { id: req.params.calendarId } });
      if (cands.length === 0) {
        // maybe they passed programmeId as calendarId
        const byProg = await prisma.programmeCalendar.findMany({ where: { programmeId: req.params.calendarId } });
        if (byProg.length > 0) progCal = byProg[0];
      } else {
        progCal = cands[0];
      }
    }
    if (!progCal) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, progCal.programmeId);
    if (!allowed) return;
    const h = await prisma.programmeHoliday.create({ data: { calendarId: progCal.id, date: new Date(req.body.date) } });
    try {
      const config = { timezone: progCal.timezone, workingDays: progCal.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule(progCal.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
    } catch (_) {}
    res.status(201).json(h);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function updateHoliday(req: Request, res: Response) {
  try {
    let holidayId = req.params.holidayId || (req.body?.id);
    if (!holidayId) return res.status(400).json({ error: "BAD_REQUEST" });
    const h = await prisma.programmeHoliday.findUnique({ where: { id: holidayId }, include: { ProgrammeCalendar: true } });
    if (!h) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, (h as any).ProgrammeCalendar.programmeId);
    if (!allowed) return;
    if (req.body?.date) {
      const updated = await prisma.programmeHoliday.update({ where: { id: holidayId }, data: { date: new Date(req.body.date) } });
      try {
        const config = { timezone: (h as any).ProgrammeCalendar.timezone, workingDays: (h as any).ProgrammeCalendar.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
        await svc.recalculateSchedule((h as any).ProgrammeCalendar.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
      } catch (_) {}
      return res.json(updated);
    }
    res.json(h);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function deleteHoliday(req: Request, res: Response) {
  try {
    const h = await prisma.programmeHoliday.findUnique({ where: { id: req.params.holidayId }, include: { ProgrammeCalendar: true } });
    if (!h) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, (h as any).ProgrammeCalendar.programmeId);
    if (!allowed) return;
    await prisma.programmeHoliday.delete({ where: { id: req.params.holidayId } });
    try {
      const config = { timezone: (h as any).ProgrammeCalendar.timezone, workingDays: (h as any).ProgrammeCalendar.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule((h as any).ProgrammeCalendar.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
    } catch (_) {}
    res.status(204).send();
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function addException(req: Request, res: Response) {
  try {
    let progCal: any = await prisma.programmeCalendar.findUnique({ where: { id: req.params.calendarId } });
    if (!progCal && req.params.calendarId) {
      progCal = await prisma.programmeCalendar.findUnique({ where: { programmeId: req.params.calendarId } });
    }
    if (!progCal) {
      const cands = await prisma.programmeCalendar.findMany({ where: { id: req.params.calendarId } });
      if (cands.length === 0) {
        const byProg = await prisma.programmeCalendar.findMany({ where: { programmeId: req.params.calendarId } });
        if (byProg.length > 0) progCal = byProg[0];
      } else {
        progCal = cands[0];
      }
    }
    if (!progCal) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, progCal.programmeId);
    if (!allowed) return;
    const e = await prisma.programmeCalendarException.create({ data: { calendarId: progCal.id, date: new Date(req.body.date), isWorking: req.body.isWorking } });
    try {
      const config = { timezone: progCal.timezone, workingDays: progCal.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule(progCal.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
    } catch (_) {}
    res.status(201).json(e);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function updateException(req: Request, res: Response) {
  try {
    let exceptionId = req.params.exceptionId || (req.body?.id);
    if (!exceptionId) return res.status(400).json({ error: "BAD_REQUEST" });
    const e = await prisma.programmeCalendarException.findUnique({ where: { id: exceptionId }, include: { ProgrammeCalendar: true } });
    if (!e) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, (e as any).ProgrammeCalendar.programmeId);
    if (!allowed) return;
    const data: any = {};
    if (req.body?.date) data.date = new Date(req.body.date);
    if (typeof req.body?.isWorking === "boolean") data.isWorking = req.body.isWorking;
    if (Object.keys(data).length === 0) return res.json(e);
    const updated = await prisma.programmeCalendarException.update({ where: { id: exceptionId }, data });
    try {
      const config = { timezone: (e as any).ProgrammeCalendar.timezone, workingDays: (e as any).ProgrammeCalendar.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule((e as any).ProgrammeCalendar.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
    } catch (_) {}
    res.json(updated);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function deleteException(req: Request, res: Response) {
  try {
    const e = await prisma.programmeCalendarException.findUnique({ where: { id: req.params.exceptionId }, include: { ProgrammeCalendar: true } });
    if (!e) return res.status(404).json({ error: "NOT_FOUND" });
    const allowed = await ensureCalendarEditable(req, res, (e as any).ProgrammeCalendar.programmeId);
    if (!allowed) return;
    await prisma.programmeCalendarException.delete({ where: { id: req.params.exceptionId } });
    try {
      const config = { timezone: (e as any).ProgrammeCalendar.timezone, workingDays: (e as any).ProgrammeCalendar.workingDays ?? [1,2,3,4,5], holidays: [], exceptions: {} };
      await svc.recalculateSchedule((e as any).ProgrammeCalendar.programmeId, config, allowed.startDate ? new Date(allowed.startDate) : undefined as any);
    } catch (_) {}
    res.status(204).send();
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}


// ===== Phase 2B.4: Revision API =====
import { programmeRevisionService, programmeRevisionServiceExt, programmeRevisionApprovalService } from "../services/programme/programme.revision.service";
import { programmeRevisionComparisonService } from "../services/programme/programme.revision.comparison.service";
import { programmeRevisionRepository } from "../services/programme/programme.revision.repository";

function getActor(req: Request) {
  return (req as any).user || {};
}

export async function createRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const programmeId = req.params.id || req.params.programmeId;
    const r = await programmeRevisionService.createRevisionFromCurrentBaseline(actor, programmeId);
    res.status(201).json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "NO_CURRENT_BASELINE") return res.status(400).json({ error: e.message });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function listRevisions(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const programmeId = req.params.id || req.params.programmeId;
    const prog = await prisma.projectProgramme.findUnique({ where: { id: programmeId }, include: { Project: true } });
    if (!prog) return res.status(404).json({ error: "NOT_FOUND" });
    const project: any = prog.Project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    const { programmeRevisionAuthorizationPolicy } = await import("../services/programme/programme.revision.authorization");
    if (!programmeRevisionAuthorizationPolicy.canReadRevision(actor, ctx)) return res.status(403).json({ error: "FORBIDDEN" });
    const revisions = await prisma.programmeRevision.findMany({ where: { programmeId }, orderBy: { revisionNumber: "desc" }, include: { ProgrammeRevisionEvent: true } });
    res.json(revisions);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const rev: any = await programmeRevisionRepository.findRevisionWithFull(revisionId);
    if (!rev) return res.status(404).json({ error: "NOT_FOUND" });
    const prog = rev.programme;
    const project = prog?.project;
    const ctx = { projectId: prog?.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    const { programmeRevisionAuthorizationPolicy } = await import("../services/programme/programme.revision.authorization");
    if (!programmeRevisionAuthorizationPolicy.canReadRevision(actor, ctx)) return res.status(403).json({ error: "FORBIDDEN" });
    res.json(rev);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function updateRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const r = await programmeRevisionService.updateDraftRevision(actor, revisionId, req.body || {});
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "MISSING_REVISION_VERSION") return res.status(409).json({ error: "MISSING_REVISION_VERSION" });
    if (e?.message === "STALE_REVISION_VERSION") return res.status(409).json({ error: "STALE_REVISION_VERSION" });
    if (e?.message === "REVISION_NOT_EDITABLE") return res.status(400).json({ error: "REVISION_NOT_EDITABLE" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function submitRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const r = await programmeRevisionServiceExt.submitRevision(actor, revisionId);
    try { const { projectNotificationService } = await import("../services/project-notification.service"); const rev:any = await (await import("../services/programme/programme.revision.repository")).programmeRevisionRepository.findRevisionWithFull(revisionId); if (rev?.programme?.projectId) await projectNotificationService.notifyProgrammeRevision(rev.programme.projectId, revisionId, "SUBMITTED", actor.userId || actor.id); } catch (e) { console.error("revision submit notification failed", e); }
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "INVALID_STATE") return res.status(400).json({ error: "INVALID_STATE" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function approveRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const r = await programmeRevisionApprovalService.approveRevision(actor, revisionId);
    try { const { projectNotificationService } = await import("../services/project-notification.service"); const rev:any = await (await import("../services/programme/programme.revision.repository")).programmeRevisionRepository.findRevisionWithFull(revisionId); if (rev?.programme?.projectId) await projectNotificationService.notifyProgrammeRevision(rev.programme.projectId, revisionId, "APPROVED", actor.userId || actor.id); } catch (e) { console.error("revision approve notification failed", e); }
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "INVALID_STATE") return res.status(400).json({ error: "INVALID_STATE" });
    if (e?.message === "SOURCE_BASELINE_NOT_CURRENT") return res.status(409).json({ error: "SOURCE_BASELINE_NOT_CURRENT" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function rejectRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const reason = req.body?.decisionReason || req.body?.reason;
    const r = await programmeRevisionServiceExt.rejectRevision(actor, revisionId, reason);
    try { const { projectNotificationService } = await import("../services/project-notification.service"); const rev:any = await (await import("../services/programme/programme.revision.repository")).programmeRevisionRepository.findRevisionWithFull(revisionId); if (rev?.programme?.projectId) await projectNotificationService.notifyProgrammeRevision(rev.programme.projectId, revisionId, "REJECTED", actor.userId || actor.id); } catch (e) { console.error("revision reject notification failed", e); }
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "INVALID_STATE") return res.status(400).json({ error: "INVALID_STATE" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function withdrawRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const r = await programmeRevisionServiceExt.withdrawRevision(actor, revisionId);
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "INVALID_STATE") return res.status(400).json({ error: "INVALID_STATE" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function compareRevision(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const revisionId = req.params.id || req.params.revisionId;
    const r = await programmeRevisionComparisonService.compareRevision(revisionId, actor);
    res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "SOURCE_BASELINE_MISSING") return res.status(400).json({ error: "SOURCE_BASELINE_MISSING" });
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function listBaselines(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const programmeId = req.params.id || req.params.programmeId;
    const prog = await prisma.projectProgramme.findUnique({ where: { id: programmeId }, include: { Project: true, ProgrammeBaseline: { orderBy: { createdAt: "desc" } } } });
    if (!prog) return res.status(404).json({ error: "NOT_FOUND" });
    const project: any = prog.Project;
    const ctx = { projectId: prog.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    const { programmeRevisionAuthorizationPolicy } = await import("../services/programme/programme.revision.authorization");
    if (!programmeRevisionAuthorizationPolicy.canReadRevision(actor, ctx) && actor.role !== "ADMIN") {
      // allow reading baselines if related to programme? be permissive if can read programme context
      if (!(actor.role === "CONTRACTOR" && actor.contractorId === project?.contractorId) && !(actor.role === "HOMEOWNER" || actor.role === "CLIENT") && actor.role !== "ADMIN") {
        return res.status(403).json({ error: "FORBIDDEN" });
      }
    }
    res.json({ baselines: prog.ProgrammeBaseline, currentApprovedBaselineId: prog.currentApprovedBaselineId, currentApprovedBaseline: prog.ProgrammeBaseline.find(b => b.id === prog.currentApprovedBaselineId) });
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getBaseline(req: Request, res: Response) {
  try {
    const actor = getActor(req);
    const baselineId = req.params.id || req.params.baselineId;
    const baseline: any = await prisma.programmeBaseline.findUnique({ where: { id: baselineId }, include: { ProjectProgramme: { include: { Project: true } }, ProgrammeRevision: true } });
    if (!baseline) return res.status(404).json({ error: "NOT_FOUND" });
    const prog = baseline.ProjectProgramme;
    const project = prog?.Project;
    const ctx = { projectId: prog?.projectId, assignedContractorId: project?.contractorId, homeownerId: project?.clientId || project?.homeownerId, clientId: project?.clientId };
    const { programmeRevisionAuthorizationPolicy } = await import("../services/programme/programme.revision.authorization");
    if (!(programmeRevisionAuthorizationPolicy.canReadRevision(actor, ctx) || actor.role === "ADMIN")) {
      if (!(actor.role === "CONTRACTOR" && actor.contractorId === project?.contractorId) && !(actor.role === "HOMEOWNER" || actor.role === "CLIENT")) {
        return res.status(403).json({ error: "FORBIDDEN" });
      }
    }
    res.json(baseline);
  } catch (e: any) {
    res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function createBaseline(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const programmeId = req.params.programmeId || req.params.id;
    const { name, description } = req.body || {};
    if (!name || String(name).trim().length === 0) return res.status(400).json({ error: "NAME_REQUIRED" });
    const baseline = await programmeBaselineService.createBaseline(actor, programmeId, { name: String(name), description: description ?? undefined });
    return res.status(201).json({ baseline });
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "PROGRAMME_NOT_APPROVED") return res.status(400).json({ error: "PROGRAMME_NOT_APPROVED" });
    if (e?.message === "NO_CURRENT_BASELINE") return res.status(400).json({ error: "NO_CURRENT_BASELINE" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function compareBaseline(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const programmeId = req.params.programmeId || req.params.id;
    const baselineId = req.params.baselineId;
    if (!baselineId) return res.status(400).json({ error: "BASELINE_ID_REQUIRED" });
    const result = await programmeBaselineService.compareBaseline(actor, programmeId, baselineId);
    return res.json(result);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function getPlanningSummary(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const { programmePlanningService } = await import("../services/programme/programme.planning.service");
    const r = await programmePlanningService.getPlanningSummary(actor, req.params.projectId);
    return res.json(r);
  } catch (e: any) {
    if (e?.statusCode === 403 || e?.code === "FORBIDDEN" || e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function getCalendarEvents(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const { programmePlanningService } = await import("../services/programme/programme.planning.service");
    const r = await programmePlanningService.getCalendarEvents(actor, req.params.projectId);
    return res.json(r);
  } catch (e: any) {
    if (e?.statusCode === 403 || e?.code === "FORBIDDEN" || e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}

export async function deleteActivity(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const r = await (svc as any).deleteActivity(actor, req.params.activityId);
    return res.json(r);
  } catch (e: any) {
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e?.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e?.message === "APPROVED_BASELINE_IMMUTABLE") return res.status(409).json({ error: "APPROVED_BASELINE_IMMUTABLE", message: "Approved programmes are edited through programme revisions, not by changing the approved baseline directly." });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
export async function reorderActivities(req: Request, res: Response) {
  // Safe no-op: order/sequence persistence may vary by schema; avoid unsafe writes.
  return res.json({ ok: true, note: "Reorder not persisted in this schema version; WBS parent grouping is supported." });
}
export async function getMyProgrammeActivities(req: Request, res: Response) {
  try {
    const actor: any = (req as any).user || {};
    const projectId = req.params.projectId;
    const prog = await prisma.projectProgramme.findUnique({ where: { projectId }, include: { ProgrammeActivity: true, Project: true } });
    if (!prog) return res.json({ projectId, activities: [], identityFiltered: false, reason: "No programme found." });
    // Enforce read access
    const ctx = { projectId, assignedContractorId: (prog as any).Project?.contractorId, homeownerId: (prog as any).Project?.clientId || (prog as any).Project?.homeownerId, clientId: (prog as any).Project?.clientId, programmeStatus: prog.status as any };
    const { programmeAuthorizationPolicy } = await import("../services/programme/programme.authorization");
    if (!programmeAuthorizationPolicy.canRead(actor, ctx)) return res.status(403).json({ error: "FORBIDDEN" });
    let identityFiltered = false; let workerId: string | null = null;
    // Worker identity mapping is supported when a Worker record is linked to the authenticated user.
    if (actor?.id) {
      const w = await prisma.worker.findFirst({ where: { userId: String(actor.id) } as any }).catch(()=>null);
      if (w?.id) { workerId = String(w.id); identityFiltered = true; }
    }
    const activities = (prog.ProgrammeActivity || []).filter((a: any) => !identityFiltered || (workerId && String((a as any).responsibleWorkerId || "") === workerId));
    return res.json({ projectId, programmeId: prog.id, activities, identityFiltered, workerId, note: identityFiltered ? "Filtered to activities assigned to the authenticated worker identity." : "Authenticated user is not reliably mapped to an individual Worker record; showing project activities permitted by backend authorization. Progress update authorization remains backend-enforced." });
  } catch (e: any) {
    if (e?.statusCode === 403 || e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST" });
  }
}
