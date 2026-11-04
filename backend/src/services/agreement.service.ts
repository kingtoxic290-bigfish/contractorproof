import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";

export async function createAgreement(input: {
  projectId: string;
  contractValueMinor: number;
  currency: string;
  retentionPercent?: number;
  advancePaymentMinor?: number;
  clientApprovalAuthority?: string;
  disputeRules?: string;
  cancellationRules?: string;
  content: string;
  createdById: string;
}) {
  const project = await prisma.project.findUnique({ where: { id: input.projectId } });
  if (!project) throw new ApiError(404, "NOT_FOUND", "project not found");

  const existing = await prisma.paymentAgreement.findUnique({ where: { projectId: input.projectId } });
  if (existing) throw new ApiError(409, "AGREEMENT_EXISTS", "payment agreement already exists for this project");

  return prisma.$transaction(async (tx) => {
    const agreement = await tx.paymentAgreement.create({
      data: {
        projectId: input.projectId,
        contractValueMinor: input.contractValueMinor,
        currency: input.currency,
        retentionPercent: input.retentionPercent ?? 0,
        advancePaymentMinor: input.advancePaymentMinor ?? 0,
        clientApprovalAuthority: input.clientApprovalAuthority ?? null,
        disputeRules: input.disputeRules ?? null,
        cancellationRules: input.cancellationRules ?? null,
        version: 1,
        isActive: true,
      },
    });
    const contentHash = Buffer.from(input.content).toString("hex");
    await tx.paymentAgreementVersion.create({
      data: {
        agreementId: agreement.id,
        versionNumber: 1,
        content: input.content,
        contentHash,
        createdById: input.createdById,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: input.createdById,
        action: "PAYMENT_AGREEMENT_CREATED",
        entityType: "PaymentAgreement",
        entityId: agreement.id,
        metadata: { version: 1, contractValueMinor: input.contractValueMinor },
      },
    });
    return { agreement, versionNumber: 1 };
  });
}

export async function getAgreement(projectId: string) {
  return prisma.paymentAgreement.findUnique({
    where: { projectId },
    include: { PaymentAgreementVersion: { orderBy: { versionNumber: "desc" } } },
  });
}

export async function newAgreementVersion(input: {
  projectId: string;
  contractValueMinor: number;
  currency: string;
  retentionPercent?: number;
  advancePaymentMinor?: number;
  clientApprovalAuthority?: string;
  disputeRules?: string;
  cancellationRules?: string;
  content: string;
  createdById: string;
}) {
  const agreement = await prisma.paymentAgreement.findUnique({ where: { projectId: input.projectId } });
  if (!agreement) throw new ApiError(404, "NOT_FOUND", "payment agreement not found");
  const nextVersion = agreement.version + 1;

  return prisma.$transaction(async (tx) => {
    const contentHash = Buffer.from(input.content).toString("hex");
    const version = await tx.paymentAgreementVersion.create({
      data: {
        agreementId: agreement.id,
        versionNumber: nextVersion,
        content: input.content,
        contentHash,
        createdById: input.createdById,
      },
    });
    const updated = await tx.paymentAgreement.update({
      where: { id: agreement.id },
      data: {
        contractValueMinor: input.contractValueMinor,
        currency: input.currency,
        retentionPercent: input.retentionPercent ?? agreement.retentionPercent,
        advancePaymentMinor: input.advancePaymentMinor ?? agreement.advancePaymentMinor,
        clientApprovalAuthority: input.clientApprovalAuthority ?? agreement.clientApprovalAuthority,
        disputeRules: input.disputeRules ?? agreement.disputeRules,
        cancellationRules: input.cancellationRules ?? agreement.cancellationRules,
        version: nextVersion,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: input.createdById,
        action: "PAYMENT_AGREEMENT_VERSIONED",
        entityType: "PaymentAgreement",
        entityId: agreement.id,
        metadata: { version: nextVersion },
      },
    });
    return { agreement: updated, version };
  });
}

export async function calculateNetAmount(input: {
  projectId: string;
  milestoneApprovedAmountMinor: number;
  currency: string;
}) {
  const agreement = await prisma.paymentAgreement.findUnique({ where: { projectId: input.projectId } });
  if (!agreement) throw new ApiError(404, "NOT_FOUND", "payment agreement not found");
  if (agreement.currency !== input.currency) {
    throw new ApiError(409, "CURRENCY_MISMATCH", "currency mismatch with agreement");
  }

  const retentionDeduction = Math.round(
    (input.milestoneApprovedAmountMinor * agreement.retentionPercent) / 100,
  );
  const advanceRecovery = agreement.advancePaymentMinor;

  const netAmount = input.milestoneApprovedAmountMinor - retentionDeduction - advanceRecovery;

  return {
    agreementVersion: agreement.version,
    contractValueMinor: agreement.contractValueMinor,
    approvedAmountMinor: input.milestoneApprovedAmountMinor,
    retentionPercent: agreement.retentionPercent,
    retentionDeductionMinor: retentionDeduction,
    advanceRecoveryMinor: advanceRecovery,
    netAmountMinor: netAmount > 0 ? netAmount : 0,
    currency: agreement.currency,
  };
}
