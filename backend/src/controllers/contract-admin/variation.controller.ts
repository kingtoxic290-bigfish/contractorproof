import type { Request, Response, NextFunction } from "express";
import { sendData } from "../../http/envelope";
import { contractAdminVariationService } from "../../services/contract-admin/variation.service";

const actor = (req: Request) => req.user as any;
export async function listProjectVariations(req: Request, res: Response, next: NextFunction) { try { sendData(res, { variations: await contractAdminVariationService.list(actor(req), String(req.params.projectId), req.query) }); } catch (e) { next(e); } }
export async function getContractAdminVariation(req: Request, res: Response, next: NextFunction) { try { sendData(res, { variation: await contractAdminVariationService.get(actor(req), String(req.params.id)) }); } catch (e) { next(e); } }
export async function createContractAdminVariation(req: Request, res: Response, next: NextFunction) { try { sendData(res, { variation: await contractAdminVariationService.create(actor(req), String(req.params.projectId), req.body || {}) }, 201); } catch (e) { next(e); } }
export async function updateContractAdminVariation(req: Request, res: Response, next: NextFunction) { try { sendData(res, { variation: await contractAdminVariationService.updateDraft(actor(req), String(req.params.id), req.body || {}) }); } catch (e) { next(e); } }
async function t(req: Request, res: Response, next: NextFunction, action: string) { try { sendData(res, { variation: await contractAdminVariationService.transition(actor(req), String(req.params.id), action, req.body || {}) }); } catch (e) { next(e); } }
export const submitContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"SUBMIT");
export const reviewContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REVIEW");
export const clarifyContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REQUEST_CLARIFICATION");
export const approveContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"APPROVE");
export const rejectContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"REJECT");
export const withdrawContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"WITHDRAW");
export const supersedeContractAdminVariation = (req: Request, res: Response, next: NextFunction) => t(req,res,next,"SUPERSEDE");
