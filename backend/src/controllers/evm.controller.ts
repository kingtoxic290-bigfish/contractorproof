import { Request, Response } from "express";
import { evmIntegrationService } from "../services/evm.integration.service";
import { ApiError } from "../http/errors";

function actor(req: Request) { return (req as any).user; }

export async function getProjectEvm(req: Request, res: Response) {
  try {
    const r = await evmIntegrationService.getProjectEvm(actor(req), req.params.projectId, {
      asOf: req.query.asOf as string | undefined,
      start: req.query.start as string | undefined,
      end: req.query.end as string | undefined,
      baselineId: (req.query.baselineId || req.query.baseline) as string | undefined,
      scope: req.query.scope as any,
    });
    return res.json({ evm: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    if (e?.statusCode) return res.status(e.statusCode).json({ error: e.code || "ERROR", message: e.message });
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN", message: "insufficient permission" });
    if (e?.message === "NOT_FOUND" || e?.message === "PROJECT_NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND", message: "not found" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function getProjectQuantityEvm(req: Request, res: Response) {
  try {
    const r = await evmIntegrationService.getProjectQuantityEvm(actor(req), req.params.projectId, {
      asOf: req.query.asOf as string | undefined,
      baselineId: req.query.baselineId as string | undefined,
      revisionId: req.query.revisionId as string | undefined,
      includePercentComplete: req.query.includePercentComplete !== "false",
    });
    return res.json({ evm: r });
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    if (e?.statusCode) return res.status(e.statusCode).json({ error: e.code || "ERROR", message: e.message });
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN", message: "insufficient permission" });
    if (e?.message === "NOT_FOUND" || e?.message === "PROJECT_NOT_FOUND") return res.status(404).json({ error: "NOT_FOUND", message: "not found" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}

export async function listEvmBaselines(req: Request, res: Response) {
  try {
    const r = await evmIntegrationService.listBaselines(actor(req), req.params.projectId);
    return res.json(r);
  } catch (e: any) {
    if (e instanceof ApiError) return res.status(e.statusCode).json({ error: e.code, message: e.message });
    if (e?.message === "FORBIDDEN") return res.status(403).json({ error: "FORBIDDEN", message: "insufficient permission" });
    return res.status(400).json({ error: e?.message || "BAD_REQUEST", message: e?.message || "Bad request" });
  }
}
