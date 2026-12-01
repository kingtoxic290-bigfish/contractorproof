import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import type { PublicUser } from "../types";

/**
 * Procurement lifecycle evidence (verified in codebase, branch main@383e7ca):
 * - Schema enum `ProcurementRequestStatus`: DRAFT, QUOTED, ORDERED, DELIVERED, CANCELLED.
 * - `ProcurementRequest` is created as DRAFT (`procurement-request.service.create`).
 * - Selecting a quotation sets request status to QUOTED (`procurement-request.repository.selectQuotation`).
 * - Recording a purchase (`procurement-request.service.createPurchase`) creates a `ProcurementPurchase` (no independent status field) and sets request status to ORDERED — this is the first workflow step that records a genuine purchase/order commitment.
 * - Recording a delivery (`createDelivery`) sets request status to DELIVERED; the purchase commitment remains financially relevant.
 * - `ProcurementPurchase` has no independent status/cancel field; ineligible/cancelled treatment is derived from parent request status (CANCELLED excluded).
 *
 * Financial mapping (genuine commitments only):
 * - Committed/reserved: purchases whose parent ProcurementRequest.status is ORDERED or DELIVERED.
 * - Proposed/quoted (not reserved commitments): DRAFT and QUOTED requests; their quotations remain separately identifiable.
 * - Excluded: CANCELLED requests and any unknown status treated as not committed.
 *
 * Overlap (per eligible purchase): represented = min(sum(ACTIVE expenses linked to purchase), purchase.amountMinor);
 * outstanding = max(0, purchase.amountMinor - represented). Excess linked expenses remain actual expenses.
 * CORRECTED and VOID expenses are excluded from ACTIVE actual totals.
 */
const COMMITTED_REQUEST_STATUSES = new Set(["ORDERED", "DELIVERED"]);
const PROPOSED_OR_QUOTED_REQUEST_STATUSES = new Set(["DRAFT", "QUOTED"]);
const EXCLUDED_REQUEST_STATUSES = new Set(["CANCELLED"]);

function asPositiveIntMoney(v: any, field = "amountMinor"): number {
  const n = Number(v);
  if (!Number.isInteger(n)) throw new ApiError(400, "INVALID_AMOUNT", `${field} must be an integer (minor units)`);
  if (n <= 0) throw new ApiError(400, "INVALID_AMOUNT", `${field} must be > 0`);
  return n;
}

async function ensureContractorManagesProject(actor: PublicUser, projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  if (actor.role !== "CONTRACTOR") throw new ApiError(403, "FORBIDDEN", "insufficient permission");
  const contractor = await prisma.contractor.findUnique({ where: { id: (project as any).contractorId } });
  if (!contractor || (contractor as any).userId !== actor.id) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
  return project;
}

