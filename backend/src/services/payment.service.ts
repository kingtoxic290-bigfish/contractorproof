import crypto from "crypto";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import { checkPaymentEligibility } from "./eligibility.service";
import type { PaymentProviderAdapter } from "../integrations/payment/PaymentProviderAdapter";
import { calculateNetAmount } from "./agreement.service";
import { reserveFunds, releaseReservation, recordPayment, postJournal } from "./funding.service";

export type PaymentInstructionStatus =
  | "DRAFT"
  | "APPROVED"
  | "SUBMITTED"
  | "PROVIDER_PENDING"
  | "PROVIDER_CONFIRMED"
  | "FAILED"
  | "CANCELLED_PENDING"
  | "CANCELLED"
  | "REVERSED";

export type PaymentTransactionState = "INITIATED" | "PENDING" | "CONFIRMED" | "FAILED" | "REVERSED";

const VALID_TRANSITIONS: Record<PaymentInstructionStatus, PaymentInstructionStatus[]> = {
  DRAFT: ["APPROVED", "CANCELLED"],
  APPROVED: ["SUBMITTED", "CANCELLED"],
  SUBMITTED: ["PROVIDER_PENDING", "FAILED", "CANCELLED_PENDING"],
  PROVIDER_PENDING: ["PROVIDER_CONFIRMED", "FAILED", "CANCELLED_PENDING"],
  PROVIDER_CONFIRMED: ["REVERSED"],
  FAILED: ["SUBMITTED"],
  CANCELLED_PENDING: ["CANCELLED", "FAILED"],
  CANCELLED: [],
  REVERSED: [],
};

export function assertValidTransition(from: PaymentInstructionStatus, to: PaymentInstructionStatus): void {
  if (!VALID_TRANSITIONS[from].includes(to)) {
    throw new ApiError(409, "INVALID_PAYMENT_TRANSITION", `cannot transition from ${from} to ${to}`);
  }
}

/**
 * Resolve a payment instruction to its project and enforce that the caller is an
 * actual participant of that project (project client or project contractor).
 * Ordinary payment operations have no blanket global ADMIN bypass: ADMIN callers
 * must still be a participant of the target project.
 */
