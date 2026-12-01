import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { boqActivityMappingService } from "../services/boqActivityMapping.service";
import { ApiError } from "../http/errors";

function actor(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

export async function createBoqActivityMapping(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqActivityMappingService.createLink(actor(req), {
      boqId: req.params.boqId,
      boqItemId: String(req.body.boqItemId || ""),
      programmeId: String(req.body.programmeId || ""),
      activityId: String(req.body.activityId || ""),
      baselineId: req.body.baselineId ?? null,
      revisionId: req.body.revisionId ?? null,
      plannedQuantity: req.body.plannedQuantity,
      plannedRateMinor: req.body.plannedRateMinor != null ? Number(req.body.plannedRateMinor) : null,
    });
    sendData(res, { mapping: data }, 201);
  } catch (e) { next(e); }
}

export async function listBoqActivityMappings(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqActivityMappingService.listLinks(actor(req), String(req.query.projectId || ""), {
      boqItemId: req.query.boqItemId as string,
      activityId: req.query.activityId as string,
      programmeId: req.query.programmeId as string,
      status: req.query.status as string,
    });
    sendData(res, { mappings: data });
  } catch (e) { next(e); }
}

export async function getBoqActivityMapping(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqActivityMappingService.getLink(actor(req), req.params.mappingId);
    sendData(res, { mapping: data });
  } catch (e) { next(e); }
}

export async function listActivityMappings(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqActivityMappingService.listLinksForActivity(actor(req), req.params.activityId);
    sendData(res, { mappings: data });
  } catch (e) { next(e); }
}

export async function supersedeBoqActivityMapping(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqActivityMappingService.supersedeLink(actor(req), req.params.mappingId, {
      plannedQuantity: req.body.plannedQuantity,
      plannedRateMinor: req.body.plannedRateMinor != null ? Number(req.body.plannedRateMinor) : null,
      baselineId: req.body.baselineId ?? null,
      revisionId: req.body.revisionId ?? null,
    });
    sendData(res, data);
  } catch (e) { next(e); }
}
