import type { Request, Response, NextFunction } from "express";
import { sendData } from "../../http/envelope";
import { finalAccountService } from "../../services/final-account/final-account.service";

const actor = (req: Request) => req.user as any;
const h = (fn: (req: Request, res: Response) => Promise<void>) => async (req: Request, res: Response, next: NextFunction) => { try { await fn(req,res); } catch(e){ next(e);} };

export const compute = h(async (req,res)=> { sendData(res, { computation: await finalAccountService.compute(actor(req), String(req.params.projectId)) }); });
export const list = h(async (req,res)=> { sendData(res, { finalAccounts: await finalAccountService.list(actor(req), String(req.params.projectId)) }); });
export const get = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.get(actor(req), String(req.params.id)) }); });
export const create = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.create(actor(req), String(req.params.projectId), req.body||{}) }, 201); });
export const update = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.updateDraft(actor(req), String(req.params.id), req.body||{}) }); });
export const submit = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "SUBMIT", req.body||{}) }); });
export const resubmit = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "RESUBMIT", req.body||{}) }); });
export const requestClarification = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "REQUEST_CLARIFICATION", req.body||{}) }); });
export const requestCorrection = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "REQUEST_CORRECTION", req.body||{}) }); });
export const dispute = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "DISPUTE", req.body||{}) }); });
export const agree = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "AGREE", req.body||{}) }); });
export const reject = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "REJECT", req.body||{}) }); });
export const withdraw = h(async (req,res)=> { sendData(res, { finalAccount: await finalAccountService.transition(actor(req), String(req.params.id), "WITHDRAW", req.body||{}) }); });
