import { Prisma } from "@prisma/client";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import type { PublicUser } from "../types";
import { assertCanReadProject } from "./access.service";
import { isContractorInternal } from "./reporting/report.access";
import { programmeAuthorizationPolicy, ProgrammeActor } from "./programme/programme.authorization";
import { programmeSchedulingService } from "./programme/scheduling.service";
import { calculateEvm, EVM_FORECAST_ASSUMPTIONS, type EvmResult } from "./evm.service";
import { quantityMeasurementService } from "./quantityMeasurement.service";
import { boqActivityMappingService } from "./boqActivityMapping.service";

type MoneyMinor = number;

export type EvmScope = "project" | "wbs" | "activity";
export type EvmPeriodMode = "asOf" | "range";
export type EvmBasis = "PERCENT_COMPLETE" | "CERTIFIED_QUANTITY";

type BaselineActivity = {
  id: string;
  stableId: string;
  name: string;
  parentId: string | null;
  durationDays: number;
  isMilestone: boolean;
};

type Scheduled = {
  id: string;
  sourceActivityId?: string;
  start?: Date | string | null;
  finish?: Date | string | null;
  es?: Date | string | null;
  ef?: Date | string | null;
  durationDays?: number;
  isSummary?: boolean;
  isCritical?: boolean;
};

type ExecutionRow = {
  stableActivityId: string;
  status?: string | null;
  percentComplete?: number | null;
  actualStartDate?: Date | null;
  actualFinishDate?: Date | null;
};

type ProgressUpdateRow = {
  stableActivityId: string;
  percentComplete: number;
  status?: string | null;
  reportedAt: Date;
  isCorrection?: boolean;
};

type CostRow = {
  amountMinor: MoneyMinor;
  expenseDate: Date;
  source: "ACTIVE_EXPENSE";
  id: string;
  category?: string | null;
  boqItemId?: string | null;
};

type PlannedAllocation = {
  activityId: string;
  boqItemId: string;
  plannedQuantity: Prisma.Decimal;
  plannedRateMinor: number | null;
  plannedAmountMinor: number | null;
};

type CertifiedQuantity = {
  stableActivityId: string;
  boqItemId: string;
  quantity: Prisma.Decimal;
};

type LeafQuantityEvm = {
  activityId: string;
  stableActivityId: string;
  boqItemId: string;
  name: string;
  parentId: string | null;
  plannedQuantity: number;
  certifiedQuantity: number;
  plannedRateMinor: number | null;
  plannedAmountMinor: number | null;
  quantityProgress: number; // 0-1, capped
  overAllocated: boolean;
  pvMinor: MoneyMinor | null;
  evMinor: MoneyMinor | null;
  acMinor: MoneyMinor | null;
  bacMinor: MoneyMinor | null;
  metrics: (EvmResult & { acKnown: boolean }) | null;
  basis: EvmBasis;
  notes: string[];
};

const DAY_MS = 86400000;

function asDate(v: any): Date | null {
  if (!v) return null;
  const d = v instanceof Date ? v : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}
function dateOnly(d: Date | null): string | null { return d ? new Date(d.getTime()).toISOString().slice(0, 10) : null; }
function startOfDay(d: Date): Date { const x = new Date(d); x.setUTCHours(0, 0, 0, 0); return x; }
function endOfDay(d: Date): Date { const x = new Date(d); x.setUTCHours(23, 59, 59, 999); return x; }
function clamp01(n: number): number { return Math.max(0, Math.min(1, n)); }
function money(n: number | null | undefined): MoneyMinor | null { if (n == null || !Number.isFinite(Number(n))) return null; return Math.round(Number(n)); }
function round2(n: number | null): number | null { return n == null || !Number.isFinite(n) ? null : Math.round(n * 10000) / 10000; }

function normalizeCalendarFromSnapshot(cal: any) {
  if (!cal) return { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [] as string[], exceptions: {} as Record<string, boolean> };
  const holidays: string[] = [];
  for (const h of cal.holidays || []) {
    const raw = typeof h === "string" ? h : h?.date;
    const d = asDate(raw); if (d) holidays.push(dateOnly(d)!);
  }
  const exceptions: Record<string, boolean> = {};
  for (const e of cal.exceptions || []) {
    const d = asDate(e?.date);
    if (d) exceptions[dateOnly(d)!] = Boolean(e.isWorking);
  }
  return { timezone: cal.timezone || "UTC", workingDays: Array.isArray(cal.workingDays) ? cal.workingDays : [1, 2, 3, 4, 5], holidays, exceptions };
}

function stableIdOf(a: any): string { return String(a?.sourceActivityId || a?.id); }

function schedulePlannedValue(bac: MoneyMinor, plannedStart: Date | null, plannedFinish: Date | null, asOf: Date): MoneyMinor {
  if (!Number.isFinite(bac) || bac <= 0) return 0;
  if (!plannedStart || !plannedFinish) return 0;
  const s = startOfDay(plannedStart).getTime();
  const f = endOfDay(plannedFinish).getTime();
  const t = endOfDay(asOf).getTime();
  if (t < s) return 0;
  if (t >= f) return Math.round(bac);
  const span = Math.max(1, f - s);
  return Math.round(bac * clamp01((t - s) / span));
}

function earnedValue(bac: MoneyMinor, percentComplete: number | null | undefined): MoneyMinor {
  if (!Number.isFinite(bac) || bac <= 0) return 0;
  const pct = Number(percentComplete ?? 0);
  if (!Number.isFinite(pct)) return 0;
  return Math.round(bac * clamp01(pct / 100));
}

function buildTree(acts: BaselineActivity[]) {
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
  const depth = (id: string): number => { let d = 0, cur = byId.get(id)?.parentId || null; while (cur) { d++; cur = byId.get(cur)?.parentId || null; } return d; };
  return { byId, children, isSummary, leafDescendants, depth };
}

function normalizeBaseline(snapshot: any): { acts: BaselineActivity[]; deps: any[]; calendar: any; programmeStart: Date | null; scheduledByActivityId: Map<string, Scheduled> } {
  const rawActs = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
  const acts: BaselineActivity[] = rawActs.map((a: any) => ({
    id: String(a.id),
    stableId: stableIdOf(a),
    name: String(a.name || a.id),
    parentId: a.parentId ? String(a.parentId) : null,
    durationDays: Math.max(0, Number(a.durationDays ?? 0)),
    isMilestone: Boolean(a.isMilestone),
  }));
  const deps = (Array.isArray(snapshot?.dependencies) ? snapshot.dependencies : []).map((d: any) => ({
    predecessorId: d.predecessorId ?? d.predecessorActivityId,
    successorId: d.successorId ?? d.successorActivityId,
    type: d.type || "FS",
    offsetWorkingDays: Number(d.offsetWorkingDays ?? 0),
  }));
  const calendar = normalizeCalendarFromSnapshot(snapshot?.calendar);
  const programmeStart = asDate(snapshot?.metadata?.startDate);
  const scheduledByActivityId = new Map<string, Scheduled>();
  const sd = snapshot?.scheduledDates || {};
  for (const [id, v] of Object.entries<any>(sd)) scheduledByActivityId.set(String(id), { id: String(id), ...v });
  return { acts, deps, calendar, programmeStart, scheduledByActivityId };
}

