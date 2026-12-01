import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { resourceService } from "../services/resource.service";
import { ApiError } from "../http/errors";

function actor(req: Request) { return (req as any).user || {}; }

function handleError(e: any, res: Response, next: NextFunction) {
  if (e instanceof ApiError) return res.status(e.statusCode).json({ error: { code: e.code, message: e.message } });
  if (e.message === "FORBIDDEN") return res.status(403).json({ error: { code: "FORBIDDEN", message: e.message } });
  if (e.message === "NOT_FOUND") return res.status(404).json({ error: { code: "NOT_FOUND", message: e.message } });
  if (["PROGRAMME_NOT_FOUND","ACTIVITY_NOT_FOUND","RESOURCE_INACTIVE","TEAM_NOT_FOUND","EQUIPMENT_NOT_FOUND","WORKER_NOT_FOUND","ALLOCATION_NOT_FOUND","INVALID_DATE","INVALID_DATE_RANGE","INVALID_UNITS","INVALID_PERCENT","INVALID_RESOURCE_TYPE","CONTRACTOR_NOT_FOUND","INVALID_INPUT","NO_UPDATES"].includes(e.message)) return res.status(400).json({ error: { code: e.message, message: e.message } });
  next(e);
}

// =========================================================================
// Equipment
// =========================================================================
export async function createEquipment(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.createEquipment(actor(req), req.params.contractorId, req.body ?? {});
    sendData(res, { equipment: data }, 201);
  } catch (e) { handleError(e, res, next); }
}
export async function listEquipment(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.listEquipment(actor(req), req.params.contractorId);
    sendData(res, { equipment: data });
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Teams
// =========================================================================
export async function createTeam(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.createTeam(actor(req), req.params.contractorId, req.body ?? {});
    sendData(res, { team: data }, 201);
  } catch (e) { handleError(e, res, next); }
}
export async function listTeams(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.listTeams(actor(req), req.params.contractorId);
    sendData(res, { teams: data });
  } catch (e) { handleError(e, res, next); }
}
export async function addTeamMember(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.addTeamMember(actor(req), req.params.teamId, req.params.workerId);
    sendData(res, { teamMember: data }, 201);
  } catch (e) { handleError(e, res, next); }
}
export async function removeTeamMember(req: Request, res: Response, next: NextFunction) {
  try {
    await resourceService.removeTeamMember(actor(req), req.params.teamId, req.params.workerId);
    sendData(res, { ok: true });
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Resource allocations
// =========================================================================
export async function allocateResource(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.allocateResource(actor(req), req.params.projectId, req.body ?? {});
    sendData(res, { allocation: data }, 201);
  } catch (e) { handleError(e, res, next); }
}
export async function listAllocationsForActivity(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.listAllocationsForActivity(actor(req), req.params.activityId);
    sendData(res, { allocations: data });
  } catch (e) { handleError(e, res, next); }
}
export async function listAllocationsForResource(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.listAllocationsForResource(actor(req), req.params.resourceType, req.params.resourceId);
    sendData(res, { allocations: data });
  } catch (e) { handleError(e, res, next); }
}
export async function updateResourceAllocation(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.updateResourceAllocation(actor(req), req.params.allocationId, req.body ?? {});
    sendData(res, { allocation: data });
  } catch (e) { handleError(e, res, next); }
}
export async function removeResourceAllocation(req: Request, res: Response, next: NextFunction) {
  try {
    await resourceService.removeResourceAllocation(actor(req), req.params.allocationId);
    sendData(res, { ok: true });
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Resource availability
// =========================================================================
export async function getResourceAvailability(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.getResourceAvailability(
      actor(req),
      req.params.resourceType,
      req.params.resourceId,
      req.query.startDate as string,
      req.query.endDate as string,
    );
    sendData(res, { availability: data });
  } catch (e) { handleError(e, res, next); }
}
export async function setResourceCalendar(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.setResourceCalendar(actor(req), req.params.resourceType, req.params.resourceId, req.body ?? {});
    sendData(res, { calendar: data });
  } catch (e) { handleError(e, res, next); }
}
export async function createResourceUnavailability(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.createResourceUnavailability(actor(req), req.params.resourceType, req.params.resourceId, req.body ?? {});
    sendData(res, { unavailability: data }, 201);
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Over-allocation detection & levelling
// =========================================================================
export async function detectOverAllocations(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.detectOverAllocations(actor(req), req.params.projectId, req.query.startDate as string, req.query.endDate as string);
    sendData(res, { overAllocations: data });
  } catch (e) { handleError(e, res, next); }
}
export async function getResourceShortages(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.getResourceShortages(actor(req), req.params.projectId);
    sendData(res, { shortages: data });
  } catch (e) { handleError(e, res, next); }
}
export async function identifyLevelingConflicts(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.identifyLevelingConflicts(actor(req), req.params.projectId);
    sendData(res, { leveling: data });
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Resource costing
// =========================================================================
export async function calculateResourceCosts(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.calculateResourceCosts(actor(req), req.params.projectId);
    sendData(res, { costs: data });
  } catch (e) { handleError(e, res, next); }
}

// =========================================================================
// Resource loading (visualization)
// =========================================================================
export async function getResourceLoading(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await resourceService.getResourceLoading(actor(req), req.params.projectId, (req.query.groupBy as any) || "day");
    sendData(res, { loading: data });
  } catch (e) { handleError(e, res, next); }
}
