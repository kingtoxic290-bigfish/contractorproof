import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { getOperationalStatus } from "../services/ops/operational-status.service";

export async function getOpsStatus(_req: Request, res: Response, next: NextFunction) {
  try { sendData(res, await getOperationalStatus()); } catch (e) { next(e); }
}