async function assertProjectPaymentActor(
  tx: any,
  projectId: string,
  userId: string,
  options: { requireClient?: boolean } = {},
): Promise<any> {
  const project = await tx.project.findUnique({
    where: { id: projectId },
    include: { Contractor: { select: { userId: true } } },
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  const isClient = project.clientId === userId;
  const isContractor = Boolean(project.Contractor) && project.Contractor.userId === userId;
  if (!isClient && !isContractor) {
    throw new ApiError(403, "FORBIDDEN", "not a participant of this project");
  }
  if (options.requireClient && !isClient) {
    throw new ApiError(403, "FORBIDDEN", "only the project client may perform this action");
  }
  return project;
}

export async function createPaymentInstruction(input: {
  actorUserId: string;
  projectId: string;
  milestoneId: string;
  contractorId: string;
  clientId: string;
  beneficiaryId: string;
  agreementVersionId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  requestFingerprint: string;
}) {
  if (input.amountMinor <= 0) throw new ApiError(400, "INVALID_AMOUNT", "amount must be positive");

  const eligibility = await checkPaymentEligibility({
    projectId: input.projectId,
    milestoneId: input.milestoneId,
    contractorId: input.contractorId,
    beneficiaryId: input.beneficiaryId,
    amountMinor: input.amountMinor,
    currency: input.currency,
  });
  if (!eligibility.eligible) {
    throw new ApiError(409, "INELIGIBLE_PAYMENT", `payment ineligible: ${eligibility.reasons.join("; ")}`);
  }

  return prisma.$transaction(async (tx) => {
    await assertProjectPaymentActor(tx, input.projectId, input.actorUserId);
    const project = await tx.project.findUnique({ where: { id: input.projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    const milestone = await tx.milestone.findUnique({ where: { id: input.milestoneId } });
    if (!milestone || milestone.projectId !== input.projectId) {
      throw new ApiError(404, "MILESTONE_NOT_FOUND", "milestone not found");
    }
    if (milestone.status !== "VERIFIED") {
      throw new ApiError(409, "MILESTONE_NOT_VERIFIED", "milestone must be verified");
    }
    const hold = await tx.disputeHold.findFirst({ where: { projectId: input.projectId, active: true } });
    if (hold) throw new ApiError(409, "DISPUTE_HOLD", "active dispute hold");

    if (!milestone.approvedAmountMinor || !milestone.paymentCurrency) {
      throw new ApiError(409, "MILESTONE_PAYMENT_TERMS_MISSING", "milestone payment terms missing");
    }
    if (milestone.paymentCurrency !== input.currency) {
      throw new ApiError(409, "CURRENCY_MISMATCH", "currency mismatch");
    }

      // Existing confirmed payments for this milestone
      const allocations = await tx.paymentAllocation.findMany({ where: { milestoneId: input.milestoneId } });
      const instructionIds = allocations.map((a: any) => a.instructionId || a.PaymentInstructionId);
      const confirmedInstructions = instructionIds.length
        ? await tx.paymentInstruction.findMany({ where: { id: { in: instructionIds }, status: "PROVIDER_CONFIRMED" } })
        : [];
      const confirmedIds = new Set(confirmedInstructions.map((i: any) => i.id));
      const reservedTotal = allocations.reduce((sum: number, a: any) => {
        const instr = confirmedIds.has(a.instructionId || a.PaymentInstructionId) ? null : a;
        return sum + (instr ? a.amountMinor : 0);
      }, 0);
      const confirmedTotal = allocations.reduce((sum: number, a: any) => (confirmedIds.has(a.instructionId || a.PaymentInstructionId) ? sum + a.amountMinor : sum), 0);
    if (confirmedTotal + reservedTotal + input.amountMinor > milestone.approvedAmountMinor) {
      throw new ApiError(409, "INSUFFICIENT_ALLOCATION", "exceeds milestone allocation");
    }

    const existing = await tx.paymentInstruction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.requestFingerprint !== input.requestFingerprint) {
        throw new ApiError(409, "IDEMPOTENCY_MISMATCH", "idempotency key reused with different details");
      }
      return existing;
    }

    const instruction = await tx.paymentInstruction.create({
      data: {
        id: crypto.randomUUID(),
        projectId: input.projectId,
        milestoneId: input.milestoneId,
        contractorId: input.contractorId,
        beneficiaryId: input.beneficiaryId,
        clientId: input.clientId,
        agreementVersionId: input.agreementVersionId,
        amountMinor: input.amountMinor,
        currency: input.currency,
        idempotencyKey: input.idempotencyKey,
        requestFingerprint: input.requestFingerprint,
        status: "DRAFT",
        updatedAt: new Date(),
      } as any,
    });
    await tx.paymentAllocation.create({
      data: { id: crypto.randomUUID(), instructionId: instruction.id, milestoneId: input.milestoneId, amountMinor: input.amountMinor, updatedAt: new Date() } as any,
    });
    return instruction;
  });
}

export async function approvePaymentInstruction(
  instructionId: string,
  approverId: string,
  approvalHash: string,
) {
  return prisma.$transaction(async (tx) => {
    const instruction = await tx.paymentInstruction.findUnique({ where: { id: instructionId } });
    if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");

    await tx.$queryRaw`SELECT id FROM "Project" WHERE id = ${instruction.projectId} FOR UPDATE`;
    // Only the project client may approve; caller must be a participant of the project.
    await assertProjectPaymentActor(tx, instruction.projectId, approverId, { requireClient: true });
    const project = await tx.project.findUnique({ where: { id: instruction.projectId } });
    if (!project) throw new ApiError(404, "NOT_FOUND", "project not found");
    const approvalHold = await tx.disputeHold.findFirst({ where: { projectId: instruction.projectId, active: true } });
    if (approvalHold) throw new ApiError(409, "DISPUTE_HOLD_ACTIVE", "active dispute hold on project");

    // ADMIN does not bypass client approval for payment execution
    assertValidTransition(instruction.status as PaymentInstructionStatus, "APPROVED");
    if (!instruction.beneficiaryId) {
      throw new ApiError(409, "MISSING_BENEFICIARY", "instruction has no beneficiary");
    }

    // Prevent approval reuse: one approval per instruction
    const existingApproval = await tx.paymentApproval.findUnique({ where: { instructionId } });
    if (existingApproval) {
      throw new ApiError(409, "APPROVAL_EXISTS", "payment instruction already approved");
    }

    const beneficiary = await tx.contractorBeneficiary.findUnique({ where: { id: instruction.beneficiaryId } });
    if (!beneficiary || beneficiary.status !== "VERIFIED") {
      throw new ApiError(409, "BENEFICIARY_NOT_VERIFIED", "beneficiary must be verified to approve");
    }

    const approval = await tx.paymentApproval.create({
      data: {
        id: crypto.randomUUID(),
        instructionId,
        approverId,
        amountMinor: instruction.amountMinor,
        currency: instruction.currency,
        beneficiaryId: instruction.beneficiaryId,
        beneficiarySnapshot: {
          bankName: beneficiary.bankName,
          accountNumber: beneficiary.accountNumber,
          accountHolder: beneficiary.accountHolder,
          status: beneficiary.status,
        },
        agreementVersionId: instruction.agreementVersionId,
        approvalHash,
        approvedAt: new Date(),
        createdAt: new Date(),
      } as any,
    });
    await tx.paymentInstruction.update({ where: { id: instructionId }, data: { status: "APPROVED" } });
    return { instruction, approval };
  });
}

export async function createPaymentTransaction(input: {
  actorUserId: string;
  instructionId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
}) {
  const instruction = await prisma.paymentInstruction.findUnique({ where: { id: input.instructionId } });
  if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
  // Resolve the instruction to its project and enforce caller is a project participant.
  await assertProjectPaymentActor(prisma, instruction.projectId, input.actorUserId);
  if (instruction.status !== "APPROVED") {
    throw new ApiError(409, "INVALID_STATE", "instruction must be approved");
  }
  if (!instruction.beneficiaryId) {
    throw new ApiError(409, "MISSING_BENEFICIARY", "instruction has no beneficiary");
  }
  const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: instruction.beneficiaryId } });
  if (!beneficiary || beneficiary.status !== "VERIFIED") {
    throw new ApiError(409, "BENEFICIARY_NOT_VERIFIED", "beneficiary must be verified");
  }

  const existingTx = await prisma.paymentTransaction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
  if (existingTx) return existingTx;

  return prisma.paymentTransaction.create({
    data: {
      instructionId: input.instructionId,
      state: "INITIATED",
      bankReference: null,
      idempotencyKey: input.idempotencyKey,
      amountMinor: input.amountMinor,
      currency: input.currency,
      beneficiarySnapshot: {
        bankName: beneficiary.bankName,
        accountNumber: beneficiary.accountNumber,
        accountHolder: beneficiary.accountHolder,
        status: beneficiary.status,
      },
      agreementVersionId: instruction.agreementVersionId,
    },
  });
}

