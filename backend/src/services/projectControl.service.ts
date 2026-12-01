import { assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";
import { prisma } from "../repositories/prisma";
import { Prisma } from "@prisma/client";

export type ExceptionSeverity = "INFO" | "WARNING" | "ERROR";

export interface ProjectControlException {
  code: string;
  severity: ExceptionSeverity;
  projectId: string;
  boqItemId?: string;
  activityId?: string;
  message: string;
  incomplete: boolean;
}

export interface BoqItemQuantityState {
  boqItemId: string;
  boqQuantity: number;
  plannedAllocatedQuantity: number;
  measuredQuantity: number;
  submittedQuantity: number;
  certifiedQuantity: number;
  remainingPlannedQuantity: number;
  plannedBudgetMinor: number | null;
  earnedValueMinor: number | null;
  actualCostMinor: number | null;
  budgetAtCompletionMinor: number | null;
  boqRateMinor: number | null;
  boqUnit: string;
  boqDescription: string;
  exceptions: ProjectControlException[];
}

export interface ActivityQuantityState {
  activityId: string;
  stableActivityId: string;
  activityName: string;
  isSummary: boolean;
  parentActivityId: string | null;
  boqItemId: string | null;
  boqQuantity: number;
  plannedAllocatedQuantity: number;
  measuredQuantity: number;
  submittedQuantity: number;
  certifiedQuantity: number;
  remainingPlannedQuantity: number;
  plannedBudgetMinor: number | null;
  earnedValueMinor: number | null;
  actualCostMinor: number | null;
  budgetAtCompletionMinor: number | null;
  plannedRateMinor: number | null;
  boqUnit: string | null;
  boqDescription: string | null;
  exceptions: ProjectControlException[];
  basis: "CERTIFIED_QUANTITY" | "PERCENT_COMPLETE" | "UNMAPPED";
}

export interface ProjectControlSummary {
  projectId: string;
  boqCount: number;
  reconciliation: "partial" | "complete";
  exceptions: ProjectControlException[];
  incomplete: boolean;
  boqItems?: BoqItemQuantityState[];
  activities?: ActivityQuantityState[];
  projectTotals?: {
    boqQuantity: number;
    plannedAllocatedQuantity: number;
    measuredQuantity: number;
    submittedQuantity: number;
    certifiedQuantity: number;
    remainingPlannedQuantity: number;
    plannedBudgetMinor: number | null;
    earnedValueMinor: number | null;
    actualCostMinor: number | null;
    budgetAtCompletionMinor: number | null;
    unattributedActualCostMinor: number | null;
  };
  privacy?: {
    internal: boolean;
    role: string;
    exposesActualCost: boolean;
    exposesCostBreakdown: boolean;
    redactedFieldsForNonInternal: string[];
  };
}

function money(n: number | null | undefined): number | null {
  if (n == null || !Number.isFinite(Number(n))) return null;
  return Math.round(Number(n));
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n));
}

async function getApprovedBoqAndItems(projectId: string) {
  const boqs = await (prisma as any).boq.findMany({
    where: { projectId },
    orderBy: [{ isOfficial: "desc" }, { status: "desc" }, { updatedAt: "desc" }],
  });
  const approvedBoq = boqs.find((b: any) => b.isOfficial || b.status === "APPROVED" || b.status === "LOCKED") || boqs[0] || null;
  if (!approvedBoq) return { boq: null, items: [] as any[] };
  const items = await (prisma as any).boqItem.findMany({ where: { boqId: approvedBoq.id } });
  return { boq: approvedBoq, items };
}

async function getActiveAllocations(projectId: string, programmeId?: string, baselineId?: string, revisionId?: string) {
  const where: any = { projectId, status: "ACTIVE" };
  if (programmeId) where.programmeId = programmeId;
  if (baselineId) where.baselineId = baselineId;
  if (revisionId) where.revisionId = revisionId;
  return (prisma as any).boqActivityLink.findMany({ where });
}

async function getMeasurementQuantities(
  projectId: string,
  filters: { stableActivityId?: string; boqItemId?: string; asOf?: Date } = {}
) {
  const where: any = { projectId };
  if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
  if (filters.boqItemId) where.boqItemId = filters.boqItemId;

  const measurements = await (prisma as any).quantityMeasurement.findMany({ where, select: { id: true, stableActivityId: true, boqItemId: true, measuredQuantity: true, unit: true, status: true, submittedAt: true, certifiedAt: true, supersedesId: true, measurementDate: true } });

  const asOf = filters.asOf || new Date();

  const certifiedMap = new Map<string, Prisma.Decimal>();
  const submittedMap = new Map<string, Prisma.Decimal>();
  const measuredMap = new Map<string, Prisma.Decimal>();

  const certifiedRows = measurements.filter((m: any) => m.status === "CERTIFIED" && new Date(m.certifiedAt).getTime() <= asOf.getTime());
  const supersededIds = new Set<string>();
  for (const m of certifiedRows) {
    if (m.supersedesId) supersededIds.add(m.supersedesId);
  }
  for (const m of certifiedRows) {
    if (supersededIds.has(m.id)) continue;
    const key = `${m.stableActivityId}|${m.boqItemId}`;
    const existing = certifiedMap.get(key) || new Prisma.Decimal(0);
    certifiedMap.set(key, existing.plus(new Prisma.Decimal(m.measuredQuantity)));
  }

  const submittedRows = measurements.filter((m: any) => m.status === "SUBMITTED" && new Date(m.submittedAt).getTime() <= asOf.getTime());
  for (const m of submittedRows) {
    if (supersededIds.has(m.id)) continue;
    const key = `${m.stableActivityId}|${m.boqItemId}`;
    const existing = submittedMap.get(key) || new Prisma.Decimal(0);
    submittedMap.set(key, existing.plus(new Prisma.Decimal(m.measuredQuantity)));
  }

  const measuredRows = measurements.filter((m: any) => ["DRAFT", "SUBMITTED", "REVIEWED", "CERTIFIED"].includes(m.status) && !supersededIds.has(m.id));
  for (const m of measuredRows) {
    const key = `${m.stableActivityId}|${m.boqItemId}`;
    const existing = measuredMap.get(key) || new Prisma.Decimal(0);
    measuredMap.set(key, existing.plus(new Prisma.Decimal(m.measuredQuantity)));
  }

  return { certifiedMap, submittedMap, measuredMap };
}