function computeSchedule(acts: BaselineActivity[], deps: any[], calendar: any, startDate: Date | null) {
  const byId = new Map<string, Scheduled>();
  if (!startDate) return byId;
  try {
    const rows = programmeSchedulingService.schedule(
      acts.map(a => ({ id: a.id, durationDays: a.durationDays, isMilestone: a.isMilestone, parentId: a.parentId, sourceActivityId: (a as any).sourceActivityId } as any)),
      deps as any,
      calendar as any,
      new Date(startDate.getTime()),
    );
    for (const r of rows as any[]) byId.set(String(r.id), r);
  } catch {}
  return byId;
}

function plannedDatesForActivity(activityId: string, stableId: string, scheduledByActivityId: Map<string, Scheduled>, computed: Map<string, Scheduled>) {
  const fromSnap = scheduledByActivityId.get(activityId);
  const fromComp = computed.get(activityId);
  const src = fromComp || fromSnap;
  const plannedStart = asDate(src?.start || src?.es || fromSnap?.start || fromSnap?.es);
  const plannedFinish = asDate(src?.finish || src?.ef || fromSnap?.finish || fromSnap?.ef);
  return { plannedStart, plannedFinish, isSummary: Boolean((fromComp as any)?.isSummary || (fromSnap as any)?.isSummary) };
}

function latestPercentAtOrBefore(updates: ProgressUpdateRow[], stableId: string, asOf: Date): number | null {
  let latest: ProgressUpdateRow | null = null;
  for (const u of updates) {
    if (u.stableActivityId !== stableId) continue;
    if (u.reportedAt.getTime() > asOf.getTime()) continue;
    if (!latest || u.reportedAt.getTime() > latest.reportedAt.getTime()) latest = u;
  }
  return latest ? Number(latest.percentComplete) : null;
}

function cumulativeSeries(dates: Date[], valueAt: (d: Date) => MoneyMinor | null) {
  return dates.map(d => ({ date: dateOnly(d), value: valueAt(d) }));
}

async function loadProgrammeWithBaseline(projectId: string, baselineId?: string | null) {
  const programme: any = await prisma.projectProgramme.findUnique({
    where: { projectId },
    include: {
      Project: { include: { Contractor: { select: { id: true, userId: true } } } },
      ProgrammeBaseline: { orderBy: { createdAt: "desc" } },
    },
  });
  if (!programme) return { programme: null, baseline: null, error: "NO_PROGRAMME" as const };
  let baseline: any = null;
  if (baselineId) {
    baseline = programme.ProgrammeBaseline.find((b: any) => b.id === baselineId) || await prisma.programmeBaseline.findUnique({ where: { id: baselineId } });
    if (!baseline || baseline.programmeId !== programme.id) throw new ApiError(404, "BASELINE_NOT_FOUND", "baseline not found for this programme");
  } else {
    if (programme.currentApprovedBaselineId) {
      baseline = programme.ProgrammeBaseline.find((b: any) => b.id === programme.currentApprovedBaselineId);
    }
    if (!baseline) {
      baseline = programme.ProgrammeBaseline[0] || null;
    }
  }
  if (!baseline || !baseline.snapshot) return { programme, baseline: null, error: "NO_APPROVED_BASELINE" as const };
  return { programme, baseline, error: null as null };
}

async function loadReliableActualCosts(projectId: string): Promise<{ rows: CostRow[]; reliable: boolean; note: string }> {
  try {
    const expenses = await (prisma as any).projectExpense.findMany({
      where: { projectId, status: "ACTIVE" },
      select: { id: true, amountMinor: true, expenseDate: true, category: true, boqItemId: true, currency: true },
      orderBy: [{ expenseDate: "asc" }, { createdAt: "asc" }],
    });
    const rows: CostRow[] = (expenses || []).map((e: any) => ({
      id: String(e.id),
      amountMinor: Math.round(Number(e.amountMinor || 0)),
      expenseDate: asDate(e.expenseDate) || new Date(0),
      source: "ACTIVE_EXPENSE",
      category: e.category ?? null,
      boqItemId: e.boqItemId ?? null,
    }));
    const reliable = rows.length > 0; // records exist and are authoritative ACTIVE expenses; zero spent is still reliable state
    // Even if empty, it's reliable "known zero" only when finance records are queryable; treat as known state but expose explicit note.
    return {
      rows,
      reliable: true,
      note: rows.length
        ? "Actual cost (AC) is derived from ACTIVE ProjectExpense records (CORRECTED/VOID excluded). Costs are not fabricated; procurement commitments are excluded from AC unless recorded as expenses."
        : "No ACTIVE expense records found. AC is treated as 0 from known expense state; this does not invent supplier/invoice costs. Record actual expenses to improve AC accuracy.",
    };
  } catch (e: any) {
    return { rows: [], reliable: false, note: `Actual cost records unavailable: ${String(e?.message || e)}. AC is withheld rather than invented.` };
  }
}

async function loadBac(projectId: string, baselineSnapshot: any, leafCount: number): Promise<{ bacMinor: MoneyMinor | null; source: string; note: string }> {
  // Budget at Completion is sourced from approved/official BOQ total when available.
  try {
    const boqs = await (prisma as any).boq.findMany({
      where: { projectId },
      orderBy: [{ isOfficial: "desc" }, { updatedAt: "desc" }],
      select: { id: true, totalMinor: true, isOfficial: true, status: true, currency: true, title: true },
    });
    const approved = (boqs || []).find((b: any) => b.isOfficial || b.status === "APPROVED" || b.status === "LOCKED") || boqs?.[0] || null;
    if (approved && Number.isFinite(Number(approved.totalMinor))) {
      const total = Math.round(Number(approved.totalMinor));
      return {
        bacMinor: total,
        source: `BOQ:${approved.id}${approved.isOfficial ? ":OFFICIAL" : approved.status ? `:${approved.status}` : ""}`,
        note: "BAC uses the approved/official BOQ total for this project. No direct BoQ-item-to-programme-activity cost loading exists in the current schema; leaf activity BAC is distributed proportionally by baseline planned duration to enable deterministic PV/EV without inventing item-level mappings.",
      };
    }
  } catch (e: any) {
    return { bacMinor: null, source: "UNAVAILABLE", note: `Budget source unavailable: ${String(e?.message || e)}. BAC-dependent EVM metrics are withheld.` };
  }
  // Fallback: if baseline snapshot carried an explicit budget, respect it; otherwise unavailable.
  const snapBudget = money(baselineSnapshot?.metadata?.budgetAtCompletionMinor ?? baselineSnapshot?.budgetAtCompletionMinor);
  if (snapBudget != null) return { bacMinor: snapBudget, source: "BASELINE_SNAPSHOT", note: "BAC sourced from baseline snapshot metadata." };
  return { bacMinor: null, source: "UNAVAILABLE", note: leafCount ? "No approved/official BOQ budget found. Provide an approved BOQ to compute BAC-based PV/EV/CPI/EAC metrics." : "No baseline activities/budget available." };
}