export async function submitPaymentInstruction(
  id: string,
  adapter: PaymentProviderAdapter,
  actorUserId: string,
) {
  const instruction = await prisma.paymentInstruction.findUnique({ where: { id } });
  if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
  // Resolve the instruction to its project and enforce caller is a project participant.
  await assertProjectPaymentActor(prisma, instruction.projectId, actorUserId);

  if (instruction.beneficiaryId) {
    const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: instruction.beneficiaryId } });
    if (!beneficiary || beneficiary.status !== "VERIFIED") {
      throw new ApiError(409, "BENEFICIARY_NOT_VERIFIED", "beneficiary must be verified");
    }
  }

  const existingAttempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: id }, orderBy: { attemptNo: "desc" } });
  if (existingAttempt?.providerRef && instruction.status !== "FAILED") {
    return { instruction, attempt: existingAttempt, result: { status: "ACCEPTED" as const, providerRef: existingAttempt.providerRef } };
  }
  if (instruction.status !== "APPROVED" && instruction.status !== "SUBMITTED" && instruction.status !== "FAILED") {
    throw new ApiError(409, "INVALID_STATE", "instruction must be approved or failed for retry");
  }

  return prisma.$transaction(async (tx) => {
    // Re-check state inside the transaction (another request may have changed it)
    await tx.$queryRaw`SELECT id FROM "Project" WHERE id = (SELECT "projectId" FROM "PaymentInstruction" WHERE id = ${id}) FOR UPDATE`;
    const current = await tx.paymentInstruction.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, "NOT_FOUND", "instruction not found");
    const submissionHold = await tx.disputeHold.findFirst({ where: { projectId: current.projectId, active: true } });
    if (submissionHold) throw new ApiError(409, "DISPUTE_HOLD_ACTIVE", "active dispute hold on project");
    const eligibility = await checkPaymentEligibility({
      projectId: current.projectId,
      milestoneId: current.milestoneId,
      contractorId: current.contractorId,
      beneficiaryId: current.beneficiaryId as string,
      amountMinor: current.amountMinor,
      currency: current.currency,
    }, tx);
    if (!eligibility.eligible) {
      throw new ApiError(409, "PAYMENT_NOT_ELIGIBLE", eligibility.reasons.join("; "));
    }
    if (current.status !== "APPROVED" && current.status !== "SUBMITTED" && current.status !== "FAILED") {
      throw new ApiError(409, "INVALID_STATE", "instruction must be approved, submitted, or failed for retry");
    }

    if (current.status === "FAILED") {
      await tx.paymentAllocation.create({
        data: {
          id: crypto.randomUUID(),
          instructionId: id,
          milestoneId: current.milestoneId,
          amountMinor: current.amountMinor,
          status: "RESERVED",
          updatedAt: new Date(),
        },
      } as any);
    }

    // Atomic reserve inside the same transaction as the status transition
    const affected = await (tx as any).$executeRaw`
      UPDATE "ProjectFunding"
      SET "reservedMinor" = "reservedMinor" + ${current.amountMinor}, "updatedAt" = NOW()
      WHERE "projectId" = ${current.projectId}
        AND "confirmedDepositMinor" - "reservedMinor" - "confirmedPaymentMinor" >= ${current.amountMinor}
    `;
    if (Number(affected) === 0) {
      throw new ApiError(409, "INSUFFICIENT_FUNDS", "insufficient available funds");
    }
    const funding = await tx.projectFunding.findUnique({ where: { projectId: current.projectId } });
    const balance = funding!.confirmedDepositMinor - funding!.reservedMinor - funding!.confirmedPaymentMinor;

    // Atomic status transition: only one request can move APPROVED/FAILED -> SUBMITTED
    const claimed = await tx.paymentInstruction.updateMany({
      where: { id, status: { in: ["APPROVED", "FAILED"] } },
      data: { status: "SUBMITTED" },
    });
    if (claimed.count === 0) {
      // Another request already transitioned this instruction; release our reservation
      await tx.$executeRaw`
        UPDATE "ProjectFunding"
        SET "reservedMinor" = "reservedMinor" - ${current.amountMinor}, "updatedAt" = NOW()
        WHERE "projectId" = ${current.projectId}
      `;
      if (existingAttempt) {
        return { instruction, attempt: existingAttempt, result: { status: "ACCEPTED" as const, providerRef: existingAttempt.providerRef } };
      }
      throw new ApiError(409, "INVALID_STATE", "instruction not available for submission");
    }

    const attemptNo = (existingAttempt?.attemptNo ?? 0) + 1;
    const attempt = await tx.paymentAttempt.create({
      data: { id: crypto.randomUUID(), instructionId: id, attemptNo, status: "SUBMITTED" } as any,
    });

    // Ensure a transaction record exists for tracking
    let transaction = await tx.paymentTransaction.findUnique({ where: { instructionId: id } });
    if (!transaction) {
      const beneficiary = await tx.contractorBeneficiary.findUnique({
        where: { id: current.beneficiaryId as string },
      });
      if (!beneficiary || beneficiary.status !== "VERIFIED") {
        throw new ApiError(409, "BENEFICIARY_NOT_VERIFIED", "beneficiary must be verified to submit");
      }
      transaction = await tx.paymentTransaction.create({
        data: {
          id: crypto.randomUUID(),
          instructionId: id,
          state: "PENDING",
          idempotencyKey: current.idempotencyKey,
          amountMinor: current.amountMinor,
          currency: current.currency,
          beneficiarySnapshot: {
            bankName: beneficiary?.bankName ?? "",
            accountNumber: beneficiary?.accountNumber ?? "",
            accountHolder: beneficiary?.accountHolder ?? "",
            status: "VERIFIED",
          },
          agreementVersionId: current.agreementVersionId ?? undefined,
          updatedAt: new Date(),
        } as any,
      });
    } else if (transaction.state === "INITIATED") {
      const beneficiary = await tx.contractorBeneficiary.findUnique({
        where: { id: current.beneficiaryId as string },
      });
      if (!beneficiary || beneficiary.status !== "VERIFIED") {
        throw new ApiError(409, "BENEFICIARY_NOT_VERIFIED", "beneficiary must be verified to submit");
      }
      await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { state: "PENDING" } });
    }

    let result;
    let timeoutError: ApiError | null = null;
    try {
      result = await adapter.submit({ instructionId: id, externalReference: current.idempotencyKey, amountMinor: current.amountMinor, currency: current.currency, recipientRef: current.contractorId });
    } catch {
      timeoutError = new ApiError(504, "PROVIDER_TIMEOUT", "PROVIDER_TIMEOUT: provider outcome uncertain - do not blindly retry");
      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "FAILED", finishedAt: new Date(), error: "provider timeout or unknown" } });
      await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { state: "FAILED" } });
      await tx.paymentInstruction.update({ where: { id }, data: { status: "FAILED" } });
      await tx.paymentAllocation.updateMany({ where: { instructionId: id, status: "RESERVED" }, data: { status: "RELEASED" } });
      await tx.$executeRaw`
        UPDATE "ProjectFunding"
        SET "reservedMinor" = "reservedMinor" - ${current.amountMinor}, "updatedAt" = NOW()
        WHERE "projectId" = ${current.projectId}
      `;
      return { instruction, attempt, result: { status: "FAILED" as const, providerRef: null, message: "provider timeout or unknown" }, error: timeoutError };
    }

    await tx.paymentAttempt.update({
      where: { id: attempt.id },
      data: { status: result.status, providerRef: result.providerRef, finishedAt: new Date() },
    });

    if (result.status === "CONFIRMED") {
      await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { state: "CONFIRMED", bankReference: result.providerRef } });
      await tx.paymentInstruction.update({ where: { id }, data: { status: "PROVIDER_CONFIRMED" } });
      await tx.paymentAllocation.updateMany({ where: { instructionId: id, status: "RESERVED" }, data: { status: "CONFIRMED" } });
      await recordPaymentTx(tx, current.projectId, current.amountMinor, current.currency, result.providerRef ?? id, "PaymentTransaction", current.id);
    } else if (result.status === "FAILED") {
      await tx.paymentTransaction.update({ where: { id: transaction.id }, data: { state: "FAILED" } });
      await tx.paymentInstruction.update({ where: { id }, data: { status: "FAILED" } });
      await tx.paymentAllocation.updateMany({ where: { instructionId: id, status: "RESERVED" }, data: { status: "RELEASED" } });
      await releaseReservationTx(tx, current.projectId, current.amountMinor, current.currency, result.providerRef ?? id, "PaymentTransaction", current.id);
    } else {
      await tx.paymentInstruction.update({ where: { id }, data: { status: "SUBMITTED" } });
    }

    return { instruction, attempt, result };
  }).then((response: any) => {
    if (response?.error) {
      throw response.error;
    }
    return response;
  });
}