async function getActualCosts(projectId: string, asOf: Date, boqItemId?: string) {
  const where: any = { projectId, status: "ACTIVE", expenseDate: { lte: asOf } };
  if (boqItemId) where.boqItemId = boqItemId;
  const expenses = await (prisma as any).projectExpense.findMany({
    where,
    select: { id: true, amountMinor: true, boqItemId: true, boqSectionId: true, expenseDate: true },
  });
  const byBoqItem = new Map<string, number>();
  let total = 0;
  let unattributed = 0;
  for (const e of expenses) {
    const amt = Number(e.amountMinor || 0);
    total += amt;
    if (e.boqItemId) {
      byBoqItem.set(e.boqItemId, (byBoqItem.get(e.boqItemId) || 0) + amt);
    } else {
      unattributed += amt;
    }
  }
  return { total, byBoqItem, unattributed };
}

async function getProgrammeWithBaseline(projectId: string, baselineId?: string | null) {
  const programme: any = await prisma.projectProgramme.findUnique({
    where: { projectId },
    include: { Project: { include: { Contractor: { select: { id: true, userId: true } } } }, ProgrammeBaseline: { orderBy: { createdAt: "desc" } } },
  });
  if (!programme) return { programme: null, baseline: null, error: "NO_PROGRAMME" as const };
  let baseline: any = null;
  if (baselineId) {
    baseline = programme.ProgrammeBaseline.find((b: any) => b.id === baselineId) || await prisma.programmeBaseline.findUnique({ where: { id: baselineId } });
    if (!baseline || baseline.programmeId !== programme.id) return { programme, baseline: null, error: "BASELINE_NOT_FOUND" as const };
  } else {
    baseline = programme.ProgrammeBaseline.find((b: any) => b.id === programme.currentApprovedBaselineId) || programme.ProgrammeBaseline[0] || null;
  }
  if (!baseline || !baseline.snapshot) return { programme, baseline: null, error: "NO_APPROVED_BASELINE" as const };
  return { programme, baseline, error: null as null };
}

function normalizeBaseline(snapshot: any) {
  const rawActs = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
  const acts = rawActs.map((a: any) => ({
    id: String(a.id),
    name: String(a.name || a.id),
    parentId: a.parentId ? String(a.parentId) : null,
    durationDays: Math.max(0, Number(a.durationDays ?? 0)),
    isMilestone: Boolean(a.isMilestone),
  }));
  return { acts };
}

function buildTree(acts: any[]) {
  const byId = new Map(acts.map(a => [a.id, a]));
  const children = new Map<string, string[]>();
  for (const a of acts) children.set(a.id, []);
  for (const a of acts) {
    if (a.parentId && children.has(a.parentId)) children.get(a.parentId)!.push(a.id);
  }
  const isSummary = (id: string) => (children.get(id) || []).length > 0;
  const leafDescendants = (id: string): string[] => {
    if (!isSummary(id)) return [id];
    const out: string[] = [];
    const stack = [...(children.get(id) || [])];
    while (stack.length) {
      const cur = stack.shift()!;
      if (isSummary(cur)) stack.push(...(children.get(cur) || []));
      else out.push(cur);
    }
    return out;
  };
  return { byId, children, isSummary, leafDescendants };
}

function isInternalRole(actor: PublicUser, project: any) {
  return actor.role === "ADMIN" || 
         actor.role === "AUDITOR" || 
         actor.role === "CONSULTANT_ENGINEER" ||
         (actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id);
}

