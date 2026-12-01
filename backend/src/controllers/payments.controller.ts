import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import {
  createPaymentInstruction,
  approvePaymentInstruction,
  transitionPaymentInstruction,
  createPaymentTransaction,
  submitPaymentInstruction,
  getPaymentInstruction,
  listPaymentsForProject,
} from "../services/payment.service";
import { prisma } from "../repositories/prisma";
import { MockPaymentProviderAdapter } from "../integrations/payment/MockPaymentProviderAdapter";

async function actorUserId(req: Request): Promise<string> {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user.id;
}

export async function createPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = await actorUserId(req);
    const body = req.body ?? {};
    const instruction = await createPaymentInstruction({
      actorUserId: userId,
      projectId: body.projectId,
      milestoneId: body.milestoneId,
      contractorId: body.contractorId,
      clientId: userId,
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
    const userId = await actorUserId(req);
    const result = await approvePaymentInstruction(req.params.paymentId, userId, req.body?.approvalHash ?? "");
    sendData(res, result);
  } catch (e) { next(e); }
}

export async function createTransaction(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = await actorUserId(req);
    const body = req.body ?? {};
    const transaction = await createPaymentTransaction({
      actorUserId: userId,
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
    const userId = await actorUserId(req);
    const adapter = new MockPaymentProviderAdapter();
    const result = await submitPaymentInstruction(req.params.paymentId, adapter, userId);
    sendData(res, result);
  } catch (e) { next(e); }
}

export async function getPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = await actorUserId(req);
    const instruction = await getPaymentInstruction(req.params.paymentId, userId);
    const transaction = await prisma.paymentTransaction.findUnique({ where: { instructionId: req.params.paymentId } });
    sendData(res, { paymentInstruction: instruction, paymentTransaction: transaction });
  } catch (e) { next(e); }
}

export async function listPayments(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = await actorUserId(req);
    const instructions = await listPaymentsForProject(req.params.projectId, userId);
    sendData(res, { paymentInstructions: instructions });
  } catch (e) { next(e); }
}

export async function cancelPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const userId = await actorUserId(req);
    const instruction = await getPaymentInstruction(req.params.paymentId, userId);
    const updated = await transitionPaymentInstruction(req.params.paymentId, "CANCELLED", userId);
    sendData(res, { paymentInstruction: updated });
  } catch (e) { next(e); }
}
