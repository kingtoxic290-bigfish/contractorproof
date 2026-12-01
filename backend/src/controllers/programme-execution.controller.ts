import { Request, Response } from "express";
import { activityExecutionService } from "../services/programme/activity-execution.service";

function actor(req: Request) { return (req as any).user || {}; }

export async function recordProgress(req: Request, res: Response) {
  try {
    const { programmeId, activityId } = req.params as any;
    const r = await activityExecutionService.recordProgress(actor(req), programmeId, activityId, req.body || {});
    return res.status(201).json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (["PROGRAMME_NOT_APPROVED","NO_CURRENT_BASELINE","INVALID_BASELINE","ACTIVITY_NOT_IN_APPROVED_BASELINE","INVALID_PERCENT_COMPLETE","INVALID_STATUS","INVALID_DATES","COMPLETION_REQUIRES_FINISH_DATE","COMPLETION_REQUIRES_100_PERCENT","CORRECTION_REASON_REQUIRED","INVALID_EVIDENCE_LINK"].includes(e.message)) return res.status(400).json({ error: e.message });
    return res.status(400).json({ error: e.message || "BAD_REQUEST" });
  }
}

export async function getActivityExecution(req: Request, res: Response) {
  try {
    const { programmeId, activityId } = req.params as any;
    const r = await activityExecutionService.getActivityExecution(actor(req), programmeId, activityId);
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e.message === "NO_CURRENT_BASELINE") return res.status(400).json({ error: e.message });
    return res.status(400).json({ error: e.message || "BAD_REQUEST" });
  }
}

export async function getActivityHistory(req: Request, res: Response) {
  try {
    const { programmeId, activityId } = req.params as any;
    const r = await activityExecutionService.getActivityHistory(actor(req), programmeId, activityId);
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    if (e.message === "NO_CURRENT_BASELINE") return res.status(400).json({ error: e.message });
    return res.status(400).json({ error: e.message || "BAD_REQUEST" });
  }
}

export async function getProjectExecution(req: Request, res: Response) {
  try {
    const { programmeId } = req.params as any;
    const r = await activityExecutionService.getProjectExecution(actor(req), programmeId);
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    return res.status(400).json({ error: e.message || "BAD_REQUEST" });
  }
}

export async function getProgressEvidence(req: Request, res: Response) {
  try {
    const { programmeId, activityId } = req.params as any;
    const r = await activityExecutionService.getProgressEvidence(actor(req), programmeId, activityId);
    return res.json(r);
  } catch (e: any) {
    if (e.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN" });
    if (e.message === "NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND" });
    return res.status(400).json({ error: e.message || "BAD_REQUEST" });
  }
}