export async function recordPaymentTx(tx: any, projectId: string, amountMinor: number, currency: string, reference: string, referenceType: string, instructionId?: string) {
  const affected = await (tx as any).$executeRaw`
    UPDATE "ProjectFunding"
    SET "reservedMinor" = "reservedMinor" - ${amountMinor},
        "confirmedPaymentMinor" = "confirmedPaymentMinor" + ${amountMinor},
        "updatedAt" = NOW()
    WHERE "projectId" = ${projectId}
      AND "reservedMinor" >= ${amountMinor}
  `;
  if (Number(affected) === 0) {
    throw new ApiError(409, "INSUFFICIENT_RESERVATION", "insufficient reserved funds to record payment");
  }
  const funding = await tx.projectFunding.findUnique({ where: { projectId } });
  const balance = funding!.confirmedDepositMinor - funding!.reservedMinor - funding!.confirmedPaymentMinor;
  await postJournal(tx, {
    projectId,
    reference,
    idempotencyKey: `payment:${instructionId ?? reference}`,
    description: "Payment settled",
    entries: [
      {
        accountCode: "PS-001",
        accountName: "Payment Settlement",
        accountType: "PAYMENT_SETTLEMENT",
        currency,
        direction: "DEBIT",
        type: "PAYMENT",
        amountMinor,
        referenceType,
      },
      {
        accountCode: "RF-001",
        accountName: "Reserved Funds",
        accountType: "RESERVED_FUNDS",
        currency,
        direction: "CREDIT",
        type: "RELEASE",
        amountMinor,
        referenceType,
      },
    ],
  });
}

