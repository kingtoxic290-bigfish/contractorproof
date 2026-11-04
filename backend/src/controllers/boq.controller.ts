import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { boqService } from "../services/boq.service";
import { ApiError } from "../http/errors";

function actor(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

export async function listBoqs(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.listByProject(actor(req), String(req.query.projectId || ""));
    sendData(res, { boqs: data });
  } catch (e) { next(e); }
}

export async function getBoq(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.getById(actor(req), req.params.boqId);
    sendData(res, { boq: data });
  } catch (e) { next(e); }
}

export async function createBoq(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.create(actor(req), req.body ?? {});
    sendData(res, { boq: data }, 201);
  } catch (e) { next(e); }
}

export async function createBoqFromTemplate(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.createFromTemplate(actor(req), req.body ?? {});
    sendData(res, { boq: data }, 201);
  } catch (e) { next(e); }
}

export async function submitBoqForApproval(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.submitForApproval(actor(req), req.params.boqId);
    sendData(res, { boq: data });
  } catch (e) { next(e); }
}

export async function approveBoq(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.approve(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { boq: data });
  } catch (e) { next(e); }
}

export async function rejectBoq(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.reject(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { boq: data });
  } catch (e) { next(e); }
}

export async function createBoqVariation(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.createVariation(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { variation: data }, 201);
  } catch (e) { next(e); }
}

export async function listBoqTemplates(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.listTemplates();
    sendData(res, { templates: data });
  } catch (e) { next(e); }
}

export async function createBoqSection(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.createSection(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { section: data }, 201);
  } catch (e) { next(e); }
}

export async function updateBoqSection(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.updateSection(actor(req), req.params.sectionId, req.body ?? {});
    sendData(res, { section: data });
  } catch (e) { next(e); }
}

export async function deleteBoqSection(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.deleteSection(actor(req), req.params.sectionId);
    sendData(res, { section: data });
  } catch (e) { next(e); }
}

export async function createBoqItem(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.createItem(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { item: data }, 201);
  } catch (e) { next(e); }
}

export async function updateBoqItem(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.updateItem(actor(req), req.params.itemId, req.body ?? {});
    sendData(res, { item: data });
  } catch (e) { next(e); }
}

export async function deleteBoqItem(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.deleteItem(actor(req), req.params.itemId);
    sendData(res, { item: data });
  } catch (e) { next(e); }
}

export async function updateBoq(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.updateBoq(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { boq: data });
  } catch (e) { next(e); }
}

export async function upsertBoqAdjustments(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await boqService.upsertAdjustments(actor(req), req.params.boqId, req.body ?? {});
    sendData(res, { adjustments: data });
  } catch (e) { next(e); }
}