export const projectControlService = {
  async getFullReconciliation(
    actor: PublicUser,
    projectId: string,
    input: { baselineId?: string; revisionId?: string; programmeId?: string; asOf?: string } = {}
  ): Promise<ProjectControlSummary> {
    await assertCanReadProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } as any });
    if (!project) throw new Error("Project not found");
    const contractorUserId = (project as any).Contractor?.userId ?? (project as any).contractorId ? (await prisma.contractor.findUnique({ where: { id: (project as any).contractorId }, select: { userId: true } }))?.userId : null;
    const internal = isInternalRole(actor, { ...project, Contractor: { userId: contractorUserId } });
    const asOf = input.asOf ? new Date(input.asOf) : new Date();

    const { programme, baseline, error: progError } = await getProgrammeWithBaseline(projectId, input.baselineId);
    if (progError || !programme || !baseline) {
      return {
        projectId,
        boqCount: 0,
        reconciliation: "partial",
        exceptions: [{ code: progError || "NO_BASELINE", severity: "ERROR", projectId, message: progError === "NO_PROGRAMME" ? "No programme found for project." : "No approved baseline found.", incomplete: true }],
        incomplete: true,
        boqItems: [],
        activities: [],
        projectTotals: { boqQuantity: 0, plannedAllocatedQuantity: 0, measuredQuantity: 0, submittedQuantity: 0, certifiedQuantity: 0, remainingPlannedQuantity: 0, plannedBudgetMinor: null, earnedValueMinor: null, actualCostMinor: null, budgetAtCompletionMinor: null, unattributedActualCostMinor: null },
        privacy: { internal, role: actor.role, exposesActualCost: internal, exposesCostBreakdown: internal, redactedFieldsForNonInternal: ["actualCostMinor", "earnedValueMinor", "plannedBudgetMinor", "plannedRateMinor", "budgetAtCompletionMinor", "supplierPayee", "costRateMinor", "hourlyRateMinor", "dailyRateMinor", "procurementPrivateCommercials"] },
      };
    }

    const snapshot: any = baseline.snapshot || {};
    const { acts } = normalizeBaseline(snapshot);
    const { isSummary } = buildTree(acts);

    const { boq: approvedBoq, items: boqItems } = await getApprovedBoqAndItems(projectId);
    if (!approvedBoq) {
      return {
        projectId,
        boqCount: 0,
        reconciliation: "partial",
        exceptions: [{ code: "NO_APPROVED_BOQ", severity: "ERROR", projectId, message: "No approved/official BOQ found for project.", incomplete: true }],
        incomplete: true,
        boqItems: [],
        activities: [],
        projectTotals: { boqQuantity: 0, plannedAllocatedQuantity: 0, measuredQuantity: 0, submittedQuantity: 0, certifiedQuantity: 0, remainingPlannedQuantity: 0, plannedBudgetMinor: null, earnedValueMinor: null, actualCostMinor: null, budgetAtCompletionMinor: null, unattributedActualCostMinor: null },
        privacy: { internal, role: actor.role, exposesActualCost: internal, exposesCostBreakdown: internal, redactedFieldsForNonInternal: ["actualCostMinor", "earnedValueMinor", "plannedBudgetMinor", "plannedRateMinor", "budgetAtCompletionMinor", "supplierPayee", "costRateMinor", "hourlyRateMinor", "dailyRateMinor", "procurementPrivateCommercials"] },
      };
    }

    const allocations = await getActiveAllocations(projectId, programme.id, input.baselineId ?? baseline.id, input.revisionId);
    const allocationByKey = new Map<string, { plannedQuantity: Prisma.Decimal; plannedRateMinor: number | null; plannedAmountMinor: number | null; activityId: string }>();
    for (const l of allocations) {
      const key = `${l.boqItemId}|${l.activityId}`;
      allocationByKey.set(key, {
        plannedQuantity: new Prisma.Decimal(l.plannedQuantity),
        plannedRateMinor: l.plannedRateMinor ?? null,
        plannedAmountMinor: l.plannedAmountMinor ?? null,
        activityId: l.activityId,
      });
    }

    const { certifiedMap, submittedMap, measuredMap } = await getMeasurementQuantities(projectId, { asOf });

    const ac = await getActualCosts(projectId, asOf);

    const boqExceptions: ProjectControlException[] = [];
    const activityExceptions: ProjectControlException[] = [];

    const boqItemStates: BoqItemQuantityState[] = [];
    for (const item of boqItems) {
      const boqQty = item.quantity.toNumber();
      const boqRate = item.rateMinor;
      const boqAmount = item.amountMinor;

      const relevantAllocs = Array.from(allocationByKey.entries()).filter(([key]) => key.startsWith(`${item.id}|`));
      let totalPlannedQty = new Prisma.Decimal(0);
      let plannedBudgetMinor: number | null = null;
      for (const [, alloc] of relevantAllocs) {
        totalPlannedQty = totalPlannedQty.plus(alloc.plannedQuantity);
        if (alloc.plannedAmountMinor != null) plannedBudgetMinor = (plannedBudgetMinor ?? 0) + alloc.plannedAmountMinor;
        else if (alloc.plannedRateMinor != null) plannedBudgetMinor = (plannedBudgetMinor ?? 0) + Math.round(alloc.plannedQuantity.toNumber() * alloc.plannedRateMinor);
      }
      const plannedQtyNum = totalPlannedQty.toNumber();

      let certifiedQty = 0;
      for (const [key, qty] of certifiedMap.entries()) {
        if (key.endsWith(`|${item.id}`)) certifiedQty += qty.toNumber();
      }
      let submittedQty = 0;
      for (const [key, qty] of submittedMap.entries()) {
        if (key.endsWith(`|${item.id}`)) submittedQty += qty.toNumber();
      }
      let measuredQty = 0;
      for (const [key, qty] of measuredMap.entries()) {
        if (key.endsWith(`|${item.id}`)) measuredQty += qty.toNumber();
      }

      const remainingPlanned = Math.max(0, plannedQtyNum - certifiedQty);

      const actualCostMinor = ac.byBoqItem.get(item.id) ?? null;
      const earnedValueMinor = plannedBudgetMinor != null && plannedQtyNum > 0 ? Math.round(plannedBudgetMinor * clamp01(certifiedQty / plannedQtyNum)) : null;
      const budgetAtCompletionMinor = boqAmount > 0 ? boqAmount : null;

      const itemExceptions: ProjectControlException[] = [];
      if (plannedQtyNum === 0 && boqQty > 0) {
        itemExceptions.push({ code: "BOQ_NOT_ALLOCATED", severity: "WARNING", projectId, boqItemId: item.id, message: "BOQ quantity not allocated to programme activities.", incomplete: false });
      }
      if (plannedQtyNum > boqQty) {
        itemExceptions.push({ code: "ALLOCATION_EXCEEDS_BOQ", severity: "ERROR", projectId, boqItemId: item.id, message: "Programme allocations exceed BOQ quantity.", incomplete: true });
      }
      if (certifiedQty > plannedQtyNum && plannedQtyNum > 0) {
        itemExceptions.push({ code: "CERTIFIED_EXCEEDS_ALLOCATION", severity: "ERROR", projectId, boqItemId: item.id, message: "Certified quantity exceeds planned allocation.", incomplete: true });
      }
      if (boqRate <= 0) {
        itemExceptions.push({ code: "MISSING_APPROVED_RATE", severity: "WARNING", projectId, boqItemId: item.id, message: "BOQ item has no approved rate; earned value and budget calculations may be incomplete.", incomplete: true });
      }
      if (plannedBudgetMinor != null && boqAmount > 0 && plannedBudgetMinor !== boqAmount) {
        itemExceptions.push({ code: "BOQ_BUDGET_VS_ALLOCATED_BUDGET_DIFFERENCE", severity: "INFO", projectId, boqItemId: item.id, message: "BOQ item budget differs from allocated budget sum.", incomplete: false });
      }

      boqItemStates.push({
        boqItemId: item.id,
        boqQuantity: boqQty,
        plannedAllocatedQuantity: plannedQtyNum,
        measuredQuantity: measuredQty,
        submittedQuantity: submittedQty,
        certifiedQuantity: certifiedQty,
        remainingPlannedQuantity: remainingPlanned,
        plannedBudgetMinor: money(plannedBudgetMinor),
        earnedValueMinor: money(earnedValueMinor),
        actualCostMinor: money(actualCostMinor),
        budgetAtCompletionMinor: money(budgetAtCompletionMinor),
        boqRateMinor: boqRate > 0 ? boqRate : null,
        boqUnit: item.unit,
        boqDescription: item.description,
        exceptions: itemExceptions,
      });
      boqExceptions.push(...itemExceptions);
    }

    const activityStates: ActivityQuantityState[] = [];
    for (const act of acts) {
      const isSummaryAct = isSummary(act.id);
      const relevantAllocs = Array.from(allocationByKey.entries()).filter(([key]) => key.endsWith(`|${act.id}`));

      if (relevantAllocs.length === 0) {
        if (!isSummaryAct) {
          activityExceptions.push({ code: "ACTIVITY_UNMAPPED", severity: "INFO", projectId, activityId: act.id, message: "Activity has no BOQ item mapping; falls back to percent-complete basis if progress data exists.", incomplete: false });
        }
        activityStates.push({
          activityId: act.id,
          stableActivityId: act.id,
          activityName: act.name,
          isSummary: isSummaryAct,
          parentActivityId: act.parentId,
          boqItemId: null,
          boqQuantity: 0,
          plannedAllocatedQuantity: 0,
          measuredQuantity: 0,
          submittedQuantity: 0,
          certifiedQuantity: 0,
          remainingPlannedQuantity: 0,
          plannedBudgetMinor: null,
          earnedValueMinor: null,
          actualCostMinor: null,
          budgetAtCompletionMinor: null,
          plannedRateMinor: null,
          boqUnit: null,
          boqDescription: null,
          exceptions: relevantAllocs.length === 0 && !isSummaryAct ? [{ code: "ACTIVITY_UNMAPPED", severity: "INFO", projectId, activityId: act.id, message: "Activity has no BOQ item mapping.", incomplete: false }] : [],
          basis: "UNMAPPED",
        });
        continue;
      }

      for (const [key, alloc] of relevantAllocs) {
        const [boqItemId] = key.split("|");
        const boqItem = boqItems.find((i: any) => i.id === boqItemId);
        if (!boqItem) continue;

        const boqQty = boqItem.quantity.toNumber();
        const plannedQty = alloc.plannedQuantity.toNumber();
        const plannedRate = alloc.plannedRateMinor ?? boqItem.rateMinor;
        const plannedAmount = alloc.plannedAmountMinor ?? (plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null);

        let certifiedQty = 0;
        for (const [ckey, qty] of certifiedMap.entries()) {
          if (ckey === `${act.id}|${boqItemId}`) certifiedQty = qty.toNumber();
        }
        let submittedQty = 0;
        for (const [ckey, qty] of submittedMap.entries()) {
          if (ckey === `${act.id}|${boqItemId}`) submittedQty = qty.toNumber();
        }
        let measuredQty = 0;
        for (const [ckey, qty] of measuredMap.entries()) {
          if (ckey === `${act.id}|${boqItemId}`) measuredQty = qty.toNumber();
        }

        const remainingPlanned = Math.max(0, plannedQty - certifiedQty);

        const actualCostMinor = ac.byBoqItem.get(boqItemId) ?? null;
        const earnedValueMinor = plannedRate > 0 ? Math.round(certifiedQty * plannedRate) : null;
        const budgetAtCompletionMinor = plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null;

        const actExc: ProjectControlException[] = [];
        if (plannedQty === 0 && certifiedQty > 0) {
          actExc.push({ code: "CERTIFIED_EXCEEDS_ALLOCATION", severity: "ERROR", projectId, boqItemId, activityId: act.id, message: "Certified quantity exceeds planned allocation (zero planned).", incomplete: true });
        }
        if (certifiedQty > plannedQty && plannedQty > 0) {
          actExc.push({ code: "CERTIFIED_EXCEEDS_ALLOCATION", severity: "ERROR", projectId, boqItemId, activityId: act.id, message: "Certified quantity exceeds planned allocation.", incomplete: true });
        }
        if (plannedRate <= 0) {
          actExc.push({ code: "MISSING_APPROVED_RATE", severity: "WARNING", projectId, boqItemId, activityId: act.id, message: "No approved rate for this activity-BOQ mapping; EV and BAC incomplete.", incomplete: true });
        }
        if (measuredQty > 0 && submittedQty === 0 && certifiedQty === 0) {
          actExc.push({ code: "MEASUREMENT_WITHOUT_MAPPING", severity: "WARNING", projectId, boqItemId, activityId: act.id, message: "Measurement exists but not submitted/certified; may lack valid mapping.", incomplete: false });
        }

        activityStates.push({
          activityId: act.id,
          stableActivityId: act.id,
          activityName: act.name,
          isSummary: isSummaryAct,
          parentActivityId: act.parentId,
          boqItemId,
          boqQuantity: boqQty,
          plannedAllocatedQuantity: plannedQty,
          measuredQuantity: measuredQty,
          submittedQuantity: submittedQty,
          certifiedQuantity: certifiedQty,
          remainingPlannedQuantity: remainingPlanned,
          plannedBudgetMinor: money(plannedAmount),
          earnedValueMinor: money(earnedValueMinor),
          actualCostMinor: money(actualCostMinor),
          budgetAtCompletionMinor: money(budgetAtCompletionMinor),
          plannedRateMinor: plannedRate > 0 ? plannedRate : null,
          boqUnit: boqItem.unit,
          boqDescription: boqItem.description,
          exceptions: actExc,
          basis: "CERTIFIED_QUANTITY",
        });
        activityExceptions.push(...actExc);
      }
    }

    const allExceptions = [...boqExceptions, ...activityExceptions];

    let totalBoqQty = 0, totalPlannedQty = 0, totalMeasuredQty = 0, totalSubmittedQty = 0, totalCertifiedQty = 0, totalRemaining = 0;
    let totalPlannedBudget: number | null = 0, totalEV: number | null = 0, totalAC: number = 0, totalBAC: number | null = 0;
    let budgetComplete = true, evComplete = true, bacComplete = true;

    for (const bs of boqItemStates) {
      totalBoqQty += bs.boqQuantity;
      totalPlannedQty += bs.plannedAllocatedQuantity;
      totalMeasuredQty += bs.measuredQuantity;
      totalSubmittedQty += bs.submittedQuantity;
      totalCertifiedQty += bs.certifiedQuantity;
      totalRemaining += bs.remainingPlannedQuantity;
      if (bs.plannedBudgetMinor != null) totalPlannedBudget = (totalPlannedBudget ?? 0) + bs.plannedBudgetMinor; else budgetComplete = false;
      if (bs.earnedValueMinor != null) totalEV = (totalEV ?? 0) + bs.earnedValueMinor; else evComplete = false;
      if (bs.actualCostMinor != null) totalAC += bs.actualCostMinor;
      if (bs.budgetAtCompletionMinor != null) totalBAC = (totalBAC ?? 0) + bs.budgetAtCompletionMinor; else bacComplete = false;
    }

    if (!budgetComplete) totalPlannedBudget = null;
    if (!evComplete) totalEV = null;
    if (!bacComplete) totalBAC = null;

    const unattributedAC = ac.unattributed;

    if (totalBAC != null && totalPlannedBudget != null && totalBAC !== totalPlannedBudget) {
      allExceptions.push({ code: "BOQ_BUDGET_VS_EVM_BAC_DIFFERENCE", severity: "INFO", projectId, message: "BOQ total budget differs from EVM BAC (sum of activity allocations).", incomplete: false });
    }
    if (!budgetComplete || !evComplete || !bacComplete) {
      allExceptions.push({ code: "INCOMPLETE_COST_CALCULATION", severity: "WARNING", projectId, message: "One or more cost/quantity calculations incomplete due to missing rates or allocations.", incomplete: true });
    }

    const incomplete = allExceptions.some(e => e.incomplete);

    function redactItemState(item: BoqItemQuantityState): BoqItemQuantityState {
      if (internal) return item;
      return {
        ...item,
        plannedBudgetMinor: null,
        earnedValueMinor: null,
        actualCostMinor: null,
        budgetAtCompletionMinor: null,
        boqRateMinor: null,
        exceptions: item.exceptions.map(e => ({ ...e, message: "[REDACTED]" })),
      };
    }

    function redactActivityState(act: ActivityQuantityState): ActivityQuantityState {
      if (internal) return act;
      return {
        ...act,
        plannedBudgetMinor: null,
        earnedValueMinor: null,
        actualCostMinor: null,
        budgetAtCompletionMinor: null,
        plannedRateMinor: null,
        exceptions: act.exceptions.map(e => ({ ...e, message: "[REDACTED]" })),
      };
    }

    const redactedBoqItems = boqItemStates.map(redactItemState);
    const redactedActivities = activityStates.map(redactActivityState);

    return {
      projectId,
      boqCount: boqItems.length,
      reconciliation: incomplete ? "partial" : "complete",
      exceptions: allExceptions,
      incomplete,
      boqItems: redactedBoqItems,
      activities: redactedActivities,
      projectTotals: {
        boqQuantity: totalBoqQty,
        plannedAllocatedQuantity: totalPlannedQty,
        measuredQuantity: totalMeasuredQty,
        submittedQuantity: totalSubmittedQty,
        certifiedQuantity: totalCertifiedQty,
        remainingPlannedQuantity: totalRemaining,
        plannedBudgetMinor: internal ? money(totalPlannedBudget) : null,
        earnedValueMinor: internal ? money(totalEV) : null,
        actualCostMinor: internal ? money(totalAC) : null,
        budgetAtCompletionMinor: internal ? money(totalBAC) : null,
        unattributedActualCostMinor: internal ? money(unattributedAC) : null,
      },
      privacy: {
        internal,
        role: actor.role,
        exposesActualCost: internal,
        exposesCostBreakdown: internal,
        redactedFieldsForNonInternal: ["actualCostMinor", "earnedValueMinor", "plannedBudgetMinor", "plannedRateMinor", "budgetAtCompletionMinor", "supplierPayee", "costRateMinor", "hourlyRateMinor", "dailyRateMinor", "procurementPrivateCommercials", "unattributedActualCostMinor"],
      },
    };
  },

  async getReconciliation(actor: PublicUser, projectId: string): Promise<ProjectControlSummary> {
    const full = await this.getFullReconciliation(actor, projectId, {});
    return {
      projectId: full.projectId,
      boqCount: full.boqCount,
      reconciliation: full.reconciliation,
      exceptions: full.exceptions,
      incomplete: full.incomplete,
    };
  },

  async getProjectSummary(
    actor: PublicUser,
    projectId: string,
    input: { baselineId?: string; revisionId?: string; programmeId?: string; asOf?: string } = {}
  ) {
    const full = await this.getFullReconciliation(actor, projectId, input);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } as any });
    const programme = await prisma.projectProgramme.findUnique({ where: { projectId }, include: { ProgrammeBaseline: { orderBy: { createdAt: "desc" } } } });
    let baseline: any = null;
    if (input.baselineId) {
      baseline = programme?.ProgrammeBaseline?.find((b: any) => b.id === input.baselineId) || await prisma.programmeBaseline.findUnique({ where: { id: input.baselineId } });
    } else {
      baseline = programme?.ProgrammeBaseline?.find((b: any) => b.id === programme.currentApprovedBaselineId) || programme?.ProgrammeBaseline?.[0] || null;
    }

    const internal = full.privacy?.internal ?? false;
    const totals = full.projectTotals as { boqQuantity?: number; plannedAllocatedQuantity?: number; measuredQuantity?: number; submittedQuantity?: number; certifiedQuantity?: number; remainingPlannedQuantity?: number; plannedBudgetMinor?: number; earnedValueMinor?: number; actualCostMinor?: number; budgetAtCompletionMinor?: number; unattributedActualCostMinor?: number } | undefined;
    const quantityProgress = totals?.plannedAllocatedQuantity && totals.plannedAllocatedQuantity > 0
      ? Math.min(1, (totals?.certifiedQuantity ?? 0) / totals.plannedAllocatedQuantity)
      : (totals?.certifiedQuantity ?? 0) > 0 ? 1 : 0;

    const svMinor = internal && totals?.earnedValueMinor != null && totals?.plannedBudgetMinor != null
      ? totals.earnedValueMinor! - totals.plannedBudgetMinor!
      : null;
    const spi = internal && totals?.earnedValueMinor != null && totals?.plannedBudgetMinor != null && totals.plannedBudgetMinor !== 0
      ? totals.earnedValueMinor! / totals.plannedBudgetMinor!
      : null;
    const cvMinor = internal && totals?.earnedValueMinor != null && totals?.actualCostMinor != null
      ? totals.earnedValueMinor! - totals.actualCostMinor!
      : null;
    const cpi = internal && totals?.earnedValueMinor != null && totals?.actualCostMinor != null && totals.actualCostMinor !== 0
      ? totals.earnedValueMinor! / totals.actualCostMinor!
      : null;

    return {
      projectId: full.projectId,
      projectName: (project as any)?.name,
      programmeId: programme?.id,
      reportingDate: input.asOf ? new Date(input.asOf).toISOString() : new Date().toISOString(),
      baseline: baseline ? {
        id: baseline.id,
        name: baseline.snapshot?.metadata?.name || "Baseline",
        createdAt: baseline.createdAt,
        approvalReference: baseline.snapshot?.metadata?.approvalReference ?? programme?.currentApprovedBaselineId ?? null,
        programmeRevision: baseline.snapshot?.metadata?.programmeRevision ?? baseline.revisionId ?? null,
        status: baseline.snapshot?.metadata?.status ?? "CAPTURED",
        isCurrentApproved: programme?.currentApprovedBaselineId === baseline.id,
      } : null,
      boq: {
        count: full.boqCount,
        totalQuantity: full.projectTotals?.boqQuantity ?? 0,
        totalBudgetMinor: internal ? full.projectTotals?.budgetAtCompletionMinor ?? null : null,
      },
      planned: {
        allocatedQuantity: full.projectTotals?.plannedAllocatedQuantity ?? 0,
        allocatedBudgetMinor: internal ? full.projectTotals?.plannedBudgetMinor ?? null : null,
      },
      quantity: {
        measured: full.projectTotals?.measuredQuantity ?? 0,
        submitted: full.projectTotals?.submittedQuantity ?? 0,
        certified: full.projectTotals?.certifiedQuantity ?? 0,
        remainingPlanned: full.projectTotals?.remainingPlannedQuantity ?? 0,
        progress: quantityProgress,
      },
      earnedValue: {
        earnedValueMinor: internal ? full.projectTotals?.earnedValueMinor ?? null : null,
        plannedValueMinor: internal ? full.projectTotals?.plannedBudgetMinor ?? null : null,
        scheduleVarianceMinor: svMinor,
        schedulePerformanceIndex: spi ? Math.round(spi * 10000) / 10000 : null,
      },
      actualCost: {
        actualCostMinor: internal ? full.projectTotals?.actualCostMinor ?? null : null,
        unattributedActualCostMinor: internal ? full.projectTotals?.unattributedActualCostMinor ?? null : null,
        costVarianceMinor: cvMinor,
        costPerformanceIndex: cpi ? Math.round(cpi * 10000) / 10000 : null,
      },
      reconciliation: {
        status: full.reconciliation,
        incomplete: full.incomplete,
        exceptionCount: full.exceptions?.length ?? 0,
        incompleteCalculationExceptions: full.exceptions?.filter((e: any) => e.incomplete).length ?? 0,
      },
      privacy: full.privacy,
    };
  },

  async getBoqItemDrilldown(
    actor: PublicUser,
    projectId: string,
    boqItemId: string,
    input: { baselineId?: string; revisionId?: string; programmeId?: string; asOf?: string } = {}
  ) {
    await assertCanReadProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } });
    const full = await this.getFullReconciliation(actor, projectId, input);
    const internal = project ? (actor.role === "ADMIN" || actor.role === "AUDITOR" || actor.role === "CONSULTANT_ENGINEER" || (actor.role === "CONTRACTOR" && (project.Contractor as any)?.userId === actor.id)) : false;
    const asOf = input.asOf ? new Date(input.asOf) : new Date();

    const boqItem = await (prisma as any).boqItem.findUnique({ where: { id: boqItemId }, include: { Boq: true } });
    if (!boqItem || boqItem.Boq.projectId !== projectId) throw new Error("BOQ item not found in project");

    const allocations = await (prisma as any).boqActivityLink.findMany({
      where: {
        projectId,
        boqItemId,
        status: "ACTIVE",
        ...(input.programmeId ? { programmeId: input.programmeId } : {}),
        ...(input.baselineId ? { baselineId: input.baselineId } : {}),
        ...(input.revisionId ? { revisionId: input.revisionId } : {}),
      },
    });

    // Fetch activities separately since there's no Prisma relation
    const activityIds = allocations.map((l: any) => l.activityId);
    const activities = await (prisma as any).programmeActivity.findMany({ where: { id: { in: activityIds } }, select: { id: true, name: true } });
    const activityMap = new Map<string, { id: string; name: string }>(activities.map((a: { id: string; name: string }) => [a.id, a]));

    const measurements = await (prisma as any).quantityMeasurement.findMany({
      where: { projectId, boqItemId, ...(input.programmeId ? { programmeId: input.programmeId } : {}) },
      select: { id: true, stableActivityId: true, measuredQuantity: true, unit: true, status: true, submittedAt: true, certifiedAt: true, supersedesId: true, measurementDate: true },
    });

    const asOfDate = asOf;
    const certifiedMap = new Map<string, number>();
    const submittedMap = new Map<string, number>();
    const measuredMap = new Map<string, number>();

    const certifiedRows = measurements.filter((m: any) => m.status === "CERTIFIED" && new Date(m.certifiedAt).getTime() <= asOfDate.getTime());
    const supersededIds = new Set<string>();
    for (const m of certifiedRows) if (m.supersedesId) supersededIds.add(m.supersedesId);
    for (const m of certifiedRows) {
      if (supersededIds.has(m.id)) continue;
      const key = m.stableActivityId;
      certifiedMap.set(key, (certifiedMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const submittedRows = measurements.filter((m: any) => m.status === "SUBMITTED" && new Date(m.submittedAt).getTime() <= asOfDate.getTime());
    for (const m of submittedRows) {
      if (supersededIds.has(m.id)) continue;
      const key = m.stableActivityId;
      submittedMap.set(key, (submittedMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const measuredRows = measurements.filter((m: any) => ["DRAFT", "SUBMITTED", "REVIEWED", "CERTIFIED"].includes(m.status) && !supersededIds.has(m.id));
    for (const m of measuredRows) {
      const key = m.stableActivityId;
      measuredMap.set(key, (measuredMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const expenses = await (prisma as any).projectExpense.findMany({
      where: { projectId, boqItemId, status: "ACTIVE", expenseDate: { lte: asOf } },
      select: { id: true, amountMinor: true, expenseDate: true, description: true, category: true, supplierPayee: true },
    });

    const allocationsWithQuantities = allocations.map((l: any) => {
      const plannedQty = Number(l.plannedQuantity);
      const certifiedQty = certifiedMap.get(l.activityId) || 0;
      const submittedQty = submittedMap.get(l.activityId) || 0;
      const measuredQty = measuredMap.get(l.activityId) || 0;
      const remainingQty = Math.max(0, plannedQty - certifiedQty);
      const plannedRate = l.plannedRateMinor ?? boqItem.rateMinor;
      return {
        activityId: l.activityId,
        activityName: activityMap.get(l.activityId)?.name,
        baselineId: l.baselineId,
        revisionId: l.revisionId,
        plannedQuantity: plannedQty,
        plannedRateMinor: internal ? plannedRate : null,
        plannedAmountMinor: internal ? (l.plannedAmountMinor ?? (plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null)) : null,
        measuredQuantity: measuredQty,
        submittedQuantity: submittedQty,
        certifiedQuantity: certifiedQty,
        remainingPlannedQuantity: remainingQty,
        earnedValueMinor: internal && plannedRate > 0 ? Math.round(certifiedQty * plannedRate) : null,
        actualCostMinor: internal ? null : null, // filled below
        budgetAtCompletionMinor: internal && plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null,
      };
    });
    const actualCosts = await (prisma as any).projectExpense.groupBy({
      by: ["boqItemId"],
      where: { projectId, boqItemId, status: "ACTIVE", expenseDate: { lte: asOf } },
      _sum: { amountMinor: true },
    });
    const totalActualCost = actualCosts[0]?._sum.amountMinor || 0;

    // Distribute actual cost proportionally by certified quantity (or planned if no certified)
    let totalCertifiedQty = allocationsWithQuantities.reduce((s: number, a: any) => s + a.certifiedQuantity, 0);
    if (totalCertifiedQty === 0) totalCertifiedQty = allocationsWithQuantities.reduce((s: number, a: any) => s + a.plannedQuantity, 0);
    for (const a of allocationsWithQuantities) {
      const weight = totalCertifiedQty > 0 ? (a.certifiedQuantity || a.plannedQuantity) / totalCertifiedQty : 1 / allocationsWithQuantities.length;
      a.actualCostMinor = internal ? Math.round(totalActualCost * weight) : null;
    }

    const exceptions = full.exceptions?.filter((e: any) => e.boqItemId === boqItemId) || [];
    const redactedExceptions = internal ? exceptions : exceptions.map(e => ({ ...e, message: "[REDACTED]" }));

    return {
      boqItem: {
        id: boqItem.id,
        description: boqItem.description,
        unit: boqItem.unit,
        code: boqItem.code,
        itemNumber: boqItem.itemNumber,
        boqQuantity: Number(boqItem.quantity),
        boqRateMinor: internal ? boqItem.rateMinor : null,
        boqAmountMinor: internal ? Number(boqItem.amountMinor) : null,
      },
      allocations: allocationsWithQuantities,
      measurements: measurements.map((m: any) => ({
        id: m.id,
        stableActivityId: m.stableActivityId,
        measuredQuantity: Number(m.measuredQuantity),
        unit: m.unit,
        status: m.status,
        submittedAt: m.submittedAt,
        certifiedAt: m.certifiedAt,
        supersedesId: m.supersedesId,
        measurementDate: m.measurementDate,
      })),
      expenses: internal ? expenses.map((e: any) => ({
        id: e.id,
        amountMinor: e.amountMinor,
        expenseDate: e.expenseDate,
        description: e.description,
        category: e.category,
        supplierPayee: e.supplierPayee,
      })) : [],
      actualCostTotalMinor: internal ? totalActualCost : null,
      exceptions: redactedExceptions,
      quantityProgress: allocationsWithQuantities.reduce((s: number, a: any) => s + a.plannedQuantity, 0) > 0
        ? Math.min(1, allocationsWithQuantities.reduce((s: number, a: any) => s + a.certifiedQuantity, 0) / allocationsWithQuantities.reduce((s: number, a: any) => s + a.plannedQuantity, 0))
        : 0,
    };
  },

  async getActivityDrilldown(
    actor: PublicUser,
    projectId: string,
    activityId: string,
    input: { baselineId?: string; revisionId?: string; programmeId?: string; asOf?: string } = {}
  ) {
    await assertCanReadProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } });
    const internal = project ? (actor.role === "ADMIN" || actor.role === "AUDITOR" || actor.role === "CONSULTANT_ENGINEER" || (actor.role === "CONTRACTOR" && (project.Contractor as any)?.userId === actor.id)) : false;
    const asOf = input.asOf ? new Date(input.asOf) : new Date();

    const activity = await (prisma as any).programmeActivity.findUnique({ where: { id: activityId }, include: { programme: true } });
    if (!activity || activity.programme.projectId !== projectId) throw new Error("Activity not found in project");

    const allocations = await (prisma as any).boqActivityLink.findMany({
      where: {
        projectId,
        activityId,
        status: "ACTIVE",
        ...(input.programmeId ? { programmeId: input.programmeId } : {}),
        ...(input.baselineId ? { baselineId: input.baselineId } : {}),
        ...(input.revisionId ? { revisionId: input.revisionId } : {}),
      },
    });

    // Fetch BOQ items separately since there's no Prisma relation
    const boqItemIds = allocations.map((l: any) => l.boqItemId);
    const boqItems = await (prisma as any).boqItem.findMany({ where: { id: { in: boqItemIds } }, select: { id: true, rateMinor: true, description: true, unit: true, amountMinor: true } });
    const boqItemMap = new Map<string, { id: string; rateMinor: number; description: string; unit: string; amountMinor: number }>(boqItems.map((b: { id: string; rateMinor: number; description: string; unit: string; amountMinor: number }) => [b.id, b]));

    const measurements = await (prisma as any).quantityMeasurement.findMany({
      where: { projectId, stableActivityId: activityId, ...(input.programmeId ? { programmeId: input.programmeId } : {}) },
      select: { id: true, boqItemId: true, measuredQuantity: true, unit: true, status: true, submittedAt: true, certifiedAt: true, supersedesId: true, measurementDate: true },
    });

    const asOfDate = asOf;
    const certifiedMap = new Map<string, number>();
    const submittedMap = new Map<string, number>();
    const measuredMap = new Map<string, number>();

    const certifiedRows = measurements.filter((m: any) => m.status === "CERTIFIED" && new Date(m.certifiedAt).getTime() <= asOfDate.getTime());
    const supersededIds = new Set<string>();
    for (const m of certifiedRows) if (m.supersedesId) supersededIds.add(m.supersedesId);
    for (const m of certifiedRows) {
      if (supersededIds.has(m.id)) continue;
      const key = m.boqItemId;
      certifiedMap.set(key, (certifiedMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const submittedRows = measurements.filter((m: any) => m.status === "SUBMITTED" && new Date(m.submittedAt).getTime() <= asOfDate.getTime());
    for (const m of submittedRows) {
      if (supersededIds.has(m.id)) continue;
      const key = m.boqItemId;
      submittedMap.set(key, (submittedMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const measuredRows = measurements.filter((m: any) => ["DRAFT", "SUBMITTED", "REVIEWED", "CERTIFIED"].includes(m.status) && !supersededIds.has(m.id));
    for (const m of measuredRows) {
      const key = m.boqItemId;
      measuredMap.set(key, (measuredMap.get(key) || 0) + Number(m.measuredQuantity));
    }

    const allocationsWithQuantities = allocations.map((l: any) => {
      const plannedQty = Number(l.plannedQuantity);
      const certifiedQty = certifiedMap.get(l.boqItemId) || 0;
      const submittedQty = submittedMap.get(l.boqItemId) || 0;
      const measuredQty = measuredMap.get(l.boqItemId) || 0;
      const remainingQty = Math.max(0, plannedQty - certifiedQty);
      const boqItem = boqItemMap.get(l.boqItemId);
      const plannedRate = l.plannedRateMinor ?? boqItem?.rateMinor;
      return {
        boqItemId: l.boqItemId,
        boqItemDescription: boqItem?.description,
        boqItemUnit: boqItem?.unit,
        baselineId: l.baselineId,
        revisionId: l.revisionId,
        plannedQuantity: plannedQty,
        plannedRateMinor: internal ? plannedRate : null,
        plannedAmountMinor: internal ? (l.plannedAmountMinor ?? (plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null)) : null,
        measuredQuantity: measuredQty,
        submittedQuantity: submittedQty,
        certifiedQuantity: certifiedQty,
        remainingPlannedQuantity: remainingQty,
        earnedValueMinor: internal && plannedRate > 0 ? Math.round(certifiedQty * plannedRate) : null,
        actualCostMinor: internal ? null : null,
        budgetAtCompletionMinor: internal && plannedRate > 0 ? Math.round(plannedQty * plannedRate) : null,
        basis: plannedRate > 0 ? "CERTIFIED_QUANTITY" : "UNMAPPED",
      };
    });
    const actualCosts = await (prisma as any).projectExpense.groupBy({
      by: ["boqItemId"],
      where: { projectId, boqItemId: { in: boqItemIds }, status: "ACTIVE", expenseDate: { lte: asOf } },
      _sum: { amountMinor: true },
    });
    const actualCostMap = new Map<string, number>(actualCosts.map((a: any) => [a.boqItemId, a._sum.amountMinor || 0]));

    const totalCertifiedQty = allocationsWithQuantities.reduce((s: number, a: any) => s + a.certifiedQuantity, 0);
    const totalPlannedQty = allocationsWithQuantities.reduce((s: number, a: any) => s + a.plannedQuantity, 0);
    let totalActualCost = 0;
    for (const a of allocationsWithQuantities) {
      const cost = actualCostMap.get(a.boqItemId) ?? 0;
      a.actualCostMinor = internal ? cost : null;
      totalActualCost += cost;
    }

    // Determine if summary or leaf
    const children = await (prisma as any).programmeActivity.findMany({ where: { parentId: activityId } });
    const isSummary = children.length > 0;

    const full = await this.getFullReconciliation(actor, projectId, input);
    const exceptions = full.exceptions?.filter((e: any) => e.activityId === activityId) || [];
    const redactedExceptions = internal ? exceptions : exceptions.map(e => ({ ...e, message: "[REDACTED]" }));

    return {
      activity: {
        id: activity.id,
        name: activity.name,
        parentId: activity.parentId,
        isSummary,
        programmeId: activity.programmeId,
      },
      allocations: allocationsWithQuantities,
      measurements: measurements.map((m: any) => ({
        id: m.id,
        boqItemId: m.boqItemId,
        measuredQuantity: Number(m.measuredQuantity),
        unit: m.unit,
        status: m.status,
        submittedAt: m.submittedAt,
        certifiedAt: m.certifiedAt,
        supersedesId: m.supersedesId,
        measurementDate: m.measurementDate,
      })),
      quantityProgress: totalPlannedQty > 0 ? Math.min(1, totalCertifiedQty / totalPlannedQty) : (totalCertifiedQty > 0 ? 1 : 0),
      plannedBudgetMinor: internal ? allocationsWithQuantities.reduce((s: number, a: any) => s + (a.plannedAmountMinor || 0), 0) : null,
      earnedValueMinor: internal ? allocationsWithQuantities.reduce((s: number, a: any) => s + (a.earnedValueMinor || 0), 0) : null,
      actualCostMinor: internal ? totalActualCost : null,
      budgetAtCompletionMinor: internal ? allocationsWithQuantities.reduce((s: number, a: any) => s + (a.budgetAtCompletionMinor || 0), 0) : null,
      exceptions: redactedExceptions,
    };
  },
};

export { money, clamp01 };