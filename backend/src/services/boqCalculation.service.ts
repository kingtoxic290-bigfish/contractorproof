import { Decimal } from "@prisma/client/runtime/library";

function toDecimal(v: unknown): Decimal {
  if (v === null || v === undefined || v === "") return new Decimal(0);
  if (v instanceof Decimal) return v;
  if (typeof v === "number") {
    if (!Number.isFinite(v)) return new Decimal(0);
    return new Decimal(v.toString());
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (s === "") return new Decimal(0);
    try {
      return new Decimal(s);
    } catch {
      return new Decimal(0);
    }
  }
  return new Decimal(0);
}

function toMinorFromDecimal(d: Decimal): number {
  const scaled = d.mul(100);
  const rounded = scaled.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return Number(rounded.toString());
}

export type BoqItemInput = {
  quantity?: unknown;
  rateMinor?: unknown;
  rate?: unknown;
  itemType?: string;
};

export type BoqCalculationResult = {
  items: Array<{
    quantity: Decimal;
    rateMinor: number;
    amountMinor: number;
  }>;
  sectionSubtotals: Record<string, number>;
  subtotalMinor: number;
  preliminariesMinor: number;
  provisionalSumsMinor: number;
  primeCostMinor: number;
  contingencyMinor: number;
  adjustmentsMinor: number;
  vatMinor: number;
  totalMinor: number;
};

export class BoqCalculationService {
  calculateItem(item: BoqItemInput, itemType?: string): { quantity: Decimal; rateMinor: number; amountMinor: number } {
    const qty = toDecimal(item.quantity);
    let rateMinor = 0;
    if (typeof item.rateMinor === "number" && Number.isFinite(item.rateMinor)) {
      rateMinor = Math.round(item.rateMinor);
    } else if (item.rateMinor !== undefined && item.rateMinor !== null && (item.rateMinor as any) !== "") {
      const rn = Number(item.rateMinor);
      if (Number.isFinite(rn)) rateMinor = Math.round(rn);
    } else if (typeof item.rate === "number" && Number.isFinite(item.rate)) {
      rateMinor = Math.round(item.rate * 100);
    } else if (typeof item.rate === "string") {
      const rd = toDecimal(item.rate);
      rateMinor = toMinorFromDecimal(rd);
    }
    const amountMinor = Math.round(Number(qty.toString()) * rateMinor);
    return { quantity: qty, rateMinor, amountMinor };
  }

  calculate(items: Array<BoqItemInput & { sectionId?: string | null; section?: string | null; itemType?: string; sortOrder?: number }>, adjustments: Array<{ amountMinor?: number; isPercentage?: boolean; percentage?: unknown; type?: string }> = []): BoqCalculationResult {
    let subtotalMinor = 0;
    let preliminariesMinor = 0;
    let provisionalSumsMinor = 0;
    let primeCostMinor = 0;
    let contingencyMinor = 0;
    const sectionSubtotals: Record<string, number> = {};
    const calculatedItems = items.map((item) => {
      const itemType = item.itemType || "MEASURED";
      const calc = this.calculateItem(item, itemType);
      const amt = calc.amountMinor;
      subtotalMinor += amt;
      if (itemType === "PRELIMINARY") preliminariesMinor += amt;
      if (itemType === "PROVISIONAL_SUM") provisionalSumsMinor += amt;
      if (itemType === "PRIME_COST") primeCostMinor += amt;
      if (itemType === "CONTINGENCY") contingencyMinor += amt;
      const key = item.sectionId || item.section || "__none__";
      sectionSubtotals[key] = (sectionSubtotals[key] || 0) + amt;
      return calc;
    });

    let adjustmentsMinor = 0;
    for (const adj of adjustments) {
      if (adj.isPercentage && adj.percentage !== undefined && adj.percentage !== null && (adj.percentage as any) !== "") {
        const pct = toDecimal(adj.percentage);
        const base = new Decimal(subtotalMinor);
        const amt = base.mul(pct).div(100);
        adjustmentsMinor += Number(amt.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString());
      } else if (typeof adj.amountMinor === "number" && Number.isFinite(adj.amountMinor)) {
        adjustmentsMinor += Math.round(adj.amountMinor);
      } else if (adj.amountMinor !== undefined && adj.amountMinor !== null && (adj.amountMinor as any) !== "") {
        const an = Number(adj.amountMinor);
        if (Number.isFinite(an)) adjustmentsMinor += Math.round(an);
      }
    }

    const vatMinor = 0;
    const totalMinor = subtotalMinor + adjustmentsMinor + vatMinor;
    return {
      items: calculatedItems,
      sectionSubtotals,
      subtotalMinor,
      preliminariesMinor,
      provisionalSumsMinor,
      primeCostMinor,
      contingencyMinor,
      adjustmentsMinor,
      vatMinor,
      totalMinor,
    };
  }
}

export const boqCalculationService = new BoqCalculationService();
