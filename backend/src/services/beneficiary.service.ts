import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";

export type BeneficiaryStatus = "PENDING" | "VERIFIED" | "SUSPENDED" | "REJECTED";

export async function getBeneficiaryByContractor(contractorId: string) {
  return prisma.contractorBeneficiary.findUnique({ where: { contractorId } });
}

export async function createBeneficiary(input: {
  contractorId: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
}) {
  const existing = await prisma.contractorBeneficiary.findUnique({
    where: { contractorId: input.contractorId },
  });
  if (existing) {
    throw new ApiError(409, "BENEFICIARY_EXISTS", "beneficiary already registered for this contractor");
  }

  return prisma.$transaction(async (tx) => {
    const beneficiary = await tx.contractorBeneficiary.create({
      data: {
        contractorId: input.contractorId,
        bankName: input.bankName,
        accountNumber: input.accountNumber,
        accountHolder: input.accountHolder,
        status: "PENDING",
      },
    });
    await tx.auditLog.create({
      data: {
        userId: null,
        action: "BENEFICIARY_REGISTERED",
        entityType: "ContractorBeneficiary",
        entityId: beneficiary.id,
        metadata: { bankName: input.bankName, contractorId: input.contractorId },
      },
    });
    return beneficiary;
  });
}

export async function verifyBeneficiary(input: {
  beneficiaryId: string;
  status: BeneficiaryStatus;
  method: "MANUAL" | "BANK_API" | "DOCUMENT";
  verifiedById: string;
  reference?: string;
  notes?: string;
}) {
  const beneficiary = await prisma.contractorBeneficiary.findUnique({
    where: { id: input.beneficiaryId },
  });
  if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

  return prisma.$transaction(async (tx) => {
    const row = await tx.contractorBeneficiary.update({
      where: { id: input.beneficiaryId },
      data: {
        status: input.status,
        verificationMethod: input.method,
        verifiedAt: input.status === "VERIFIED" ? new Date() : null,
        verifiedById: input.status === "VERIFIED" ? input.verifiedById : null,
      },
    });
    await tx.beneficiaryVerification.create({
      data: {
        beneficiaryId: input.beneficiaryId,
        method: input.method,
        status: input.status,
        verifiedById: input.verifiedById,
        reference: input.reference ?? null,
        notes: input.notes ?? null,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: input.verifiedById ?? null,
        action: "BENEFICIARY_VERIFIED",
        entityType: "ContractorBeneficiary",
        entityId: input.beneficiaryId,
        metadata: { status: input.status, method: input.method },
      },
    });
    return row;
  });
}

export async function updateBeneficiaryAccount(input: {
  beneficiaryId: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  reason: string;
  changedById: string;
}) {
  const beneficiary = await prisma.contractorBeneficiary.findUnique({
    where: { id: input.beneficiaryId },
    include: { PaymentInstruction: { where: { status: { in: ["DRAFT", "APPROVED"] } } } },
  });
  if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

  // Changing the account invalidates any pending/approved instructions tied to it.
  const hasPending = beneficiary.PaymentInstruction.length > 0;

  return prisma.$transaction(async (tx) => {
    await tx.beneficiaryAccountChange.create({
      data: {
        beneficiaryId: input.beneficiaryId,
        bankName: beneficiary.bankName,
        accountNumber: beneficiary.accountNumber,
        accountHolder: beneficiary.accountHolder,
        reason: input.reason,
        changedById: input.changedById,
      },
    });
    const row = await tx.contractorBeneficiary.update({
      where: { id: input.beneficiaryId },
      data: {
        bankName: input.bankName,
        accountNumber: input.accountNumber,
        accountHolder: input.accountHolder,
        status: "PENDING",
        verificationMethod: null,
        verifiedAt: null,
        verifiedById: null,
      },
    });
    await tx.auditLog.create({
      data: {
        userId: input.changedById,
        action: "BENEFICIARY_ACCOUNT_CHANGED",
        entityType: "ContractorBeneficiary",
        entityId: input.beneficiaryId,
        metadata: { reason: input.reason, pendingInstructions: hasPending },
      },
    });
    return { row, pendingInstructions: hasPending };
  });
}

export async function setBeneficiarySuspended(beneficiaryId: string, suspended: boolean, actorId: string) {
  const beneficiary = await prisma.contractorBeneficiary.findUnique({
    where: { id: beneficiaryId },
  });
  if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

  const row = await prisma.contractorBeneficiary.update({
    where: { id: beneficiaryId },
    data: { status: suspended ? "SUSPENDED" : "PENDING" },
  });
  await prisma.auditLog.create({
    data: {
      userId: actorId,
      action: suspended ? "BENEFICIARY_SUSPENDED" : "BENEFICIARY_REACTIVATED",
      entityType: "ContractorBeneficiary",
      entityId: beneficiaryId,
    },
  });
  return row;
}
