import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import {
  recoverStrandedReservations,
  reconcilePendingTransactions,
  getRecoveryReport,
  recoverUnresolvedCancellation,
} from "../services/recovery.service";
import { prisma } from "../repositories/prisma";

async function requireAdmin(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  if (req.user.role !== "ADMIN") throw new ApiError(403, "FORBIDDEN", "admin only");
}

export async function recoveryReport(req: Request, res: Response, next: NextFunction) {
  try {
    await requireAdmin(req);
    const report = await getRecoveryReport();
    sendData(res, report);
  } catch (e) {
    next(e);
  }
}

export async function recoverStranded(req: Request, res: Response, next: NextFunction) {
  try {
    await requireAdmin(req);
    const result = await recoverStrandedReservations();
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function reconcilePending(req: Request, res: Response, next: NextFunction) {
  try {
    await requireAdmin(req);
    const result = await reconcilePendingTransactions();
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function recoveryCancel(req: Request, res: Response, next: NextFunction) {
  try {
    await requireAdmin(req);
    const result = await recoverUnresolvedCancellation(req.params.paymentId);
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}
