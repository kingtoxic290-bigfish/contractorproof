import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { actionCentreService } from "../services/action-centre/action-centre.service";
export async function getPortfolioActions(req: Request, res: Response, next: NextFunction) {
  try { sendData(res, await actionCentreService.portfolio(req.user as any)); } catch (e) { next(e); }
}
export async function getProjectActions(req: Request, res: Response, next: NextFunction) {
  try { sendData(res, await actionCentreService.portfolio(req.user as any, req.params.projectId)); } catch (e) { next(e); }
}
