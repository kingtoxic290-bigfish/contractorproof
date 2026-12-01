import type { Request, Response, NextFunction } from "express";
import { sendData } from "../../http/envelope";
import { completionReadinessService } from "../../services/completion-handover/readiness.service";
import { completionApplicationService } from "../../services/completion-handover/application.service";
import { handoverService } from "../../services/completion-handover/handover.service";
import { defectService } from "../../services/completion-handover/defect.service";

const actor = (req: Request) => req.user as any;
const h = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => { try { await fn(req,res); } catch(e){ next(e);} };

export const getReadiness = h(async (req,res)=> { sendData(res, { readiness: await completionReadinessService.get(actor(req), String(req.params.projectId)) }); });
export const listApplications = h(async (req,res)=> { sendData(res, { applications: await completionApplicationService.list(actor(req), String(req.params.projectId)) }); });
export const createApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const getApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.get(actor(req), String(req.params.id)) }); });
export const updateApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.updateDraft(actor(req), String(req.params.id), req.body||{}) }); });
export const submitApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.transition(actor(req), String(req.params.id), "SUBMIT", req.body||{}) }); });
export const requestCorrection = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.transition(actor(req), String(req.params.id), "REQUEST_CORRECTION", req.body||{}) }); });
export const acceptApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.transition(actor(req), String(req.params.id), "ACCEPT", req.body||{}) }); });
export const rejectApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.transition(actor(req), String(req.params.id), "REJECT", req.body||{}) }); });
export const withdrawApplication = h(async (req,res)=> { sendData(res, { application: await completionApplicationService.transition(actor(req), String(req.params.id), "WITHDRAW", req.body||{}) }); });

export const listHandoverItems = h(async (req,res)=> { sendData(res, { items: await handoverService.list(actor(req), String(req.params.projectId)) }); });
export const createHandoverItem = h(async (req,res)=> { sendData(res, { item: await handoverService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const getHandoverItem = h(async (req,res)=> { sendData(res, { item: await handoverService.get(actor(req), String(req.params.id)) }); });
export const updateHandoverItem = h(async (req,res)=> { sendData(res, { item: await handoverService.update(actor(req), String(req.params.id), req.body||{}) }); });

export const listDefects = h(async (req,res)=> { sendData(res, { defects: await defectService.list(actor(req), String(req.params.projectId)) }); });
export const createDefect = h(async (req,res)=> { sendData(res, { defect: await defectService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const getDefect = h(async (req,res)=> { sendData(res, { defect: await defectService.get(actor(req), String(req.params.id)) }); });
export const updateDefect = h(async (req,res)=> { sendData(res, { defect: await defectService.update(actor(req), String(req.params.id), req.body||{}) }); });
export const defectFromSiteIssue = h(async (req,res)=> { sendData(res, { defect: await defectService.fromSiteIssue(actor(req), String(req.params.siteIssueId), req.body||{}) }, 201); });