export async function reversePaymentTx(tx: any, projectId: string, amountMinor: number, currency: string, reference: string, referenceType: string, instructionId?: string) {
  const affected = await (tx as any).$executeRaw`
    UPDATE "ProjectFunding"
    SET "confirmedPaymentMinor" = "confirmedPaymentMinor" - ${amountMinor},
        "updatedAt" = NOW()
    WHERE "projectId" = ${projectId}
      AND "confirmedPaymentMinor" >= ${amountMinor}
  `;
  if (Number(affected) === 0) {
    throw new ApiError(409, "INSUFFICIENT_PAYMENT", "insufficient confirmed payment to reverse");
  }

  await postJournal(tx, {
    projectId,
    reference,
    idempotencyKey: `reversal:${instructionId ?? reference}`,
    description: "Payment reversed",
    entries: [
      {
        accountCode: "PF-001",
        accountName: "Project Funding",
        accountType: "PROJECT_FUNDING",
        currency,
        direction: "DEBIT",
        amountMinor,
        type: "ADJUSTMENT",
        referenceType,
      },
      {
        accountCode: "PS-001",
        accountName: "Payment Settlement",
        accountType: "PAYMENT_SETTLEMENT",
        currency,
        direction: "CREDIT",
        amountMinor,
        type: "ADJUSTMENT",
        referenceType,
      },
    ],
  });
}

