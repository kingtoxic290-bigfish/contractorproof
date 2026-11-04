import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";

export type EligibilityResult = {
  eligible: boolean;
  reasons: string[];
  netAmountMinor: number;
  availableBalance: number;
};

export async function checkPaymentEligibility(input: {
  projectId: string;
  milestoneId: string;
  contractorId: string;
  beneficiaryId: string;
  amountMinor: number;
  currency: string;
}, tx?: any): Promise<EligibilityResult> {
  const reasons: string[] = [];

  const db = tx ?? prisma;
  const [project, milestone, beneficiary, funding] = await Promise.all([
    db.project.findUnique({ where: { id: input.projectId } }),
    db.milestone.findUnique({ where: { id: input.milestoneId } }),
    db.contractorBeneficiary.findUnique({ where: { id: input.beneficiaryId } }),
    db.projectFunding.findUnique({ where: { projectId: input.projectId } }),
  ]);

  if (!project) throw new ApiError(404, "NOT_FOUND", "project not found");
  if (!milestone) throw new ApiError(404, "NOT_FOUND", "milestone not found");
  if (milestone.projectId !== input.projectId) {
    throw new ApiError(409, "MILESTONE_MISMATCH", "milestone does not belong to project");
  }

  // Project status
  if (project.lifecycleStatus !== "IN_PROGRESS" && project.lifecycleStatus !== "EXECUTION_COMPLETE") {
    reasons.push("project is not in an executable state");
  }

  // Milestone status + evidence
  if (milestone.status !== "VERIFIED") {
    reasons.push("milestone is not verified");
  }

  // Beneficiary verified + active
  if (!beneficiary) {
    reasons.push("beneficiary not registered");
  } else if (beneficiary.contractorId !== input.contractorId) {
    reasons.push("beneficiary does not belong to contractor");
  } else if (beneficiary.status !== "VERIFIED") {
    reasons.push("beneficiary is not verified and active");
  }

  // Milestone payment terms
  if (!milestone.approvedAmountMinor || !milestone.paymentCurrency) {
    reasons.push("milestone payment terms missing");
  } else if (milestone.paymentCurrency !== input.currency) {
    reasons.push("currency mismatch with milestone");
  }

  // Available confirmed balance
  const available = funding
    ? funding.confirmedDepositMinor - funding.reservedMinor - funding.confirmedPaymentMinor
    : 0;
  if (input.amountMinor > available) {
    reasons.push("insufficient confirmed funds");
  }

  // Dispute holds
  const activeHold = await db.disputeHold.findFirst({
    where: { projectId: input.projectId, active: true },
  });
  if (activeHold) {
    reasons.push("active dispute hold on project");
  }

  // Existing confirmed payments for this milestone
  const existingAllocations = await db.paymentAllocation.findMany({
    where: { milestoneId: input.milestoneId },
    include: { PaymentInstruction: true },
  });
  const confirmedTotal = existingAllocations.reduce(
    (sum: number, a: any) => (a.PaymentInstruction?.status === "PROVIDER_CONFIRMED" ? sum + a.amountMinor : sum),
    0,
  );
  if (milestone.approvedAmountMinor && confirmedTotal + input.amountMinor > milestone.approvedAmountMinor) {
    reasons.push("exceeds milestone approved amount");
  }

  const eligible = reasons.length === 0;

  let netAmountMinor = input.amountMinor;
  // Apply retention/advance recovery from agreement if present
  const agreement = await db.paymentAgreement.findUnique({ where: { projectId: input.projectId } });
  if (agreement && milestone.approvedAmountMinor) {
    const retentionDeduction = Math.round((milestone.approvedAmountMinor * agreement.retentionPercent) / 100);
    netAmountMinor = milestone.approvedAmountMinor - retentionDeduction - agreement.advancePaymentMinor;
    if (netAmountMinor < 0) netAmountMinor = 0;
  }

  return { eligible, reasons, netAmountMinor, availableBalance: available };
}
