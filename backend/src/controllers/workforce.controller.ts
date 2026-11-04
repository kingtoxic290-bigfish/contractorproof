import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { workforceService } from "../services/workforce.service";

function requireUser(req: Request) {
  if (!req.user) throw new Error("unauthenticated");
  return req.user;
}

export async function createWorker(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.createWorker(actor, req.params.contractorId, req.body ?? {});
    sendData(res, { worker: data }, 201);
  } catch (e) { next(e); }
}

export async function listWorkers(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.listWorkers(actor, req.params.contractorId);
    sendData(res, { workers: data });
  } catch (e) { next(e); }
}

export async function assignWorker(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.assignWorker(actor, req.params.projectId, req.body ?? {});
    sendData(res, { assignment: data }, 201);
  } catch (e) { next(e); }
}

export async function listAssignments(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.listAssignments(actor, req.params.projectId);
    sendData(res, { assignments: data });
  } catch (e) { next(e); }
}

export async function recordAttendance(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.recordAttendance(actor, req.params.projectId, req.body ?? {});
    sendData(res, { attendance: data });
  } catch (e) { next(e); }
}

export async function listAttendance(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.listAttendance(actor, req.params.projectId, req.query.date as string);
    sendData(res, { attendance: data });
  } catch (e) { next(e); }
}

export async function createTask(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.createTask(actor, req.params.projectId, req.body ?? {});
    sendData(res, { task: data }, 201);
  } catch (e) { next(e); }
}

export async function listTasks(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.listTasks(actor, req.params.projectId);
    sendData(res, { tasks: data });
  } catch (e) { next(e); }
}

export async function updateTask(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await workforceService.updateTask(actor, req.params.taskId, req.body ?? {});
    sendData(res, { task: data });
  } catch (e) { next(e); }
}
