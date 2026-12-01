import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { communicationService } from "../services/communication.service";
const actor = (req: Request) => req.user as any;

export async function list(req: Request, res: Response, next: NextFunction) { try { sendData(res, { communications: await communicationService.list(actor(req), req.params.projectId, req.query) }); } catch (e) { next(e); } }
export async function create(req: Request, res: Response, next: NextFunction) { try { sendData(res, { communication: await communicationService.create(actor(req), req.params.projectId, req.body||{}) }, 201); } catch (e) { next(e); } }
export async function get(req: Request, res: Response, next: NextFunction) { try { sendData(res, { communication: await communicationService.get(actor(req), req.params.id) }); } catch (e) { next(e); } }
export async function update(req: Request, res: Response, next: NextFunction) { try { sendData(res, { communication: await communicationService.updateDraft(actor(req), req.params.id, req.body||{}) }); } catch (e) { next(e); } }
function doAction(action: string) { return async (req: Request, res: Response, next: NextFunction) => { try { sendData(res, { communication: await communicationService.transition(actor(req), req.params.id, action, req.body||{}) }); } catch (e) { next(e); } }; }
export const submit = doAction("SUBMIT");
export const respond = doAction("RESPOND");
export const acknowledge = doAction("ACKNOWLEDGE");
export const close = doAction("CLOSE");
export const reopen = doAction("REOPEN");
export async function addEvidence(req: Request, res: Response, next: NextFunction) { try { sendData(res, { communication: await communicationService.addEvidence(actor(req), req.params.id, req.body?.evidenceLinks||req.body?.links||[]) }); } catch (e) { next(e); } }
