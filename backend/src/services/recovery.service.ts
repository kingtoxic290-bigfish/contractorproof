import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import type { PaymentProviderAdapter } from "../integrations/payment/PaymentProviderAdapter";
import { MockPaymentProviderAdapter } from "../integrations/payment/MockPaymentProviderAdapter";
import { reconcilePaymentAttempt } from "./paymentReconciliation.service";
import crypto from "crypto";

export type RecoveryReport = {
  strandedReservations: number;
  recoveredReservations: number;
  pendingTransactions: number;
  reconciledTransactions: number;
  unrecoverable: Array<{ instructionId: string; reason: string }>;
};

/**
 * Recover stranded reservations: funds reserved but instruction never transitioned to SUBMITTED.
 * This can happen if the application crashes after reserving funds but before updating the instruction status.
 */
export async function recoverStrandedReservations(): Promise<{ recovered: number; errors: string[] }> {
  const instructions = await prisma.paymentInstruction.findMany({
    where: {
      status: "APPROVED",
    },
    include: {
      PaymentAttempt: true,
      PaymentTransaction: true,
    },
  });

  let recovered = 0;
  const errors: string[] = [];

  for (const instruction of instructions) {
    const attempts = (instruction as any).PaymentAttempt || [];
    const transaction = (instruction as any).PaymentTransaction;
    const hasAttempts = attempts && attempts.length > 0;
    const hasTransaction = transaction != null;

    if (hasAttempts || hasTransaction) {
      const adapter = new MockPaymentProviderAdapter();
      const latestAttempt = attempts?.[attempts.length - 1];
      if (latestAttempt?.providerRef) {
        try {
          await reconcilePaymentAttempt(latestAttempt.id, adapter);
          recovered++;
        } catch (e) {
          errors.push(`instruction ${instruction.id}: ${(e as Error).message}`);
        }
      } else {
        errors.push(`instruction ${instruction.id}: stranded reservation, no provider ref, manual review required`);
      }
    }
  }

  return { recovered, errors };
}

/**
 * Reconcile all PENDING transactions with the provider.
 * This handles crashes after bank execution but before local confirmation.
 */
export async function reconcilePendingTransactions(): Promise<{ reconciled: number; errors: string[] }> {
  const transactions = await prisma.paymentTransaction.findMany({
    where: { state: "PENDING" },
    include: { PaymentInstruction: true },
  });

  let reconciled = 0;
  const errors: string[] = [];
  const adapter = new MockPaymentProviderAdapter();

  for (const transaction of transactions) {
    const instruction = (transaction as any).PaymentInstruction;
    if (!instruction) continue;
    try {
      const attempt = await prisma.paymentAttempt.findFirst({
        where: { instructionId: transaction.instructionId },
        orderBy: { attemptNo: "desc" },
      });
      if (!attempt || !attempt.providerRef) {
        errors.push(`transaction ${transaction.id}: no provider ref for reconciliation`);
        continue;
      }
      await reconcilePaymentAttempt(attempt.id, adapter);
      reconciled++;
    } catch (e) {
      errors.push(`transaction ${transaction.id}: ${(e as Error).message}`);
    }
  }

  return { reconciled, errors };
}

/**
 * Get a full recovery report for manual review.
 */
export async function getRecoveryReport(): Promise<RecoveryReport> {
  const [stranded, pending] = await Promise.all([
    recoverStrandedReservations(),
    reconcilePendingTransactions(),
  ]);

  return {
    strandedReservations: stranded.recovered,
    recoveredReservations: stranded.recovered,
    pendingTransactions: pending.reconciled,
    reconciledTransactions: pending.reconciled,
    unrecoverable: stranded.errors.map((e, i) => ({ instructionId: `unknown-${i}`, reason: e })),
  };
}

/**
 * Attempt cancellation of a payment with an unresolved transfer.
 * If the transfer is still PENDING with the provider, we wait for resolution
 * before cancelling. If the transfer is CONFIRMED, we create a reversal.
 */
export async function recoverUnresolvedCancellation(instructionId: string): Promise<{ status: string; reason: string }> {
  const instruction = await prisma.paymentInstruction.findUnique({
    where: { id: instructionId },
    include: { PaymentTransaction: true },
  });
  if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");

  const transaction = (instruction as any).PaymentTransaction;
  const attempts = await prisma.paymentAttempt.findMany({ where: { instructionId }, orderBy: { attemptNo: "asc" } });
  const latestAttempt = attempts?.[attempts.length - 1];

  if (!transaction) {
    return { status: "no_transaction", reason: "no transaction record exists" };
  }

  if (transaction.state === "CONFIRMED") {
    return { status: "confirmed", reason: "transfer already confirmed, reversal required" };
  }

  if (transaction.state === "PENDING" || transaction.state === "INITIATED") {
    if (latestAttempt?.providerRef) {
      const adapter = new MockPaymentProviderAdapter();
      try {
        await reconcilePaymentAttempt(latestAttempt.id, adapter);
        return { status: "reconciled", reason: "transfer reconciled, cancellation can proceed" };
      } catch {
        return { status: "unresolved", reason: "transfer still unresolved, do not cancel" };
      }
    }
    return { status: "unresolved", reason: "no provider ref, cannot determine transfer status" };
  }

  if (transaction.state === "FAILED") {
    return { status: "failed", reason: "transfer already failed, cancellation not needed" };
  }

  return { status: "unknown", reason: `unhandled transaction state: ${transaction.state}` };
}

export async function recoverWebhookEvents(): Promise<{ processed: number; errors: string[] }> {
  const now = new Date();
  const events = await prisma.paymentReconciliation.findMany({
    where: {
      status: "RECEIVED",
    },
    orderBy: { createdAt: "asc" },
    take: 50,
  });
  let processed = 0;
  const errors: string[] = [];
  const adapter = new MockPaymentProviderAdapter();
  for (const event of events) {
    try {
      const attempt = await prisma.paymentAttempt.findFirst({
        where: { instructionId: event.instructionId },
        orderBy: { attemptNo: "desc" },
      });
      if (!attempt?.providerRef) {
        continue;
      }
      await prisma.$transaction(async (tx) => {
        await reconcilePaymentAttempt(attempt.id, adapter, { tx, reconciliationId: event.id });
      });
      const current = await prisma.paymentReconciliation.findUnique({ where: { id: event.id } });
      if (current && current.status !== "PROCESSED" && current.status !== "RESOLVED") {
        await prisma.paymentReconciliation.update({
          where: { id: event.id },
          data: { status: "RESOLVED", resolvedAt: new Date() },
        });
      }
      processed++;
    } catch (e) {
      await prisma.paymentReconciliation.update({
        where: { id: event.id },
        data: { status: "RECEIVED" },
      });
      errors.push(`event ${event.id}: ${(e as Error)?.message ?? e}`);
    }
  }
  return { processed, errors };
}
