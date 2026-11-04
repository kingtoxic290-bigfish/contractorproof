import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import {
  createPaymentInstruction,
  approvePaymentInstruction,
  transitionPaymentInstruction,
  createPaymentTransaction,
  submitPaymentInstruction,
} from "../services/payment.service";
import { prisma } from "../repositories/prisma";
import { MockPaymentProviderAdapter } from "../integrations/payment/MockPaymentProviderAdapter";

async function canAccessPayment(userId: string, role: string, instruction: any) {
  // ADMIN does not bypass payment access controls
  if (instruction.clientId === userId) return true;
  const project = await prisma.project.findUnique({ where: { id: instruction.projectId }, include: { Contractor: { select: { userId: true } } } });
  return project?.Contractor?.userId === userId || project?.clientId === userId;
}

export async function createPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const body = req.body ?? {};
    const instruction = await createPaymentInstruction({
      projectId: body.projectId,
      milestoneId: body.milestoneId,
      contractorId: body.contractorId,
      clientId: req.user!.id,
      beneficiaryId: body.beneficiaryId,
      agreementVersionId: body.agreementVersionId,
      amountMinor: Number(body.amountMinor),
      currency: body.currency,
      idempotencyKey: body.idempotencyKey,
      requestFingerprint: body.requestFingerprint ?? "",
    });
    sendData(res, { paymentInstruction: instruction }, 201);
  } catch (e) { next(e); }
}

export async function approvePayment(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await approvePaymentInstruction(req.params.paymentId, req.user!.id, req.body?.approvalHash ?? "");
    sendData(res, result);
  } catch (e) { next(e); }
}

export async function createTransaction(req: Request, res: Response, next: NextFunction) {
  try {
    const body = req.body ?? {};
    const transaction = await createPaymentTransaction({
      instructionId: req.params.paymentId,
      amountMinor: Number(body.amountMinor),
      currency: body.currency,
      idempotencyKey: body.idempotencyKey,
    });
    sendData(res, { paymentTransaction: transaction }, 201);
  } catch (e) { next(e); }
}

export async function submitPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const adapter = new MockPaymentProviderAdapter();
    const result = await submitPaymentInstruction(req.params.paymentId, adapter);
    sendData(res, result);
  } catch (e) { next(e); }
}

export async function getPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const instruction = await prisma.paymentInstruction.findUnique({ where: { id: req.params.paymentId } });
    if (!instruction) throw new ApiError(404, "NOT_FOUND", "not found");
    if (!(await canAccessPayment(req.user!.id, req.user!.role, instruction))) throw new ApiError(403, "FORBIDDEN", "forbidden");
    const transaction = await prisma.paymentTransaction.findUnique({ where: { instructionId: req.params.paymentId } });
    sendData(res, { paymentInstruction: instruction, paymentTransaction: transaction });
  } catch (e) { next(e); }
}

export async function listPayments(req: Request, res: Response, next: NextFunction) {
  try {
    const project = await prisma.project.findUnique({ where: { id: req.params.projectId }, include: { Contractor: { select: { userId: true } } } });
    if (!project) throw new ApiError(404, "NOT_FOUND", "not found");
    const allowed = req.user!.role === "ADMIN" || project.clientId === req.user!.id || project.Contractor?.userId === req.user!.id;
    if (!allowed) throw new ApiError(403, "FORBIDDEN", "forbidden");
    const instructions = await prisma.paymentInstruction.findMany({ where: { projectId: req.params.projectId } });
    sendData(res, { paymentInstructions: instructions });
  } catch (e) { next(e); }
}

export async function cancelPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const existing = await prisma.paymentInstruction.findUnique({ where: { id: req.params.paymentId } });
    if (!existing) throw new ApiError(404, "NOT_FOUND", "not found");
    if (!(await canAccessPayment(req.user!.id, req.user!.role, existing))) throw new ApiError(403, "FORBIDDEN", "forbidden");
    const instruction = await transitionPaymentInstruction(req.params.paymentId, "CANCELLED");
    sendData(res, { paymentInstruction: instruction });
  } catch (e) { next(e); }
}
