import type { Request, Response, NextFunction } from "express";
import { reportService } from "../services/reporting/report.service";

export async function contractorPortfolioReport(req: Request, res: Response, next: NextFunction) {
  try { res.json(await reportService.contractorPortfolio(req.user as any, req.query || {})); } catch (e) { next(e); }
}
export async function projectPerformanceReport(req: Request, res: Response, next: NextFunction) {
  try { res.json(await reportService.projectPerformance(req.user as any, String(req.params.projectId), req.query || {})); } catch (e) { next(e); }
}
export async function listReportSnapshots(req: Request, res: Response, next: NextFunction) {
  try { res.json({ snapshots: await reportService.listSnapshots(req.user as any, String(req.params.projectId)) }); } catch (e) { next(e); }
}
export async function createReportSnapshot(req: Request, res: Response, next: NextFunction) {
  try { res.status(201).json({ snapshot: await reportService.createSnapshot(req.user as any, String(req.params.projectId), req.body || {}) }); } catch (e) { next(e); }
}
export async function getReportSnapshot(req: Request, res: Response, next: NextFunction) {
  try { res.json({ snapshot: await reportService.getSnapshot(req.user as any, String(req.params.projectId), String(req.params.snapshotId)) }); } catch (e) { next(e); }
}
export async function shareReportSnapshot(req: Request, res: Response, next: NextFunction) {
  try { res.json({ snapshot: await reportService.shareSnapshot(req.user as any, String(req.params.projectId), String(req.params.snapshotId)) }); } catch (e) { next(e); }
}