export async function releaseReservationTx(tx: any, projectId: string, amountMinor: number, currency: string, reference: string, referenceType: string, instructionId?: string) {
  const affected = await (tx as any).$executeRaw`
    UPDATE "ProjectFunding"
    SET "reservedMinor" = "reservedMinor" - ${amountMinor}, "updatedAt" = NOW()
    WHERE "projectId" = ${projectId}
      AND "reservedMinor" >= ${amountMinor}
  `;
  if (Number(affected) === 0) {
    throw new ApiError(409, "INSUFFICIENT_RESERVATION", "insufficient reserved funds to release");
  }
  const funding = await tx.projectFunding.findUnique({ where: { projectId } });
  const balance = funding!.confirmedDepositMinor - funding!.reservedMinor - funding!.confirmedPaymentMinor;
  await postJournal(tx, {
    projectId,
    reference,
    idempotencyKey: `release:${instructionId ?? reference}`,
    description: "Reservation released",
    entries: [
      {
        accountCode: "PF-001",
        accountName: "Project Funding",
        accountType: "PROJECT_FUNDING",
        currency,
        direction: "DEBIT",
        amountMinor,
        type: "RELEASE",
        referenceType,
      },
      {
        accountCode: "RF-001",
        accountName: "Reserved Funds",
        accountType: "RESERVED_FUNDS",
        currency,
        direction: "CREDIT",
        amountMinor,
        type: "RESERVE",
        referenceType,
      },
    ],
  });
}

