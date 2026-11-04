import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import type { PaymentProviderAdapter } from "../integrations/payment/PaymentProviderAdapter";
import { recordPaymentTx, releaseReservationTx } from "./payment.service";
import crypto from "crypto";

const CONFIRMED_STATES = new Set(["PROVIDER_CONFIRMED", "REVERSED"]);
const TERMINAL_TRANSACTION_STATES = new Set(["CONFIRMED", "REVERSED"]);
const RECONCILABLE_ATTEMPT_STATES = new Set(["SUBMITTED", "PROVIDER_PENDING", "ACCEPTED", "FAILED"]);
const LEASE_MS = 30000;
const RETRY_DELAY_MS = 5000;

async function finalizeReconciliation(tx: any, reconciliationId: string) {
  await tx.paymentReconciliation.update({
    where: { id: reconciliationId },
    data: {
      status: "PROCESSED",
      processedAt: new Date(),
      resolvedAt: new Date(),
      leaseExpiresAt: null,
      claimExpiresAt: null,
      claimToken: null,
      nextRetryAt: null,
      lastError: null,
    },
  });
}

async function verifyClaimOwnership(tx: any, reconciliationId: string, claimToken: string | undefined): Promise<boolean> {
  if (!reconciliationId || !claimToken) {
    return true;
  }
  const rec = await tx.paymentReconciliation.findUnique({ where: { id: reconciliationId } });
  if (!rec) {
    return true;
  }
  const now = new Date();
  if (rec.status === "PROCESSED") {
    return false;
  }
  if (rec.claimToken !== claimToken) {
    if (rec.status === "PROCESSING" && rec.leaseExpiresAt && rec.leaseExpiresAt > now) {
      return false;
    }
    throw new ApiError(409, "STALE_CLAIM", "stale claim token");
  }
  if (rec.claimExpiresAt && rec.claimExpiresAt < now) {
    throw new ApiError(409, "STALE_CLAIM", "stale claim");
  }
  return true;
}

export async function reconcilePaymentAttempt(attemptId: string, adapter: PaymentProviderAdapter, options?: { tx?: any; reconciliationId?: string; claimToken?: string }) {
  const base = options?.tx ?? prisma;
  const attempt = await base.paymentAttempt.findUnique({ where: { id: attemptId }, include: { PaymentInstruction: true } });
  if (!attempt) throw new ApiError(404, "NOT_FOUND", "attempt not found");
  if (!attempt.providerRef) throw new ApiError(409, "MISSING_PROVIDER_REF", "provider reference missing");

  let result;
  try {
    result = await adapter.queryStatus(attempt.providerRef);
  } catch {
    return { status: "UNKNOWN" as const };
  }

  if (result?.status === "UNKNOWN" || result?.status === "PENDING" || result?.status === "CANCELLATION_PENDING") {
    return result;
  }

  const run = async (tx: any) => {
    const claimIsCurrent = await verifyClaimOwnership(tx, options?.reconciliationId ?? "", options?.claimToken ?? "");
    if (!claimIsCurrent) {
      return result;
    }

    const instruction = await tx.paymentInstruction.findUnique({ where: { id: attempt.instructionId } });
    if (instruction && CONFIRMED_STATES.has(instruction.status as string)) {
      if (options?.reconciliationId) {
        await finalizeReconciliation(tx, options.reconciliationId);
      }
      return result;
    }

    const transaction = await tx.paymentTransaction.findUnique({ where: { instructionId: attempt.instructionId } });
    if (transaction && TERMINAL_TRANSACTION_STATES.has(transaction.state as string)) {
      if (options?.reconciliationId) {
        await finalizeReconciliation(tx, options.reconciliationId);
      }
      return result;
    }

    const updated = await tx.paymentAttempt.updateMany({
      where: { id: attemptId, status: { in: Array.from(RECONCILABLE_ATTEMPT_STATES) } },
      data: { status: result.status, finishedAt: new Date() },
    });
    if (updated.count === 0) {
      if (options?.reconciliationId) {
        await finalizeReconciliation(tx, options.reconciliationId);
      }
      return;
    }

    if (!instruction) return;
    if (!CONFIRMED_STATES.has(instruction.status as string)) {
      const hold = await tx.disputeHold.findFirst({ where: { projectId: instruction.projectId, active: true } });
      if (hold) throw new ApiError(409, "DISPUTE_HOLD_ACTIVE", "active dispute hold on project");
    }

    if (result.status === "CONFIRMED") {
      if (instruction.status === "REVERSED" || (transaction && TERMINAL_TRANSACTION_STATES.has(transaction.state as string))) {
        if (options?.reconciliationId) {
          await finalizeReconciliation(tx, options.reconciliationId);
        }
        return result;
      }
      if (transaction) {
        await tx.paymentTransaction.update({
          where: { id: transaction.id },
          data: { state: "CONFIRMED", bankReference: result.providerRef ?? attempt.providerRef ?? transaction.bankReference },
        });
      }
      await tx.paymentInstruction.update({ where: { id: attempt.instructionId }, data: { status: "PROVIDER_CONFIRMED" } });
      await tx.paymentAllocation.updateMany({ where: { instructionId: attempt.instructionId, status: "RESERVED" }, data: { status: "CONFIRMED" } });
      await recordPaymentTx(tx, instruction.projectId, instruction.amountMinor, instruction.currency, result.providerRef ?? attempt.providerRef ?? "", "PaymentTransaction", instruction.id);
    } else if (result.status === "FAILED") {
      if (instruction.status === "PROVIDER_CONFIRMED" || instruction.status === "REVERSED" || instruction.status === "FAILED") {
        if (options?.reconciliationId) {
          await finalizeReconciliation(tx, options.reconciliationId);
        }
        return result;
      }
      if (transaction && (transaction.state === "CONFIRMED" || transaction.state === "FAILED")) {
        if (options?.reconciliationId) {
          await finalizeReconciliation(tx, options.reconciliationId);
        }
        return result;
      }
      if (transaction) {
        await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { state: "FAILED" } });
      }
      await tx.paymentInstruction.update({ where: { id: attempt.instructionId }, data: { status: "FAILED" } });
      await tx.paymentAllocation.updateMany({ where: { instructionId: attempt.instructionId, status: "RESERVED" }, data: { status: "RELEASED" } });
      await releaseReservationTx(tx, instruction.projectId, instruction.amountMinor, instruction.currency, result.providerRef ?? attempt.providerRef ?? "", "PaymentTransaction", instruction.id);
    }

    if (options?.reconciliationId) {
      await finalizeReconciliation(tx, options.reconciliationId);
    }
    return result;
  };

  if (options?.tx) {
    await run(options.tx);
  } else {
    await prisma.$transaction(async (tx) => {
      await run(tx);
    });
  }

  return result;
}