function distributeBac(acts: BaselineActivity[], bacMinor: MoneyMinor | null): { byActivityId: Map<string, MoneyMinor>; method: string } {
  const byActivityId = new Map<string, MoneyMinor>();
  if (bacMinor == null) return { byActivityId, method: "unavailable" };
  const { isSummary } = buildTree(acts);
  const leaves = acts.filter(a => !isSummary(a.id));
  if (!leaves.length) return { byActivityId, method: "no-leaves" };
  const totalDur = leaves.reduce((s, a) => s + Math.max(1, Number(a.durationDays || 0) || 1), 0) || leaves.length;
  let allocated = 0;
  leaves.forEach((a, idx) => {
    const weight = Math.max(1, Number(a.durationDays || 0) || 1) / totalDur;
    const value = idx === leaves.length - 1 ? Math.max(0, bacMinor - allocated) : Math.round(bacMinor * weight);
    allocated += value;
    byActivityId.set(a.id, value);
  });
  return { byActivityId, method: "duration-weighted-leaf-distribution" };
}

function buildPeriods(start: Date, end: Date): Date[] {
  const out: Date[] = [];
  let cur = startOfDay(start);
  const last = startOfDay(end);
  const max = 366; // cap to avoid runaway payloads
  while (cur.getTime() <= last.getTime() && out.length < max) {
    out.push(new Date(cur));
    cur = new Date(cur.getTime() + DAY_MS);
  }
  if (out.length === 0) out.push(startOfDay(end));
  return out;
}

