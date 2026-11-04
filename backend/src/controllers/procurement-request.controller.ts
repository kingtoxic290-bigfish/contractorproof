import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { procurementRequestService } from "../services/procurement-request.service";

function requireUser(req: Request) {
  if (!req.user) throw new Error("unauthenticated");
  return req.user;
}

export async function createProcurementRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.create(actor, req.params.projectId, req.body ?? {});
    sendData(res, { request: data }, 201);
  } catch (e) { next(e); }
}

export async function listProcurementRequests(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.listByProject(actor, req.params.projectId);
    sendData(res, { requests: data });
  } catch (e) { next(e); }
}

export async function getProcurementRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.getById(actor, req.params.requestId);
    sendData(res, { request: data });
  } catch (e) { next(e); }
}

export async function addProcurementQuotation(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.addQuotation(actor, req.params.requestId, req.body ?? {});
    sendData(res, { quotation: data }, 201);
  } catch (e) { next(e); }
}

export async function selectProcurementQuotation(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.selectQuotation(actor, req.params.requestId, req.params.quotationId);
    sendData(res, { request: data });
  } catch (e) { next(e); }
}

export async function createProcurementPurchase(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.createPurchase(actor, req.params.requestId, req.body ?? {});
    sendData(res, { purchase: data }, 201);
  } catch (e) { next(e); }
}

export async function createProcurementDelivery(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const data = await procurementRequestService.createDelivery(actor, req.params.requestId, req.body ?? {});
    sendData(res, { delivery: data }, 201);
  } catch (e) { next(e); }
}
