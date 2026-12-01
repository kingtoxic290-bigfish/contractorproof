import type { Request, Response, NextFunction } from "express";
import { sendData } from "../../http/envelope";
import { postHandoverOverviewService } from "../../services/post-handover/overview.service";
import { liabilityPeriodService } from "../../services/post-handover/liability-period.service";
import { warrantyService } from "../../services/post-handover/warranty.service";
import { postHandoverInspectionService } from "../../services/post-handover/inspection.service";

const actor = (req: Request) => req.user as any;
const h = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => { try { await fn(req,res); } catch(e){ next(e);} };

export const getOverview = h(async (req,res)=> { sendData(res, await postHandoverOverviewService.getProject(actor(req), String(req.params.projectId))); });
export const contractorPortfolio = h(async (req,res)=> { sendData(res, await postHandoverOverviewService.contractorPortfolio(actor(req))); });

export const listLiabilityPeriods = h(async (req,res)=> { sendData(res, { periods: await liabilityPeriodService.list(actor(req), String(req.params.projectId)) }); });
export const createLiabilityPeriod = h(async (req,res)=> { sendData(res, { period: await liabilityPeriodService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const getLiabilityPeriod = h(async (req,res)=> { sendData(res, { period: await liabilityPeriodService.get(actor(req), String(req.params.id)) }); });
export const amendLiabilityPeriod = h(async (req,res)=> { sendData(res, { period: await liabilityPeriodService.amend(actor(req), String(req.params.id), req.body||{}) }); });

export const listWarranties = h(async (req,res)=> { sendData(res, { items: await warrantyService.listItems(actor(req), String(req.params.projectId)) }); });
export const createWarranty = h(async (req,res)=> { sendData(res, { item: await warrantyService.createItem(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const getWarranty = h(async (req,res)=> { sendData(res, { item: await warrantyService.getItem(actor(req), String(req.params.id)) }); });
export const updateWarranty = h(async (req,res)=> { sendData(res, { item: await warrantyService.updateItem(actor(req), String(req.params.id), req.body||{}) }); });
export const createWarrantyClaim = h(async (req,res)=> { sendData(res, { claim: await warrantyService.createClaim(actor(req), String(req.params.id), req.body||{}) }, 201); });
export const updateWarrantyClaim = h(async (req,res)=> { sendData(res, { claim: await warrantyService.updateClaim(actor(req), String(req.params.id), req.body||{}) }); });

export const listInspections = h(async (req,res)=> { sendData(res, { inspections: await postHandoverInspectionService.list(actor(req), String(req.params.projectId)) }); });
export const createInspection = h(async (req,res)=> { sendData(res, { inspection: await postHandoverInspectionService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const updateInspection = h(async (req,res)=> { sendData(res, { inspection: await postHandoverInspectionService.update(actor(req), String(req.params.id), req.body||{}) }); });