export async function reconcileByProviderEvent(adapter: PaymentProviderAdapter, input: {
  provider: string;
  providerEventId: string;
  providerRef: string;
  status: string;
  amountMinor: number;
  currency?: string;
}) {
  if (!input.provider) {
    throw new ApiError(400, "INVALID_PROVIDER", "provider name is required");
  }

  const attempt = await prisma.paymentAttempt.findFirst({
    where: { providerRef: input.providerRef },
    include: { PaymentInstruction: true },
  });
  if (!attempt) {
    throw new ApiError(404, "NOT_FOUND", "no payment attempt for provider reference");
  }

  const instruction = attempt.PaymentInstruction;
  if (!instruction) {
    throw new ApiError(404, "NOT_FOUND", "no payment instruction for payment attempt");
  }

  if (input.provider !== "mock") {
    throw new ApiError(409, "PROVIDER_IDENTITY_MISMATCH", "provider identity does not match the stored payment attempt");
  }
  if (instruction.amountMinor !== input.amountMinor) {
    throw new ApiError(409, "AMOUNT_MISMATCH", "provider event amount does not match payment instruction amount");
  }
  if (input.currency && instruction.currency !== input.currency) {
    throw new ApiError(409, "CURRENCY_MISMATCH", "provider event currency does not match payment instruction currency");
  }

  let providerStatus;
  try {
    providerStatus = await adapter.queryStatus(input.providerRef);
  } catch {
    providerStatus = { status: "UNKNOWN", providerRef: input.providerRef };
  }
  if (providerStatus.providerRef && providerStatus.providerRef !== input.providerRef) {
    throw new ApiError(409, "PROVIDER_REF_MISMATCH", "provider reference does not match the stored payment attempt");
  }
  if (providerStatus.status === "UNKNOWN" || providerStatus.status === "PENDING" || providerStatus.status === "CANCELLATION_PENDING") {
    return { status: "pending", id: attempt.id };
  }

  if (input.status === "FAILED") {
    const existing = await prisma.paymentReconciliation.findUnique({ where: { provider_providerEventId: { provider: input.provider, providerEventId: input.providerEventId } } });
    if (existing && existing.status === "PROCESSED") {
      return { status: "duplicate", id: existing.id };
    }
  }

  const transaction = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
  const alreadyFinal =
    instruction.status === "PROVIDER_CONFIRMED" ||
    instruction.status === "REVERSED" ||
    transaction?.state === "CONFIRMED" ||
    transaction?.state === "REVERSED";

  if (alreadyFinal && input.status !== providerStatus.status && input.status !== "UNKNOWN" && input.status !== "PENDING" && input.status !== "CANCELLATION_PENDING") {
    return { status: "duplicate", id: attempt.id };
  }

  if (input.status !== providerStatus.status && input.status !== "UNKNOWN" && input.status !== "PENDING" && input.status !== "CANCELLATION_PENDING") {
    throw new ApiError(409, "PROVIDER_STATUS_MISMATCH", `provider status ${providerStatus.status} does not match event status ${input.status}`);
  }

  let reconciliation;
  const claimRow = async (tx: any, rowId: string) => {
    const row = await tx.paymentReconciliation.findUnique({ where: { id: rowId } });
    if (!row) return null;
    const now = new Date();
    if (row.status === "PROCESSED") {
      return { status: "duplicate", id: row.id };
    }
    if (row.status === "PROCESSING" && row.leaseExpiresAt && row.leaseExpiresAt > now) {
      return { status: "duplicate", id: row.id };
    }
    const claimToken = crypto.randomUUID();
    const updated = await tx.paymentReconciliation.update({
      where: { id: row.id },
      data: {
        status: "PROCESSING",
        processingAttempts: { increment: 1 },
        leaseExpiresAt: new Date(Date.now() + LEASE_MS),
        claimToken,
        claimExpiresAt: new Date(Date.now() + LEASE_MS),
        lastError: null,
        nextRetryAt: null,
      },
    });
    return updated;
  };

  try {
    reconciliation = await prisma.$transaction(async (tx) => {
      const created = await tx.paymentReconciliation.create({
        data: {
          provider: input.provider,
          providerEventId: input.providerEventId,
          providerRef: input.providerRef,
          instructionId: attempt.instructionId,
          amountMinor: input.amountMinor,
          status: "RECEIVED",
        },
      });
      return claimRow(tx, created.id);
    });
    if ((reconciliation as any)?.status === "duplicate") {
      return reconciliation as { status: "duplicate"; id: string };
    }
  } catch (e: any) {
    if (e?.code === "P2002") {
      const existing = await prisma.$transaction(async (tx) => {
        const row = await tx.paymentReconciliation.findUnique({
          where: { provider_providerEventId: { provider: input.provider, providerEventId: input.providerEventId } },
        });
        if (!row) throw e;
        await tx.$queryRaw`SELECT id FROM "PaymentReconciliation" WHERE id = ${row.id} FOR UPDATE`;
        return claimRow(tx, row.id);
      });

      if ((existing as any)?.status === "duplicate") {
        return existing as { status: "duplicate"; id: string };
      }
      reconciliation = existing as any;
    } else {
      throw e;
    }
  }

  const claimToken = reconciliation.claimToken ?? undefined;
  try {
    await prisma.$transaction(async (tx) => {
      await reconcilePaymentAttempt(attempt.id, adapter, { tx, reconciliationId: reconciliation!.id, claimToken });
    });
    const current = await prisma.paymentReconciliation.findUnique({ where: { id: reconciliation.id } });
    if (current && current.status !== "PROCESSED") {
      await finalizeReconciliation(prisma, reconciliation.id);
    }
    return { status: "processed", id: reconciliation.id };
  } catch (e: any) {
    if (e?.message?.includes("STALE_CLAIM")) {
      const current = await prisma.paymentReconciliation.findUnique({ where: { id: reconciliation.id } });
      if (current && (current.status === "PROCESSED" || (current.status === "PROCESSING" && current.leaseExpiresAt && current.leaseExpiresAt > new Date()))) {
        return { status: "duplicate", id: current.id };
      }
      throw e;
    }
    await prisma.paymentReconciliation.update({
      where: { id: reconciliation.id },
      data: {
        status: "RECEIVED",
        leaseExpiresAt: null,
        claimExpiresAt: null,
        claimToken: null,
        nextRetryAt: new Date(Date.now() + RETRY_DELAY_MS),
        lastError: String(e?.message ?? e).slice(0, 500),
      },
    });
    throw e;
  }
}