export const financeService = {
  async listExpenses(actor: PublicUser, projectId: string, q: any = {}) {
    await ensureContractorManagesProject(actor, projectId);
    const where: any = { projectId };
    if (q.category) where.category = String(q.category);
    if (q.from || q.to) {
      where.expenseDate = {};
      if (q.from) where.expenseDate.gte = new Date(String(q.from));
      if (q.to) where.expenseDate.lte = new Date(String(q.to));
    }
    return prisma.projectExpense.findMany({
      where,
      orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
      include: { boqItem: { select: { id: true, description: true, sectionId: true } }, boqSection: { select: { id: true, title: true } } },
    } as any);
  },

  async createExpense(actor: PublicUser, projectId: string, input: any) {
    await ensureContractorManagesProject(actor, projectId);
    const amountMinor = asPositiveIntMoney(input.amountMinor);
    const expenseDate = input.expenseDate ? new Date(input.expenseDate) : null;
    if (!expenseDate || isNaN(expenseDate.getTime())) throw new ApiError(400, "INVALID_DATE", "expenseDate required");
    if (!String(input.description || "").trim()) throw new ApiError(400, "VALIDATION_ERROR", "description required");
    if (!String(input.category || "").trim()) throw new ApiError(400, "VALIDATION_ERROR", "category required");
    if (input.boqItemId) {
      const it = await (prisma as any).boqItem.findUnique({ where: { id: String(input.boqItemId) }, include: { Boq: true } });
      if (!it || (it as any).Boq?.projectId !== projectId) throw new ApiError(400, "INVALID_BOQ_LINK", "boqItem not in project");
    }
    if (input.boqSectionId) {
      const sec = await (prisma as any).boqSection.findUnique({ where: { id: String(input.boqSectionId) }, include: { Boq: true } });
      if (!sec || (sec as any).Boq?.projectId !== projectId) throw new ApiError(400, "INVALID_BOQ_LINK", "boqSection not in project");
    }
    if (input.procurementPurchaseId) {
      const purchase = await (prisma as any).procurementPurchase.findUnique({ where: { id: String(input.procurementPurchaseId) }, include: { ProcurementRequest: true } });
      if (!purchase || (purchase as any).ProcurementRequest?.projectId !== projectId) throw new ApiError(400, "INVALID_PROCUREMENT_LINK", "procurementPurchase not in project");
    }
    return (prisma as any).projectExpense.create({
      data: {
        projectId,
        createdById: actor.id,
        boqId: input.boqId || null,
        boqItemId: input.boqItemId || null,
        boqSectionId: input.boqSectionId || null,
        procurementRequestId: input.procurementRequestId || null,
        procurementPurchaseId: input.procurementPurchaseId || null,
        expenseDate,
        description: String(input.description).trim(),
        amountMinor,
        currency: String(input.currency || "TZS"),
        category: String(input.category).trim(),
        supplierPayee: input.supplierPayee ? String(input.supplierPayee) : null,
        reference: input.reference ? String(input.reference) : null,
        evidenceId: input.evidenceId || null,
        projectDocumentId: input.projectDocumentId || null,
        status: "ACTIVE",
      },
    });
  },

  async correctExpense(actor: PublicUser, projectId: string, expenseId: string, input: any) {
    await ensureContractorManagesProject(actor, projectId);
    const orig = await (prisma as any).projectExpense.findUnique({ where: { id: expenseId } });
    if (!orig || orig.projectId !== projectId) throw new ApiError(404, "NOT_FOUND", "expense not found");
    if (orig.status !== "ACTIVE") throw new ApiError(400, "EXPENSE_NOT_CORRECTABLE", "only ACTIVE expenses in this project can be corrected");
    const reason = String(input.correctionReason || "").trim();
    if (!reason) throw new ApiError(400, "CORRECTION_REASON_REQUIRED", "correctionReason required");
    return prisma.$transaction(async (tx) => {
      const current = await (tx as any).projectExpense.findUnique({ where: { id: expenseId } });
      if (!current || current.projectId !== projectId || current.status !== "ACTIVE") {
        throw new ApiError(400, "EXPENSE_NOT_CORRECTABLE", "expense not eligible for correction");
      }
      await (tx as any).projectExpense.update({ where: { id: expenseId }, data: { status: "CORRECTED" } });
      const amountMinor = input.amountMinor != null ? asPositiveIntMoney(input.amountMinor) : Number(current.amountMinor);
      const expenseDate = input.expenseDate ? new Date(input.expenseDate) : current.expenseDate;
      return (tx as any).projectExpense.create({
        data: {
          projectId,
          createdById: actor.id,
          boqId: input.boqId ?? current.boqId,
          boqItemId: input.boqItemId ?? current.boqItemId,
          boqSectionId: input.boqSectionId ?? current.boqSectionId,
          procurementRequestId: input.procurementRequestId ?? current.procurementRequestId,
          procurementPurchaseId: input.procurementPurchaseId ?? current.procurementPurchaseId,
          expenseDate,
          description: input.description != null ? String(input.description).trim() : current.description,
          amountMinor,
          currency: input.currency ?? current.currency,
          category: input.category != null ? String(input.category).trim() : current.category,
          supplierPayee: input.supplierPayee !== undefined ? (input.supplierPayee ? String(input.supplierPayee) : null) : current.supplierPayee,
          reference: input.reference !== undefined ? (input.reference ? String(input.reference) : null) : current.reference,
          evidenceId: input.evidenceId !== undefined ? (input.evidenceId || null) : current.evidenceId,
          projectDocumentId: input.projectDocumentId !== undefined ? (input.projectDocumentId || null) : current.projectDocumentId,
          status: "ACTIVE",
          correctionOfId: current.id,
          correctionReason: reason,
        },
      });
    });
  },

  async getProjectFinanceOverview(actor: PublicUser, projectId: string) {
    await ensureContractorManagesProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");

    const boqs = await (prisma as any).boq.findMany({ where: { projectId }, orderBy: [{ isOfficial: "desc" }, { updatedAt: "desc" }], include: { BoqItem: true, BoqSection: true } });
    const approvedBoq = boqs.find((b: any) => b.isOfficial || b.status === "APPROVED" || b.status === "LOCKED") || boqs[0] || null;
    const approvedBudgetMinor = approvedBoq ? Number((approvedBoq as any).totalMinor ?? 0) : null;
    const currency = (approvedBoq as any)?.currency || "TZS";

    // ACTIVE expenses only
    const expenses = await (prisma as any).projectExpense.findMany({
      where: { projectId, status: "ACTIVE" },
      include: { boqItem: { select: { id: true, description: true, sectionId: true } }, boqSection: { select: { id: true, title: true } } },
      orderBy: { expenseDate: "desc" },
    });
    let actualExpensesMinor = 0;
    const byCategory: Record<string, number> = {};
    const activeExpensesByPurchase = new Map<string, number>();
    for (const e of expenses as any[]) {
      const amt = Number(e.amountMinor || 0);
      actualExpensesMinor += amt;
      byCategory[e.category] = (byCategory[e.category] || 0) + amt;
      if (e.procurementPurchaseId) {
        activeExpensesByPurchase.set(e.procurementPurchaseId, (activeExpensesByPurchase.get(e.procurementPurchaseId) || 0) + amt);
      }
    }

    const requests = await (prisma as any).procurementRequest.findMany({
      where: { projectId },
      include: { ProcurementQuotation: true, ProcurementPurchase: true, ProcurementDelivery: true, ProcurementRequestItem: true },
    });
    let quotedMinor = 0; // quotations/proposed pricing (not reserved commitments)
    let proposedOrQuotedRequestCount = 0;
    let eligibleProcurementCommitmentsMinor = 0; // genuine committed purchase amounts (ORDERED/DELIVERED)
    let commitmentAmountAlreadyRepresentedByExpensesMinor = 0;
    let outstandingProcurementCommitmentsMinor = 0;
    let deliveredRequestCount = 0;
    let committedPurchaseCount = 0;
    let excludedRequestCount = 0;
    for (const r of requests as any[]) {
      for (const q of r.ProcurementQuotation || []) quotedMinor += Number(q.quotedAmountMinor || 0);
      const reqStatus = String(r.status || "");
      if (reqStatus === "DELIVERED" || (r.ProcurementDelivery || []).length > 0) deliveredRequestCount++;
      if (PROPOSED_OR_QUOTED_REQUEST_STATUSES.has(reqStatus)) proposedOrQuotedRequestCount++;
      if (EXCLUDED_REQUEST_STATUSES.has(reqStatus)) excludedRequestCount++;
      const requestCommitted = COMMITTED_REQUEST_STATUSES.has(reqStatus);
      for (const p of r.ProcurementPurchase || []) {
        if (!requestCommitted) continue; // DRAFT/QUOTED/CANCELLED/unknown are not genuine commitments
        committedPurchaseCount++;
        const purchaseAmt = Number(p.amountMinor || 0);
        const linkedActive = activeExpensesByPurchase.get(p.id) || 0;
        const represented = Math.min(linkedActive, purchaseAmt);
        const outstanding = Math.max(0, purchaseAmt - represented);
        eligibleProcurementCommitmentsMinor += purchaseAmt;
        commitmentAmountAlreadyRepresentedByExpensesMinor += represented;
        outstandingProcurementCommitmentsMinor += outstanding;
      }
    }

    // Total consumed/reserved = actual expenses + outstanding genuine commitments only (represented portion not double-counted)
    const totalConsumedOrReservedMinor = actualExpensesMinor + outstandingProcurementCommitmentsMinor;
    const remainingAvailableBudgetMinor = approvedBudgetMinor != null ? (approvedBudgetMinor - actualExpensesMinor - outstandingProcurementCommitmentsMinor) : null;
    const budgetVsActualVarianceMinor = approvedBudgetMinor != null ? (actualExpensesMinor - approvedBudgetMinor) : null; // legacy/actual-only variance
    const overBudgetAmountMinor = approvedBudgetMinor != null ? Math.max(0, totalConsumedOrReservedMinor - approvedBudgetMinor) : null;

    const boqBreakdown = (approvedBoq as any)?.BoqItem ? (approvedBoq as any).BoqItem.map((it: any) => ({
      boqItemId: it.id,
      sectionId: it.sectionId,
      description: it.description,
      boqAmountMinor: Number(it.amountMinor || 0),
      actualMinor: (expenses as any[]).filter(e => e.boqItemId === it.id).reduce((s,e)=>s+Number(e.amountMinor||0),0),
    })).map((r: any) => ({ ...r, remainingMinor: r.boqAmountMinor - r.actualMinor, overBudget: r.actualMinor > r.boqAmountMinor })) : [];

    return {
      projectId,
      currency,
      // required explicit figures
      approvedBoqBudgetMinor: approvedBudgetMinor,
      approvedBudgetMinor: approvedBudgetMinor, // compatibility
      actualExpensesMinor,
      procurementCommitmentsMinor: eligibleProcurementCommitmentsMinor,
      commitmentAmountAlreadyRepresentedByExpensesMinor,
      outstandingProcurementCommitmentsMinor,
      totalConsumedOrReservedMinor,
      remainingAvailableBudgetMinor,
      overBudgetAmountMinor,
      overBudget: overBudgetAmountMinor != null ? overBudgetAmountMinor > 0 : null,
      // compatibility / context
      revisedApprovedBudgetMinor: approvedBudgetMinor,
      committedProcurementMinor: eligibleProcurementCommitmentsMinor,
      quotedProcurementMinor: quotedMinor,
      overlapCommittedRecordedMinor: commitmentAmountAlreadyRepresentedByExpensesMinor,
      remainingBudgetMinor: remainingAvailableBudgetMinor,
      budgetVsActualVarianceMinor,
      procurement: {
        requested: requests.length,
        proposedOrQuotedRequests: proposedOrQuotedRequestCount,
        quotedTotalMinor: quotedMinor, // proposed/quoted pricing; NOT reserved commitments
        committedTotalMinor: eligibleProcurementCommitmentsMinor, // genuine purchase commitments only
        eligiblePurchaseCount: committedPurchaseCount,
        committedPurchaseCount,
        deliveredRequests: deliveredRequestCount,
        excludedRequests: excludedRequestCount,
        committedRequestStatuses: Array.from(COMMITTED_REQUEST_STATUSES),
        proposedOrQuotedRequestStatuses: Array.from(PROPOSED_OR_QUOTED_REQUEST_STATUSES),
        excludedRequestStatuses: Array.from(EXCLUDED_REQUEST_STATUSES),
        ineligibleRequestStatusesExcluded: Array.from(EXCLUDED_REQUEST_STATUSES),
      },
      statusMapping: {
        countedAsCommitment: "ProcurementPurchase records whose parent ProcurementRequest.status is ORDERED or DELIVERED (genuine recorded purchase/order commitment). Purchase has no separate status field.",
        proposedOrQuotedNotCommitted: "ProcurementRequest.status DRAFT or QUOTED: quotations/proposals remain visible separately but are not reserved commitments.",
        excluded: "ProcurementRequest.status CANCELLED (and unknown statuses are not counted as commitments).",
      },
      formulas: {
        outstandingProcurementCommitments: "sum(max(0, purchase.amountMinor - min(sum(ACTIVE expenses linked to purchase), purchase.amountMinor))) over committed purchases (ORDERED/DELIVERED requests only)",
        totalConsumedOrReserved: "actualExpensesMinor + outstandingProcurementCommitmentsMinor",
        remainingAvailableBudget: "approvedBudgetMinor - actualExpensesMinor - outstandingProcurementCommitmentsMinor",
      },
      costByCategory: byCategory,
      boqBreakdown,
      recentTransactions: (expenses as any[]).slice(0, 20),
      figuresAvailable: { approvedBoqBudget: approvedBudgetMinor != null, procurement: true, expenses: true },
      dataQuality: { procurementCommitmentsReliable: true, note: "Only ORDERED/DELIVERED request purchases count as genuine commitments; DRAFT/QUOTED are proposed pricing, CANCELLED excluded. Overlap capped per purchase." },
    };
  },
};