export async function transitionPaymentInstruction(id: string, to: PaymentInstructionStatus, actorUserId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "PaymentInstruction" WHERE id = ${id} FOR UPDATE`;
    const instruction = await tx.paymentInstruction.findUnique({ where: { id } });
    if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
    // Resolve the instruction to its project and enforce caller is a project participant.
    await assertProjectPaymentActor(tx, instruction.projectId, actorUserId);
    if (to === "REVERSED") {
      const reversalExists = await tx.paymentReversal.findFirst({ where: { instructionId: id } });
      if (reversalExists || instruction.status === "REVERSED") {
        throw new ApiError(409, "PAYMENT_ALREADY_REVERSED", "payment reversal already applied");
      }
      const transaction = await tx.paymentTransaction.findUnique({ where: { instructionId: id } });
      if (!transaction || transaction.state !== "CONFIRMED") {
        throw new ApiError(409, "INVALID_PAYMENT_REVERSAL", "only a confirmed payment may be reversed");
      }
      const reversal = await tx.paymentReversal.create({
        data: {
          id: crypto.randomUUID(),
          instructionId: id,
          providerRef: transaction.bankReference ?? null,
          amountMinor: transaction.amountMinor,
          reason: "payment reversal",
          status: "POSTED",
        },
      });
      await tx.paymentTransaction.update({ where: { instructionId: id }, data: { state: "REVERSED" } });
      await tx.paymentInstruction.update({ where: { id }, data: { status: "REVERSED" } });
      await reversePaymentTx(tx, instruction.projectId, transaction.amountMinor, instruction.currency, reversal.providerRef ?? id, "PaymentTransaction", instruction.id);
      return { instruction: { ...instruction, status: "REVERSED" }, reversal };
    }
    assertValidTransition(instruction.status as PaymentInstructionStatus, to);
    return tx.paymentInstruction.update({ where: { id }, data: { status: to } });
  });
}

export async function confirmPaymentInstruction(id: string) {
  return prisma.$transaction(async (tx) => {
    const instruction = await tx.paymentInstruction.findUnique({ where: { id } });
    if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
    assertValidTransition(instruction.status as PaymentInstructionStatus, "PROVIDER_CONFIRMED");
    await tx.paymentInstruction.update({ where: { id }, data: { status: "PROVIDER_CONFIRMED" } });
    await tx.paymentAllocation.updateMany({ where: { instructionId: id, status: "RESERVED" }, data: { status: "CONFIRMED" } });
    return instruction;
  });
}

export async function releasePaymentReservation(id: string) {
  return prisma.$transaction(async (tx) => {
    const instruction = await tx.paymentInstruction.findUnique({ where: { id } });
    if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
    await tx.paymentAllocation.updateMany({ where: { instructionId: id, status: "RESERVED" }, data: { status: "RELEASED" } });
    return instruction;
  });
}

/**
 * Fetch a single payment instruction, enforcing that the caller is a participant
 * of the instruction's project. Returns 404 (not 403) for cross-project lookups
 * to avoid enumerating payments the caller cannot access.
 */
export async function getPaymentInstruction(instructionId: string, actorUserId: string) {
  const instruction = await prisma.paymentInstruction.findUnique({ where: { id: instructionId } });
  if (!instruction) throw new ApiError(404, "NOT_FOUND", "instruction not found");
  await assertProjectPaymentActor(prisma, instruction.projectId, actorUserId);
  return instruction;
}

/**
 * List payment instructions for a project, enforcing that the caller is a
 * participant of that project.
 */
export async function listPaymentsForProject(projectId: string, actorUserId: string) {
  await assertProjectPaymentActor(prisma, projectId, actorUserId);
  return prisma.paymentInstruction.findMany({ where: { projectId } });
}