export const evmIntegrationService = {
  async getProjectEvm(actor: PublicUser, projectId: string, input: { asOf?: string; start?: string; end?: string; baselineId?: string; scope?: EvmScope } = {}) {
    await assertCanReadProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } as any });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    const internal = isContractorInternal(actor, project);
    const asOf = endOfDay(asDate(input.asOf) || new Date());

    const { programme, baseline, error } = await loadProgrammeWithBaseline(projectId, input.baselineId);
    if (error === "NO_PROGRAMME") {
      return this.unavailableResponse({ project, actor, internal, reason: "No programme found for this project. EVM requires an approved programme baseline and execution/progress data.", asOf });
    }
    if (error === "NO_APPROVED_BASELINE" || !baseline) {
      return this.unavailableResponse({ project, actor, internal, reason: "No approved programme baseline found. PV/EV baselines are derived from approved baseline snapshots; historical baseline accuracy is preserved by selecting a baseline.", asOf, programme });
    }

    // Defence in depth: programme read access follows existing policy semantics.
    const ctx: any = {
      projectId,
      assignedContractorId: (project as any)?.contractorId,
      homeownerId: (project as any)?.clientId || (project as any)?.homeownerId,
      clientId: (project as any)?.clientId,
      programmeStatus: (programme as any)?.status,
    };
    const pActor: ProgrammeActor = { userId: actor.id, id: actor.id, role: actor.role, contractorId: (actor as any)?.contractorId ?? null };
    if (!programmeAuthorizationPolicy.canRead(pActor, ctx) && actor.role !== "ADMIN" && actor.role !== "AUDITOR" && actor.role !== "PROCUREMENT_OFFICER") {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }

    const snapshot: any = baseline.snapshot || {};
    const { acts, deps, calendar, programmeStart, scheduledByActivityId } = normalizeBaseline(snapshot);
    const computedSchedule = computeSchedule(acts, deps, calendar, programmeStart);
    const { byId, isSummary, leafDescendants, depth } = buildTree(acts);
    const leaves = acts.filter(a => !isSummary(a.id));

    const execs = await prisma.activityExecution.findMany({ where: { programmeId: programme.id }, select: { stableActivityId: true, status: true, percentComplete: true, actualStartDate: true, actualFinishDate: true } }).catch(() => []);
    const execByStable = new Map<string, ExecutionRow>(execs.map((e: any) => [String(e.stableActivityId), e]));

    const updates = await prisma.activityProgressUpdate.findMany({
      where: { programmeId: programme.id, reportedAt: { lte: asOf } },
      select: { stableActivityId: true, percentComplete: true, status: true, reportedAt: true, isCorrection: true },
      orderBy: { reportedAt: "asc" },
    }).catch(() => []) as any as ProgressUpdateRow[];

    const costs = await loadReliableActualCosts(projectId);
    const acMinorReliable = costs.reliable ? costs.rows.filter(r => r.expenseDate.getTime() <= asOf.getTime()).reduce((s, r) => s + r.amountMinor, 0) : null;
    const bacInfo = await loadBac(projectId, snapshot, leaves.length);
    const { byActivityId: bacByLeafId, method: bacMethod } = distributeBac(acts, bacInfo.bacMinor);

    // Leaf calculations (no double counting from summary tasks)
    const leafRows = leaves.map(a => {
      const exec = execByStable.get(a.stableId);
      const atAsOfPct = latestPercentAtOrBefore(updates as any, a.stableId, asOf);
      const pct = atAsOfPct != null ? atAsOfPct : (exec?.percentComplete ?? 0);
      const { plannedStart, plannedFinish } = plannedDatesForActivity(a.id, a.stableId, scheduledByActivityId, computedSchedule);
      const bacLeaf = bacByLeafId.get(a.id) ?? null;
      const pv = bacLeaf == null ? null : schedulePlannedValue(bacLeaf, plannedStart, plannedFinish, asOf);
      const ev = bacLeaf == null ? null : earnedValue(bacLeaf, pct);
      return {
        scope: "activity" as const,
        activityId: a.id,
        stableActivityId: a.stableId,
        name: a.name,
        parentId: a.parentId,
        isSummary: false,
        plannedStart: dateOnly(plannedStart),
        plannedFinish: dateOnly(plannedFinish),
        executionStatus: exec?.status ?? "NOT_STARTED",
        percentComplete: Number(pct || 0),
        bacMinor: bacLeaf,
        pvMinor: pv,
        evMinor: ev,
        acMinor: null as MoneyMinor | null, // activity-level AC not reliably attributable without cost-loading map; withheld, never invented
        metrics: (pv != null && ev != null) ? this.metricsFrom({ pv, ev, ac: 0, bac: bacLeaf ?? 0 }, { acKnown: false }) : null,
        notes: ["Activity AC is withheld unless reliably attributable to this activity from persisted cost records; project AC uses authoritative ACTIVE expenses."],
      };
    });
    const leafById = new Map(leafRows.map(r => [r.activityId, r]));

    // WBS aggregation from leaves only (prevents summary double counting)
    const wbsRows = acts
      .filter(a => isSummary(a.id))
      .sort((a, b) => depth(a.id) - depth(b.id) || a.name.localeCompare(b.name))
      .map(a => {
        const desc = leafDescendants(a.id);
        let pv: MoneyMinor | null = 0; let ev: MoneyMinor | null = 0; let bac: MoneyMinor | null = 0; let complete = true;
        for (const id of desc) {
          const lr = leafById.get(id);
          if (!lr || lr.pvMinor == null || lr.evMinor == null || lr.bacMinor == null) { complete = false; }
          if (lr?.pvMinor != null) pv = (pv ?? 0) + lr.pvMinor;
          if (lr?.evMinor != null) ev = (ev ?? 0) + lr.evMinor;
          if (lr?.bacMinor != null) bac = (bac ?? 0) + lr.bacMinor;
        }
        if (!desc.length) { pv = null; ev = null; bac = null; complete = false; }
        return {
          scope: "wbs" as const,
          wbsId: a.id,
          name: a.name,
          parentId: a.parentId,
          isSummary: true,
          leafActivityCount: desc.length,
          bacMinor: complete ? bac : null,
          pvMinor: complete ? pv : null,
          evMinor: complete ? ev : null,
          acMinor: null as MoneyMinor | null,
          metrics: (complete && pv != null && ev != null && bac != null) ? this.metricsFrom({ pv, ev, ac: 0, bac }, { acKnown: false }) : null,
          notes: ["WBS values aggregate leaf activities only to prevent summary-task double counting. WBS AC withheld unless reliably attributable."],
        };
      });

    const pvProject = leafRows.every(r => r.pvMinor != null) ? leafRows.reduce((s, r) => s + (r.pvMinor || 0), 0) : null;
    const evProject = leafRows.every(r => r.evMinor != null) ? leafRows.reduce((s, r) => s + (r.evMinor || 0), 0) : null;
    const bacProject = bacInfo.bacMinor;
    const acKnown = costs.reliable;
    const acProject = acKnown ? (acMinorReliable ?? 0) : null;
    const projectMetrics = (pvProject != null && evProject != null && bacProject != null && acProject != null)
      ? calculateEvm({ plannedValue: pvProject, earnedValue: evProject, actualCost: acProject, budgetAtCompletion: bacProject })
      : null;

    const rangeStart = asDate(input.start) || programmeStart || (acts.length ? new Date(Math.min(...acts.map(a => plannedDatesForActivity(a.id, a.stableId, scheduledByActivityId, computedSchedule).plannedStart?.getTime() || Date.now()))) : new Date());
    const rangeEnd = asDate(input.end) || asOf;
    const periods = buildPeriods(rangeStart, rangeEnd);
    const timePhased = periods.map(d => {
      const at = endOfDay(d);
      const pv = leafRows.every(r => r.bacMinor != null) ? leafRows.reduce((s, r) => {
        const dates = plannedDatesForActivity(r.activityId, r.stableActivityId, scheduledByActivityId, computedSchedule);
        return s + schedulePlannedValue(r.bacMinor || 0, dates.plannedStart, dates.plannedFinish, at);
      }, 0) : null;
      const ev = leafRows.every(r => r.bacMinor != null) ? leafRows.reduce((s, r) => {
        const pct = latestPercentAtOrBefore(updates as any, r.stableActivityId, at);
        return s + earnedValue(r.bacMinor || 0, pct != null ? pct : 0);
      }, 0) : null;
      const ac = acKnown ? costs.rows.filter(r => r.expenseDate.getTime() <= at.getTime()).reduce((s, r) => s + r.amountMinor, 0) : null;
      return { date: dateOnly(at), pvMinor: pv, evMinor: ev, acMinor: internal ? ac : null, acKnown: internal ? acKnown : false };
    });

    // Historical EV trend by recorded progress update dates (capped)
    const progressDates = Array.from(new Set(updates.map(u => dateOnly(startOfDay(u.reportedAt))).filter(Boolean) as string[])).sort().slice(-120);
    const evTrend = leafRows.every(r => r.bacMinor != null) ? progressDates.map(ds => {
      const at = endOfDay(new Date(ds + "T00:00:00Z"));
      const ev = leafRows.reduce((s, r) => s + earnedValue(r.bacMinor || 0, latestPercentAtOrBefore(updates as any, r.stableActivityId, at) ?? 0), 0);
      return { date: ds, evMinor: ev };
    }) : [];

    const privacy = {
      internal,
      role: actor.role,
      // Clients and non-internal roles never receive AC, supplier/payee/cost rates, expense line details, or internal negotiation/procurement-private commercial fields.
      exposesActualCost: internal,
      exposesCostBreakdown: internal,
      redactedFieldsForNonInternal: ["acMinor", "actualCost", "costBreakdown", "expenses", "supplierPayee", "costRateMinor", "hourlyRateMinor", "dailyRateMinor", "procurementPrivateCommercials"],
      note: internal
        ? "Internal contractor/admin view may include actual costs derived from ACTIVE expenses. Do not expose this payload to client participants."
        : "Client-safe EVM view: actual cost, expense breakdowns, supplier/payee, rates and internal commercial data are withheld by backend. CPI/CV/EAC/ETC/VAC/TCPI that depend on AC are withheld when AC is not authorized.",
    };

    const clientSafeProject = internal ? {
      ...projectMetrics && this.roundMetrics(projectMetrics),
      bacMinor: bacProject,
      pvMinor: pvProject,
      evMinor: evProject,
      acMinor: acProject,
      acKnown,
    } : {
      bacMinor: bacProject,
      pvMinor: pvProject,
      evMinor: evProject,
      acMinor: null,
      acKnown: false,
      ac: null,
      actualCost: null,
      svMinor: (evProject != null && pvProject != null) ? evProject - pvProject : null,
      sv: (evProject != null && pvProject != null) ? evProject - pvProject : null,
      spi: (evProject != null && pvProject != null && pvProject !== 0) ? round2(evProject / pvProject) : null,
      cvMinor: null, cv: null, cpi: null, eacMinor: null, eac: null, etcMinor: null, etc: null, vacMinor: null, vac: null, tcpi: null,
      withheld: ["cv","cpi","eac","etc","vac","tcpi","acMinor","ac","actualCost"],
      withheldReason: "Actual cost is contractor-private and not exposed to this role.",
    };

    return {
      projectId,
      projectName: (project as any).name,
      programmeId: programme.id,
      baseline: {
        id: baseline.id,
        name: snapshot?.metadata?.name || "Baseline",
        createdAt: baseline.createdAt,
        approvalReference: snapshot?.metadata?.approvalReference ?? programme.currentApprovedBaselineId ?? null,
        programmeRevision: snapshot?.metadata?.programmeRevision ?? baseline.revisionId ?? null,
        status: snapshot?.metadata?.status ?? "CAPTURED",
        isCurrentApproved: programme.currentApprovedBaselineId === baseline.id,
      },
      asOf: asOf.toISOString(),
      reportingPeriod: { start: dateOnly(startOfDay(rangeStart)), end: dateOnly(asOf) },
      currency: "minor",
      budget: { bacMinor: bacProject, source: bacInfo.source, allocationMethod: bacMethod, note: bacInfo.note },
      actualCost: internal ? { acMinor: acProject, reliable: acKnown, source: "ProjectExpense:ACTIVE", note: costs.note } : { acMinor: null, reliable: false, source: "REDACTED", note: "Actual cost is withheld for this role." },
      project: clientSafeProject,
      wbs: wbsRows.map(r => this.redactRow(r, internal)),
      activities: leafRows.map(r => this.redactRow(r, internal)),
      timePhased,
      trends: { ev: evTrend, pv: timePhased.map(p => ({ date: p.date, pvMinor: p.pvMinor })), ac: internal ? timePhased.map(p => ({ date: p.date, acMinor: (p as any).acMinor })) : [] },
      forecast: {
        assumptions: EVM_FORECAST_ASSUMPTIONS,
        available: internal ? Boolean(projectMetrics) : false,
        note: internal
          ? (projectMetrics ? "Forecast metrics are CPI-based and computed from authorized PV/EV/AC/BAC values." : "Forecast unavailable due to incomplete PV/EV/BAC/AC inputs.")
          : "Forecast metrics depending on actual cost are withheld for this role.",
      },
      privacy,
      disclaimers: [
        "PV, EV and AC are distinct. Reported physical progress (EV driver) does not imply contractual completion or payment approval.",
        "Summary/WBS values aggregate leaf activities only to prevent double counting.",
        "Historical baseline comparisons must select the relevant baseline snapshot; snapshots are preserved as captured.",
        costs.note,
      ],
      dataQuality: {
        programmeAvailable: true,
        baselineAvailable: true,
        executionAvailable: execs.length > 0,
        progressUpdatesAvailable: updates.length > 0,
        actualCostReliable: internal ? acKnown : null,
        bacAvailable: bacProject != null,
        limitations: [
          !execs.length ? "No activity execution records found; EV may be 0 where progress was not reported." : null,
          bacProject == null ? "BAC unavailable; PV/EV/CPI/EAC-based metrics are incomplete." : null,
          "No direct BoQ-item/activity cost-loading schema exists; leaf BAC is duration-weighted and activity AC is withheld unless reliably attributable.",
        ].filter(Boolean),
      },
    };
  },

  redactRow(row: any, internal: boolean) {
    if (internal) return row;
    const copy = { ...row };
    if ('acMinor' in copy) copy.acMinor = null;
    if (copy.metrics && typeof copy.metrics === 'object') {
      copy.metrics = {
        ...copy.metrics,
        cv: null, cvMinor: null, cpi: null, eac: null, eacMinor: null, etc: null, etcMinor: null, vac: null, vacMinor: null, tcpi: null,
        acDependentWithheld: true,
      };
    }
    delete copy.costBreakdown; delete copy.expenses; delete copy.supplierPayee;
    return copy;
  },

  metricsFrom(input: { pv: number; ev: number; ac: number; bac: number }, opts?: { acKnown?: boolean }): (EvmResult & { acKnown: boolean }) {
    const r = calculateEvm({ plannedValue: input.pv, earnedValue: input.ev, actualCost: input.ac, budgetAtCompletion: input.bac });
    return { ...r, acKnown: opts?.acKnown !== false };
  },

  roundMetrics(r: EvmResult) {
    return { ...r, spi: round2(r.spi), cpi: round2(r.cpi), eac: Math.round(r.eac), etc: Math.round(r.etc), vac: Math.round(r.vac), tcpi: round2(r.tcpi) };
  },

  async getProjectQuantityEvm(actor: PublicUser, projectId: string, input: { asOf?: string; baselineId?: string; revisionId?: string; includePercentComplete?: boolean } = {}) {
    await assertCanReadProject(actor, projectId);
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id: true, userId: true } } } as any });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    const internal = isContractorInternal(actor, project);
    const asOf = endOfDay(asDate(input.asOf) || new Date());

    const { programme, baseline, error } = await loadProgrammeWithBaseline(projectId, input.baselineId);
    if (error === "NO_PROGRAMME") {
      return this.unavailableResponse({ project, actor, internal, reason: "No programme found for this project. Quantity EVM requires an approved programme baseline.", asOf });
    }
    if (error === "NO_APPROVED_BASELINE" || !baseline) {
      return this.unavailableResponse({ project, actor, internal, reason: "No approved programme baseline found. PV/EV baselines are derived from approved baseline snapshots.", asOf, programme });
    }

    const ctx: any = {
      projectId,
      assignedContractorId: (project as any)?.contractorId,
      homeownerId: (project as any)?.clientId || (project as any)?.homeownerId,
      clientId: (project as any)?.clientId,
      programmeStatus: (programme as any)?.status,
    };
    const pActor: ProgrammeActor = { userId: actor.id, id: actor.id, role: actor.role, contractorId: (actor as any)?.contractorId ?? null };
    if (!programmeAuthorizationPolicy.canRead(pActor, ctx) && actor.role !== "ADMIN" && actor.role !== "AUDITOR" && actor.role !== "PROCUREMENT_OFFICER") {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }

    const snapshot: any = baseline.snapshot || {};
    const { acts, deps, calendar, programmeStart, scheduledByActivityId } = normalizeBaseline(snapshot);
    const computedSchedule = computeSchedule(acts, deps, calendar, programmeStart);
    const { byId, isSummary, leafDescendants, depth } = buildTree(acts);
    const leaves = acts.filter(a => !isSummary(a.id));

    // Load certified quantities as of asOf
    const certifiedQuantities = await quantityMeasurementService.certifiedQuantitiesByActivityAndBoqItem(actor, projectId, { asOf });
    const certifiedByKey = new Map<string, Prisma.Decimal>();
    for (const c of certifiedQuantities) {
      certifiedByKey.set(`${c.stableActivityId}|${c.boqItemId}`, c.quantity);
    }

    // Load planned allocations (ACTIVE BoqActivityLink) for the programme/baseline/revision
    const plannedAllocations = await boqActivityMappingService.getPlannedQuantitiesByActivityAndBoqItem(actor, projectId, {
      programmeId: programme.id,
      baselineId: input.baselineId ?? baseline.id,
      revisionId: input.revisionId,
    });
    const plannedByKey = new Map<string, PlannedAllocation>();
    for (const p of plannedAllocations) {
      plannedByKey.set(`${p.activityId}|${p.boqItemId}`, {
        activityId: p.activityId,
        boqItemId: p.boqItemId,
        plannedQuantity: p.plannedQuantity,
        plannedRateMinor: p.plannedRateMinor,
        plannedAmountMinor: p.plannedAmountMinor,
      });
    }

    // Load actual costs (ACTIVE expenses) attributable to BOQ items
    const costs = await loadReliableActualCosts(projectId);
    const acByBoqItem = new Map<string, MoneyMinor>();
    for (const r of costs.rows) {
      if (r.boqItemId && r.expenseDate.getTime() <= asOf.getTime()) {
        const existing = acByBoqItem.get(r.boqItemId) || 0;
        acByBoqItem.set(r.boqItemId, existing + r.amountMinor);
      }
    }
    // Project-level AC (unattributed + attributed)
    const acProjectTotal = costs.reliable ? costs.rows.filter(r => r.expenseDate.getTime() <= asOf.getTime()).reduce((s, r) => s + r.amountMinor, 0) : null;

    // Load BoQ items for rate fallback and unit info
    const boqItemIds = new Set<string>([...plannedByKey.keys()].map(k => k.split("|")[1]));
    const boqItems = await (prisma as any).boqItem.findMany({
      where: { id: { in: Array.from(boqItemIds) } },
      select: { id: true, rateMinor: true, unit: true, quantity: true },
    });
    const boqItemById = new Map<string, { id: string; rateMinor: number | null; unit: string; quantity: Prisma.Decimal }>(boqItems.map((b: any) => [b.id, b]));

    // Build leaf-level quantity EVM
    const leafRows: LeafQuantityEvm[] = [];
    for (const leaf of leaves) {
      const stableId = leaf.stableId;
      // Find all BoQ items mapped to this activity
      const relevantPlanned = Array.from(plannedByKey.entries()).filter(([key]) => key.startsWith(`${leaf.id}|`));
      if (relevantPlanned.length === 0) continue; // No BoQ mapping for this activity

      for (const [key, planned] of relevantPlanned) {
        const boqItemId = key.split("|")[1];
        const certifiedQty = certifiedByKey.get(`${stableId}|${boqItemId}`) || new Prisma.Decimal(0);
        const plannedQty = planned.plannedQuantity;
        const plannedRate = planned.plannedRateMinor ?? boqItemById.get(boqItemId)?.rateMinor ?? null;

        // Quantity progress = certified / planned (capped at 1, flag over-allocation)
        let quantityProgress = 0;
        let overAllocated = false;
        const plannedQtyNum = plannedQty.toNumber();
        const certifiedQtyNum = certifiedQty.toNumber();
        if (plannedQtyNum > 0) {
          const ratio = certifiedQtyNum / plannedQtyNum;
          if (ratio > 1) {
            quantityProgress = 1;
            overAllocated = true;
          } else {
            quantityProgress = ratio;
          }
        } else if (certifiedQtyNum > 0) {
          // Zero planned but certified > 0 means over-allocated
          quantityProgress = 1;
          overAllocated = true;
        }

        // BAC for this leaf cell = plannedQty * plannedRate
        const bacMinor = plannedRate != null ? Math.round(plannedQty.toNumber() * plannedRate) : null;

        // PV = BAC * schedule factor (from baseline dates)
        const { plannedStart, plannedFinish } = plannedDatesForActivity(leaf.id, stableId, scheduledByActivityId, computedSchedule);
        const pvMinor = bacMinor != null ? schedulePlannedValue(bacMinor, plannedStart, plannedFinish, asOf) : null;

        // EV = certifiedQty * plannedRate (same rate basis as PV)
        const evMinor = plannedRate != null ? Math.round(certifiedQty.toNumber() * plannedRate) : null;

        // AC = actual costs attributable to this BoQ item
        const acMinor = acByBoqItem.get(boqItemId) ?? null;

        // Metrics
        const metrics = (pvMinor != null && evMinor != null && bacMinor != null && acMinor != null)
          ? this.metricsFrom({ pv: pvMinor, ev: evMinor, ac: acMinor, bac: bacMinor }, { acKnown: true })
          : (pvMinor != null && evMinor != null && bacMinor != null)
            ? this.metricsFrom({ pv: pvMinor, ev: evMinor, ac: 0, bac: bacMinor }, { acKnown: false })
            : null;

        leafRows.push({
          activityId: leaf.id,
          stableActivityId: stableId,
          boqItemId,
          name: leaf.name,
          parentId: leaf.parentId,
          plannedQuantity: plannedQty.toNumber(),
          certifiedQuantity: certifiedQty.toNumber(),
          plannedRateMinor: plannedRate,
          plannedAmountMinor: planned.plannedAmountMinor,
          quantityProgress,
          overAllocated,
          pvMinor,
          evMinor,
          acMinor,
          bacMinor,
          metrics,
          basis: "CERTIFIED_QUANTITY",
          notes: overAllocated ? ["Certified quantity exceeds planned allocation"] : [],
        });
      }
    }

    // Optionally include percent-complete based rows for activities without BoQ mappings
    let percentCompleteRows: any[] = [];
    if (input.includePercentComplete !== false) {
      const execs = await prisma.activityExecution.findMany({ where: { programmeId: programme.id }, select: { stableActivityId: true, status: true, percentComplete: true, actualStartDate: true, actualFinishDate: true } }).catch(() => []);
      const execByStable = new Map<string, ExecutionRow>(execs.map((e: any) => [String(e.stableActivityId), e]));
      const updates = await prisma.activityProgressUpdate.findMany({
        where: { programmeId: programme.id, reportedAt: { lte: asOf } },
        select: { stableActivityId: true, percentComplete: true, status: true, reportedAt: true, isCorrection: true },
        orderBy: { reportedAt: "asc" },
      }).catch(() => []) as any as ProgressUpdateRow[];

      const costs = await loadReliableActualCosts(projectId);
      const bacInfo = await loadBac(projectId, snapshot, leaves.length);
      const { byActivityId: bacByLeafId } = distributeBac(acts, bacInfo.bacMinor);

      percentCompleteRows = leaves.map(a => {
        // Skip if already has BoQ mapping
        if (leafRows.some(lr => lr.activityId === a.id)) return null;
        const exec = execByStable.get(a.stableId);
        const atAsOfPct = latestPercentAtOrBefore(updates as any, a.stableId, asOf);
        const pct = atAsOfPct != null ? atAsOfPct : (exec?.percentComplete ?? 0);
        const { plannedStart, plannedFinish } = plannedDatesForActivity(a.id, a.stableId, scheduledByActivityId, computedSchedule);
        const bacLeaf = bacByLeafId.get(a.id) ?? null;
        const pv = bacLeaf == null ? null : schedulePlannedValue(bacLeaf, plannedStart, plannedFinish, asOf);
        const ev = bacLeaf == null ? null : earnedValue(bacLeaf, pct);
        return {
          scope: "activity" as const,
          activityId: a.id,
          stableActivityId: a.stableId,
          name: a.name,
          parentId: a.parentId,
          isSummary: false,
          plannedStart: dateOnly(plannedStart),
          plannedFinish: dateOnly(plannedFinish),
          executionStatus: exec?.status ?? "NOT_STARTED",
          percentComplete: Number(pct || 0),
          bacMinor: bacLeaf,
          pvMinor: pv,
          evMinor: ev,
          acMinor: null as MoneyMinor | null,
          metrics: (pv != null && ev != null) ? this.metricsFrom({ pv, ev, ac: 0, bac: bacLeaf ?? 0 }, { acKnown: false }) : null,
          basis: "PERCENT_COMPLETE",
          notes: ["EV derived from percent complete (no BoQ mapping)"],
        };
      }).filter(Boolean);
    }

    // Aggregate project totals from quantity-based leaves
    const qtyLeafRows = leafRows;
    const allLeafRows = [...qtyLeafRows, ...percentCompleteRows];

    const pvProject = allLeafRows.every(r => r.pvMinor != null) ? allLeafRows.reduce((s, r) => s + (r.pvMinor || 0), 0) : null;
    const evProject = allLeafRows.every(r => r.evMinor != null) ? allLeafRows.reduce((s, r) => s + (r.evMinor || 0), 0) : null;
    const bacProject = allLeafRows.every(r => r.bacMinor != null) ? allLeafRows.reduce((s, r) => s + (r.bacMinor || 0), 0) : null;
    const acProject = acProjectTotal;
    const projectMetrics = (pvProject != null && evProject != null && bacProject != null && acProject != null)
      ? calculateEvm({ plannedValue: pvProject, earnedValue: evProject, actualCost: acProject, budgetAtCompletion: bacProject })
      : (pvProject != null && evProject != null && bacProject != null)
        ? calculateEvm({ plannedValue: pvProject, earnedValue: evProject, actualCost: 0, budgetAtCompletion: bacProject })
        : null;

    // Quantity totals
    const plannedQtyProject = qtyLeafRows.reduce((s, r) => s + r.plannedQuantity, 0);
    const certifiedQtyProject = qtyLeafRows.reduce((s, r) => s + r.certifiedQuantity, 0);
    const qtyProgressProject = plannedQtyProject > 0 ? Math.min(1, certifiedQtyProject / plannedQtyProject) : (certifiedQtyProject > 0 ? 1 : 0);

    // WBS aggregation from leaves only
    const wbsRows = acts
      .filter(a => isSummary(a.id))
      .sort((a, b) => depth(a.id) - depth(b.id) || a.name.localeCompare(b.name))
      .map(a => {
        const desc = leafDescendants(a.id);
        let pv: MoneyMinor | null = 0; let ev: MoneyMinor | null = 0; let bac: MoneyMinor | null = 0; let complete = true;
        let plannedQty = 0; let certifiedQty = 0; let overAllocated = false;
        for (const id of desc) {
          const lr = allLeafRows.find(r => r.activityId === id);
          if (!lr || lr.pvMinor == null || lr.evMinor == null || lr.bacMinor == null) { complete = false; }
          if (lr?.pvMinor != null) pv = (pv ?? 0) + lr.pvMinor;
          if (lr?.evMinor != null) ev = (ev ?? 0) + lr.evMinor;
          if (lr?.bacMinor != null) bac = (bac ?? 0) + lr.bacMinor;
          if (lr?.plannedQuantity) plannedQty += lr.plannedQuantity;
          if (lr?.certifiedQuantity) certifiedQty += lr.certifiedQuantity;
          if (lr?.overAllocated) overAllocated = true;
        }
        if (!desc.length) { pv = null; ev = null; bac = null; complete = false; }
        const qtyProg = plannedQty > 0 ? Math.min(1, certifiedQty / plannedQty) : (certifiedQty > 0 ? 1 : 0);
        return {
          scope: "wbs" as const,
          wbsId: a.id,
          name: a.name,
          parentId: a.parentId,
          isSummary: true,
          leafActivityCount: desc.length,
          bacMinor: complete ? bac : null,
          pvMinor: complete ? pv : null,
          evMinor: complete ? ev : null,
          acMinor: null as MoneyMinor | null,
          plannedQuantity: plannedQty,
          certifiedQuantity: certifiedQty,
          quantityProgress: qtyProg,
          overAllocated,
          metrics: (complete && pv != null && ev != null && bac != null) ? this.metricsFrom({ pv, ev, ac: 0, bac }, { acKnown: false }) : null,
          notes: overAllocated ? ["Some activities exceed planned allocation"] : [],
        };
      });

    // Time-phased series
    const rangeStart = asDate(input.asOf) ? new Date(asDate(input.asOf)!.getTime() - 90 * DAY_MS) : (programmeStart || new Date());
    const rangeEnd = asOf;
    const periods = buildPeriods(rangeStart, rangeEnd);
    const timePhased = periods.map(d => {
      const at = endOfDay(d);
      const pv = qtyLeafRows.every(r => r.bacMinor != null) ? qtyLeafRows.reduce((s, r) => {
        const dates = plannedDatesForActivity(r.activityId, r.stableActivityId, scheduledByActivityId, computedSchedule);
        return s + schedulePlannedValue(r.bacMinor || 0, dates.plannedStart, dates.plannedFinish, at);
      }, 0) : null;
      const ev = qtyLeafRows.reduce((s, r) => s + (r.evMinor || 0), 0);
      const ac = costs.reliable ? costs.rows.filter(r => r.expenseDate.getTime() <= at.getTime()).reduce((s, r) => s + r.amountMinor, 0) : null;
      return { date: dateOnly(at), pvMinor: pv, evMinor: ev, acMinor: internal ? ac : null, acKnown: internal ? costs.reliable : false };
    });

    const privacy = {
      internal,
      role: actor.role,
      exposesActualCost: internal,
      exposesCostBreakdown: internal,
      redactedFieldsForNonInternal: ["acMinor", "actualCost", "costBreakdown", "expenses", "supplierPayee", "costRateMinor", "hourlyRateMinor", "dailyRateMinor", "procurementPrivateCommercials", "plannedRateMinor", "plannedAmountMinor"],
      note: internal
        ? "Internal contractor/admin view may include actual costs and rates. Do not expose this payload to client participants."
        : "Client-safe EVM view: actual cost, expense breakdowns, supplier/payee, rates and internal commercial data are withheld by backend.",
    };

    const clientSafeProject = internal ? {
      ...projectMetrics && this.roundMetrics(projectMetrics),
      bacMinor: bacProject,
      pvMinor: pvProject,
      evMinor: evProject,
      acMinor: acProject,
      acKnown: costs.reliable,
    } : {
      bacMinor: bacProject,
      pvMinor: pvProject,
      evMinor: evProject,
      acMinor: null,
      acKnown: false,
      ac: null,
      actualCost: null,
      svMinor: (evProject != null && pvProject != null) ? evProject - pvProject : null,
      sv: (evProject != null && pvProject != null) ? evProject - pvProject : null,
      spi: (evProject != null && pvProject != null && pvProject !== 0) ? round2(evProject / pvProject) : null,
      cvMinor: null, cv: null, cpi: null, eacMinor: null, eac: null, etcMinor: null, etc: null, vacMinor: null, vac: null, tcpi: null,
      withheld: ["cv","cpi","eac","etc","vac","tcpi","acMinor","ac","actualCost"],
      withheldReason: "Actual cost is contractor-private and not exposed to this role.",
    };

    // Redact leaf rows for non-internal
    const redactedLeafRows = qtyLeafRows.map(r => {
      const copy: any = { ...r };
      if (!internal) {
        copy.plannedRateMinor = null;
        copy.plannedAmountMinor = null;
        copy.acMinor = null;
        if (copy.metrics) {
          copy.metrics = {
            ...copy.metrics,
            cv: null, cvMinor: null, cpi: null, eac: null, eacMinor: null, etc: null, etcMinor: null, vac: null, vacMinor: null, tcpi: null,
            acDependentWithheld: true,
          };
        }
      }
      return copy;
    });

    const redactedWbsRows = wbsRows.map(r => {
      const copy: any = { ...r };
      if (!internal) {
        copy.acMinor = null;
        if (copy.metrics) {
          copy.metrics = {
            ...copy.metrics,
            cv: null, cvMinor: null, cpi: null, eac: null, eacMinor: null, etc: null, etcMinor: null, vac: null, vacMinor: null, tcpi: null,
            acDependentWithheld: true,
          };
        }
      }
      return copy;
    });

    return {
      projectId,
      projectName: (project as any).name,
      programmeId: programme.id,
      baseline: {
        id: baseline.id,
        name: snapshot?.metadata?.name || "Baseline",
        createdAt: baseline.createdAt,
        approvalReference: snapshot?.metadata?.approvalReference ?? programme.currentApprovedBaselineId ?? null,
        programmeRevision: snapshot?.metadata?.programmeRevision ?? baseline.revisionId ?? null,
        status: snapshot?.metadata?.status ?? "CAPTURED",
        isCurrentApproved: programme.currentApprovedBaselineId === baseline.id,
      },
      asOf: asOf.toISOString(),
      currency: "minor",
      basis: "CERTIFIED_QUANTITY",
      budget: { bacMinor: bacProject, source: "BoQ-Activity-Link + BoqItem rates", note: "BAC derived from approved BoQ activity allocations and rates" },
      actualCost: internal ? { acMinor: acProject, reliable: costs.reliable, source: "ProjectExpense:ACTIVE", note: costs.note } : { acMinor: null, reliable: false, source: "REDACTED", note: "Actual cost is withheld for this role." },
      project: clientSafeProject,
      quantity: {
        project: {
          plannedQuantity: plannedQtyProject,
          certifiedQuantity: certifiedQtyProject,
          quantityProgress: qtyProgressProject,
          overAllocated: qtyLeafRows.some(r => r.overAllocated),
        },
      },
      wbs: redactedWbsRows,
      activities: redactedLeafRows,
      timePhased,
      forecast: {
        assumptions: EVM_FORECAST_ASSUMPTIONS,
        available: internal ? Boolean(projectMetrics) : false,
        note: internal
          ? (projectMetrics ? "Forecast metrics are CPI-based and computed from authorized PV/EV/AC/BAC values." : "Forecast unavailable due to incomplete PV/EV/BAC/AC inputs.")
          : "Forecast metrics depending on actual cost are withheld for this role.",
      },
      privacy,
      disclaimers: [
        "PV, EV and AC are distinct. Certified quantity progress does not imply contractual completion or payment approval.",
        "Summary/WBS values aggregate leaf activities only to prevent double counting.",
        "Historical baseline comparisons must select the relevant baseline snapshot; snapshots are preserved as captured.",
        costs.note,
        "Quantity progress capped at 100%; over-allocation flagged where certified > planned.",
      ],
      dataQuality: {
        programmeAvailable: true,
        baselineAvailable: true,
        executionAvailable: allLeafRows.some(r => r.basis === "PERCENT_COMPLETE"),
        progressUpdatesAvailable: allLeafRows.some(r => r.basis === "PERCENT_COMPLETE"),
        actualCostReliable: internal ? costs.reliable : null,
        bacAvailable: bacProject != null,
        limitations: [
          bacProject == null ? "BAC unavailable; PV/EV/CPI/EAC-based metrics are incomplete." : null,
          "Activity-level AC attribution depends on BoQ item tagging in ProjectExpense records.",
          "Historical EV time-phasing uses point-in-time certified quantities; granular daily reconstruction requires per-date queries.",
        ].filter(Boolean),
      },
    };
  },

  async listBaselines(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    const programme: any = await prisma.projectProgramme.findUnique({
      where: { projectId },
      include: { ProgrammeBaseline: { orderBy: { createdAt: "desc" }, select: { id: true, createdAt: true, revisionId: true, snapshot: true } } },
    });
    if (!programme) return { projectId, baselines: [], currentApprovedBaselineId: null };
    return {
      projectId,
      programmeId: programme.id,
      currentApprovedBaselineId: programme.currentApprovedBaselineId || null,
      baselines: (programme.ProgrammeBaseline || []).map((b: any) => ({
        id: b.id,
        createdAt: b.createdAt,
        revisionId: b.revisionId ?? null,
        name: b.snapshot?.metadata?.name || "Baseline",
        status: b.snapshot?.metadata?.status || "CAPTURED",
        approvalReference: b.snapshot?.metadata?.approvalReference ?? null,
      })),
    };
  },

  unavailableResponse(args: { project: any; actor: PublicUser; internal: boolean; reason: string; asOf: Date; programme?: any }) {
    return {
      projectId: args.project.id,
      projectName: args.project.name,
      programmeId: args.programme?.id ?? null,
      baseline: null,
      asOf: args.asOf.toISOString(),
      currency: "minor",
      project: null,
      wbs: [],
      activities: [],
      timePhased: [],
      trends: { ev: [], pv: [], ac: [] },
      forecast: { assumptions: EVM_FORECAST_ASSUMPTIONS, available: false, note: args.reason },
      privacy: { internal: args.internal, role: args.actor.role, exposesActualCost: false, exposesCostBreakdown: false },
      disclaimers: [args.reason, "No values are fabricated when required programme/baseline/cost data is unavailable."],
      dataQuality: { programmeAvailable: Boolean(args.programme), baselineAvailable: false, limitations: [args.reason] },
      unavailable: true,
      reason: args.reason,
    };
  },
};
