import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import * as fundingService from "../services/funding.service";
import { prisma } from "../repositories/prisma";

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

async function requireProjectAccess(actor: any, projectId: string, allowAdmin: boolean = true) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "NOT_FOUND", "project not found");

  if (allowAdmin && actor.role === "ADMIN") return project;
  if (actor.role === "AUDITOR") return project;
  if (actor.role === "CLIENT" && project.clientId === actor.id) return project;

  throw new ApiError(403, "FORBIDDEN", "not authorized for this project");
}

export async function getFunding(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    await requireProjectAccess(actor, req.params.projectId);
    const funding = await fundingService.ensureFunding(req.params.projectId);
    const available = await fundingService.getAvailableBalance(req.params.projectId);
    sendData(res, { funding, availableBalance: available });
  } catch (e) {
    next(e);
  }
}

export async function depositFunds(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    await requireProjectAccess(actor, req.params.projectId, false); // ADMIN cannot deposit
    const body = req.body ?? {};
    const deposit = await fundingService.recordDeposit({
      projectId: req.params.projectId,
      amountMinor: Number(body.amountMinor),
      currency: body.currency,
      reference: body.reference,
      createdById: actor.id,
    });
    sendData(res, { deposit }, 201);
  } catch (e) {
    next(e);
  }
}

export async function confirmDeposit(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    await requireProjectAccess(actor, req.params.projectId, false); // ADMIN cannot confirm
    const body = req.body ?? {};
    const result = await fundingService.confirmDeposit({
      projectId: req.params.projectId,
      depositId: body.depositId,
      confirmedById: actor.id,
    });
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function listLedger(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    await requireProjectAccess(actor, req.params.projectId);
    const entries = await fundingService.listLedger(req.params.projectId);
    sendData(res, { ledgerEntries: entries });
  } catch (e) {
    next(e);
  }
}
