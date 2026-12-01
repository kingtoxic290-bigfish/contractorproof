import type { Request, Response, NextFunction } from "express";
import { sendData } from "../../http/envelope";
import { extensionOfTimeService } from "../../services/contract-admin/eot.service";

const actor = (req: Request) => req.user as any;
export async function listProjectEot(req: Request, res: Response, next: NextFunction) { try { sendData(res, { eots: await extensionOfTimeService.list(actor(req), String(req.params.projectId), req.query) }); } catch (e) { next(e); } }
export async function getEot(req: Request, res: Response, next: NextFunction) { try { sendData(res, { eot: await extensionOfTimeService.get(actor(req), String(req.params.id)) }); } catch (e) { next(e); } }
export async function createEot(req: Request, res: Response, next: NextFunction) { try { sendData(res, { eot: await extensionOfTimeService.create(actor(req), String(req.params.projectId), req.body || {}) }, 201); } catch (e) { next(e); } }
export async function updateEot(req: Request, res: Response, next: NextFunction) { try { sendData(res, { eot: await extensionOfTimeService.updateDraft(actor(req), String(req.params.id), req.body || {}) }); } catch (e) { next(e); } }
async function t(req: Request, res: Response, next: NextFunction, action: string) { try { sendData(res, { eot: await extensionOfTimeService.transition(actor(req), String(req.params.id), action, req.body || {}) }); } catch (e) { next(e); } }
export const submitEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"SUBMIT");
export const reviewEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REVIEW");
export const clarifyEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REQUEST_CLARIFICATION");
export const approveEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"APPROVE");
export const rejectEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REJECT");
export const withdrawEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"WITHDRAW");
export const supersedeEot = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"SUPERSEDE");
