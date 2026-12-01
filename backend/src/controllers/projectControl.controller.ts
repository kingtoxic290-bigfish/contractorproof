import { Request, Response } from "express";
import { projectControlService } from "../services/projectControl.service";
import { ApiError } from "../http/errors";

function actor(req: Request) { return (req as any).user; }

export async function getReconciliation(req: Request, res: Response) {
  try {
    const r = await projectControlService.getReconciliation(actor(req), req.params.projectId);
    return res.json({ projectControl: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function getFullReconciliation(req: Request, res: Response) {
  try {
    const input = {
      baselineId: req.query.baselineId as string | undefined,
      revisionId: req.query.revisionId as string | undefined,
      programmeId: req.query.programmeId as string | undefined,
      asOf: req.query.asOf as string | undefined,
    };
    const r = await projectControlService.getFullReconciliation(actor(req), req.params.projectId, input);
    return res.json({ projectControl: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function getProjectSummary(req: Request, res: Response) {
  try {
    const input = {
      baselineId: req.query.baselineId as string | undefined,
      revisionId: req.query.revisionId as string | undefined,
      programmeId: req.query.programmeId as string | undefined,
      asOf: req.query.asOf as string | undefined,
    };
    const r = await projectControlService.getProjectSummary(actor(req), req.params.projectId, input);
    return res.json({ projectControl: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function getBoqItemDrilldown(req: Request, res: Response) {
  try {
    const input = {
      baselineId: req.query.baselineId as string | undefined,
      revisionId: req.query.revisionId as string | undefined,
      programmeId: req.query.programmeId as string | undefined,
      asOf: req.query.asOf as string | undefined,
    };
    const r = await projectControlService.getBoqItemDrilldown(actor(req), req.params.projectId, req.params.boqItemId, input);
    return res.json({ projectControl: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function getActivityDrilldown(req: Request, res: Response) {
  try {
    const input = {
      baselineId: req.query.baselineId as string | undefined,
      revisionId: req.query.revisionId as string | undefined,
      programmeId: req.query.programmeId as string | undefined,
      asOf: req.query.asOf as string | undefined,
    };
    const r = await projectControlService.getActivityDrilldown(actor(req), req.params.projectId, req.params.activityId, input);
    return res.json({ projectControl: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}