import { prisma } from "../../repositories/prisma";
import { assertProjectRead } from "./access";
import type { PublicUser } from "../../types";

function sum(nums: Array<number | null | undefined>) {
  let t = 0;
  for (const n of nums) if (Number.isInteger(n)) t += n as number;
  return t;
}

export const finalAccountReconciliationService = {
  /**
   * Authoritative, read-only reconciliation. Never reads contractor-private ProjectExpense data.
   * Money is integer minor units. Escrow-held/reserved/instructed amounts are not described as paid.
   */
  async compute(actor: PublicUser, projectId: string) {
    const project = await assertProjectRead(actor, projectId);

    const [agreement, milestones, instructions, funding, variations, amendments, completionApps, handoverItems, defects, eots] = await Promise.all([
      prisma.paymentAgreement.findUnique({ where: { projectId }, include: { PaymentAgreementVersion: { orderBy: { versionNumber: "asc" }, select: { id:true, versionNumber:true, contentHash:true, createdAt:true } } } } as any).catch(()=>null),
      prisma.milestone.findMany({ where: { projectId }, select: { id:true,name:true,status:true,approvedAmountMinor:true,paymentCurrency:true } as any, orderBy: { createdAt: "asc" } }).catch(()=>[]),
      prisma.paymentInstruction.findMany({
        where: { projectId },
        select: { id:true,milestoneId:true,amountMinor:true,currency:true,status:true,agreementVersionId:true,createdAt:true,updatedAt:true,
          PaymentApproval:{ select:{ id:true,amountMinor:true,currency:true,approvedAt:true } } as any,
          PaymentTransaction:{ select:{ id:true,state:true,amountMinor:true,currency:true,bankReference:true,updatedAt:true } } as any,
          PaymentAllocation:{ select:{ id:true,amountMinor:true,status:true,milestoneId:true } } as any,
        } as any,
        orderBy: { createdAt: "asc" },
      }).catch(()=>[]),
      prisma.projectFunding.findUnique({ where: { projectId }, include: { ProjectDeposit: { orderBy: { createdAt: "asc" } } } as any }).catch(()=>null),
      (prisma as any).contractAdminVariation.findMany({ where: { projectId }, select: { id:true,reference:true,status:true,title:true,claimedCostMinor:true,assessedCostMinor:true,approvedCostMinor:true,currency:true,decidedAt:true } }).catch(()=>[]),
      (prisma as any).contractualAmendment.findMany({ where: { projectId }, select: { id:true,impactType:true,status:true,variationId:true,eotId:true,beforeContractValueMinor:true,afterContractValueMinor:true,approvedCostDeltaMinor:true,paymentAgreementVersionBefore:true,paymentAgreementVersionAfter:true,approvedAt:true,reason:true } }).catch(()=>[]),
      (prisma as any).completionApplication.findMany({ where: { projectId }, select: { id:true,reference:true,type:true,status:true,proposedCompletionDate:true,decidedAt:true } }).catch(()=>[]),
      (prisma as any).handoverItem.findMany({ where: { projectId }, select: { id:true,category:true,title:true,status:true,required:true } }).catch(()=>[]),
      (prisma as any).projectDefect.findMany({ where: { projectId }, select: { id:true,reference:true,status:true,severity:true } }).catch(()=>[]),
      (prisma as any).extensionOfTimeApplication.findMany({ where: { projectId }, select: { id:true,reference:true,status:true,approvedDays:true,decidedAt:true } }).catch(()=>[]),
    ]);

    const currency = (agreement as any)?.currency || (instructions[0] as any)?.currency || "TZS";
    const originalContractValueMinor = Number.isInteger((agreement as any)?.contractValueMinor) ? null : null; // cannot reliably infer original from current mutable agreement without initial version content parsing
    const currentAgreementValueMinor = Number.isInteger((agreement as any)?.contractValueMinor) ? (agreement as any).contractValueMinor as number : null;
    const agreementVersion = Number.isInteger((agreement as any)?.version) ? (agreement as any).version as number : null;

    // Approved variation impact from authoritative ContractualAmendment records (applied). Avoid double counting: use amendments, not raw variation sums unless shown separately.
    const appliedVariationAmendments = (amendments as any[]).filter(a => a.impactType === "VARIATION" && a.status === "APPLIED");
    const approvedVariationIncreaseOmissionMinor = sum(appliedVariationAmendments.map(a => a.approvedCostDeltaMinor));
    const hasAppliedVariationAmendments = appliedVariationAmendments.length > 0;
    const approvedVariationFallbackMinor = hasAppliedVariationAmendments ? null : sum((variations as any[]).filter(v => v.status === "APPROVED").map(v => v.approvedCostMinor));

    // Revised contract value: prefer current payment-agreement value (authoritative when maintained) else unavailable.
    const revisedContractValueMinor = currentAgreementValueMinor;
    const revisedContractValueSource = currentAgreementValueMinor != null ? "PAYMENT_AGREEMENT_CURRENT" : "UNAVAILABLE";

    // Payment instruction/transaction states (authoritative). Distinguish requested/approved/instructed/held/actually paid.
    const actuallyPaidStatuses = new Set(["PROVIDER_CONFIRMED"]);
    const paidTxStates = new Set(["CONFIRMED"]);
    const awaitingExistingActionStatuses = new Set(["DRAFT","APPROVED","SUBMITTED","PROVIDER_PENDING","CANCELLATION_PENDING"]);
    const rejectedOrFailedStatuses = new Set(["FAILED","CANCELLED","REVERSED","REJECTED"]);
    let requestedMinor = 0, approvedMinor = 0, instructedOrPendingMinor = 0, heldAwaitingActionMinor = 0, actuallyPaidMinor = 0, failedOrRejectedMinor = 0;
    const instructionRows = (instructions as any[]).map((i) => {
      const amt = Number(i.amountMinor || 0);
      requestedMinor += amt;
      const approvalAmt = Number(i.PaymentApproval?.amountMinor);
      if (i.PaymentApproval) approvedMinor += Number.isInteger(approvalAmt) ? approvalAmt : amt;
      const tx = i.PaymentTransaction;
      const isPaid = actuallyPaidStatuses.has(String(i.status)) || (tx && paidTxStates.has(String(tx.state)));
      if (isPaid) actuallyPaidMinor += Number(tx?.amountMinor ?? amt);
      else if (awaitingExistingActionStatuses.has(String(i.status))) {
        instructedOrPendingMinor += amt;
        heldAwaitingActionMinor += amt;
      } else if (rejectedOrFailedStatuses.has(String(i.status))) failedOrRejectedMinor += amt;
      return {
        id: i.id, milestoneId: i.milestoneId, amountMinor: amt, currency: i.currency || currency, status: i.status,
        requestedAmountMinor: amt,
        approvedAmountMinor: i.PaymentApproval ? (Number.isInteger(approvalAmt) ? approvalAmt : amt) : null,
        instructedOrHeldAmountMinor: !isPaid && awaitingExistingActionStatuses.has(String(i.status)) ? amt : null,
        actuallyPaidAmountMinor: isPaid ? Number(tx?.amountMinor ?? amt) : null,
        transactionState: tx?.state || null, bankReference: tx?.bankReference || null, agreementVersionId: i.agreementVersionId || null,
      };
    });

    // Escrow/funding context (authoritative ProjectFunding/ProjectDeposit). This is held/available context, never "paid".
    const escrow = funding ? {
      source: "PROJECT_FUNDING",
      confirmedDepositMinor: (funding as any).confirmedDepositMinor,
      reservedMinor: (funding as any).reservedMinor,
      confirmedPaymentMinor: (funding as any).confirmedPaymentMinor,
      availableMinor: (funding as any).confirmedDepositMinor - (funding as any).reservedMinor - (funding as any).confirmedPaymentMinor,
      deposits: ((funding as any).ProjectDeposit || []).map((d:any)=>({ id:d.id, amountMinor:d.amountMinor, currency:d.currency, status:d.status, confirmedAt:d.confirmedAt, reference:d.reference })),
      note: "Escrow/funding balances are source records of held/available funds. They are not treated as paid to the contractor unless a payment instruction is actually confirmed/disbursed.",
    } : { source: "UNAVAILABLE", note: "No project funding/escrow record found; escrow-held amounts unavailable." };

    const milestoneRows = (milestones as any[]).map(m => ({
      id: m.id, name: m.name, status: m.status, approvedAmountMinor: m.approvedAmountMinor ?? null, paymentCurrency: m.paymentCurrency || currency,
    }));

    const remainingContractualBalanceMinor = revisedContractValueMinor != null ? (revisedContractValueMinor - actuallyPaidMinor) : null;

    const openDefects = (defects as any[]).filter(d => ["OPEN","RECTIFIED","REOPENED"].includes(d.status));
    const unresolvedHandover = (handoverItems as any[]).filter(h => h.required && !["ACCEPTED","NOT_APPLICABLE"].includes(h.status));
    const pendingVariations = (variations as any[]).filter(v => ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(v.status));
    const pendingEots = (eots as any[]).filter(e => ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(e.status));
    const practicalAccepted = (completionApps as any[]).some(a => a.type === "PRACTICAL_COMPLETION" && a.status === "ACCEPTED");
    const finalAccepted = (completionApps as any[]).some(a => a.type === "FINAL_COMPLETION" && a.status === "ACCEPTED");

    const computation = {
      computedAt: new Date().toISOString(),
      projectId,
      currency,
      authoritativeSources: {
        paymentAgreement: !!agreement,
        paymentAgreementVersions: (agreement as any)?.PaymentAgreementVersion?.length || 0,
        contractualAmendments: (amendments as any[]).length,
        approvedContractAdminVariations: (variations as any[]).filter(v=>v.status==="APPROVED").length,
        paymentInstructions: (instructions as any[]).length,
        milestones: (milestones as any[]).length,
        projectFunding: !!funding,
        completionApplications: (completionApps as any[]).length,
        handoverItems: (handoverItems as any[]).length,
        defects: (defects as any[]).length,
      },
      figures: {
        originalContractValueMinor: { value: originalContractValueMinor, status: originalContractValueMinor == null ? "UNAVAILABLE_REQUIRES_RECONCILIATION" : "AVAILABLE", note: originalContractValueMinor == null ? "Original contract value not reliably derivable from current authoritative records without explicit contract baseline field/version parse; do not infer." : null },
        approvedVariationIncreasesOmissionsMinor: { value: hasAppliedVariationAmendments ? approvedVariationIncreaseOmissionMinor : approvedVariationFallbackMinor, status: "AVAILABLE", source: hasAppliedVariationAmendments ? "APPLIED_CONTRACTUAL_AMENDMENTS" : "APPROVED_VARIATIONS_FALLBACK", note: hasAppliedVariationAmendments ? "Summed from applied variation contractual amendments to avoid direct untracked mutation." : "No applied contractual amendments found; using approved contract-admin variation amounts as fallback reference." },
        revisedContractValueMinor: { value: revisedContractValueMinor, status: revisedContractValueSource, note: revisedContractValueMinor == null ? "Revised contract value unavailable from authoritative payment agreement records." : "Current payment agreement contract value (authoritative when maintained by approved workflows)." },
        approvedPaymentAgreementValueMinor: { value: currentAgreementValueMinor, status: currentAgreementValueMinor == null ? "UNAVAILABLE" : "AVAILABLE", version: agreementVersion },
        paymentRequests: { requestedMinor, approvedMinor, instructedOrPendingMinor, heldAwaitingExistingActionMinor: heldAwaitingActionMinor, actuallyPaidMinor, failedOrRejectedMinor, note: "Requested/approved/instructed-held/actually-paid are distinct. Escrow-held or pending-provider amounts are not counted as paid." },
        amountsActuallyPaidOrDisbursedMinor: { value: actuallyPaidMinor, status: "AVAILABLE" },
        amountsHeldInEscrowOrAwaitingExistingPaymentActionMinor: { value: heldAwaitingActionMinor, status: "AVAILABLE", escrowContext: escrow },
        remainingContractualBalanceMinor: { value: remainingContractualBalanceMinor, status: remainingContractualBalanceMinor == null ? "UNAVAILABLE_REQUIRES_RECONCILIATION" : "AVAILABLE", note: "Revised contract value minus amounts actually paid/disbursed. Does not execute or imply payment release." },
        retentionDeductionsAdjustmentsMinor: { value: null, status: "REQUIRES_EXPLICIT_DOCUMENTATION", note: "Retention/deductions/penalties/defect costs are not auto-deducted. Add documented contractual adjustment items where supported." },
      },
      breakdowns: {
        paymentAgreement: agreement ? { id: (agreement as any).id, version: agreementVersion, contractValueMinor: currentAgreementValueMinor, currency, retentionPercent: (agreement as any).retentionPercent, advancePaymentMinor: (agreement as any).advancePaymentMinor, versions: (agreement as any).PaymentAgreementVersion || [] } : null,
        appliedVariationAmendments: appliedVariationAmendments.map(a=>({ id:a.id, variationId:a.variationId, approvedCostDeltaMinor:a.approvedCostDeltaMinor, beforeContractValueMinor:a.beforeContractValueMinor, afterContractValueMinor:a.afterContractValueMinor, paymentAgreementVersionBefore:a.paymentAgreementVersionBefore, paymentAgreementVersionAfter:a.paymentAgreementVersionAfter, approvedAt:a.approvedAt, reason:a.reason })),
        variations: (variations as any[]).map(v=>({ id:v.id, reference:v.reference, status:v.status, title:v.title, claimedCostMinor:v.claimedCostMinor, assessedCostMinor:v.assessedCostMinor, approvedCostMinor:v.approvedCostMinor })),
        milestones: milestoneRows,
        paymentInstructions: instructionRows,
        escrowFunding: escrow,
        completionHandover: {
          practicalCompletionAccepted: practicalAccepted, finalCompletionAccepted: finalAccepted,
          outstandingHandoverRequired: unresolvedHandover.length, openOrRectifiedDefects: openDefects.length,
          applications: completionApps, unresolvedHandover, openDefects,
        },
        pendingContractual: { pendingVariations, pendingEots },
      },
      unresolvedMatters: [
        ...pendingVariations.map(v=>({ type:"PENDING_VARIATION", ref:v.reference, id:v.id, status:v.status })),
        ...pendingEots.map(e=>({ type:"PENDING_EOT", ref:e.reference, id:e.id, status:e.status })),
        ...openDefects.map(d=>({ type:"OPEN_DEFECT", ref:d.reference, id:d.id, status:d.status, severity:d.severity })),
        ...unresolvedHandover.map(h=>({ type:"OUTSTANDING_HANDOVER", ref:h.title, id:h.id, status:h.status })),
      ],
      safeguards: {
        contractorPrivateFinanceExcluded: true,
        noEscrowRelease: true,
        noPaymentApproval: true,
        noPaymentExecution: true,
        noMilestoneMutation: true,
        noContractValueMutation: true,
        note: "Final account reconciliation is recordkeeping only. Actual payments/deductions/releases/amendments require their existing authorized workflows.",
      },
    };
    return computation;
  },
};
