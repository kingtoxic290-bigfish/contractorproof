/**
 * Phase 5 EVM core formulas — PRESERVED implementation.
 * Existing exports (`EvmInputs`, `EvmResult`, `aggregateEvm`, `calculateEvm`) remain
 * backward-compatible and must not change behavior relied upon by existing tests/callers.
 */
export type EvmInputs = {
  plannedValue: number;
  earnedValue: number;
  actualCost: number;
  budgetAtCompletion: number;
};

export type EvmResult = {
  pv: number;
  ev: number;
  ac: number;
  sv: number;
  cv: number;
  spi: number | null;
  cpi: number | null;
  eac: number;
  etc: number;
  vac: number;
  tcpi: number | null;
};

export type EvmForecastAssumptions = {
  method: 'CPI';
  eacFormula: 'BAC / CPI when CPI > 0; otherwise BAC (insufficient reliable actual-cost performance)';
  etcFormula: 'EAC - AC';
  vacFormula: 'BAC - EAC';
  tcpiFormula: '(BAC - EV) / (BAC - AC) when (BAC - AC) != 0; otherwise null';
  notes: string[];
};

export const EVM_FORECAST_ASSUMPTIONS: EvmForecastAssumptions = {
  method: 'CPI',
  eacFormula: 'BAC / CPI when CPI > 0; otherwise BAC (insufficient reliable actual-cost performance)',
  etcFormula: 'EAC - AC',
  vacFormula: 'BAC - EAC',
  tcpiFormula: '(BAC - EV) / (BAC - AC) when (BAC - AC) != 0; otherwise null',
  notes: [
    'EAC uses a CPI-based forecast (typical performance) only when reliable AC > 0 produces a valid CPI; incomplete actual-cost data never causes invented costs and falls back to BAC with explicit flags in integrated outputs.',
    'ETC is derived from EAC and AC (ETC = EAC - AC).',
    'VAC is derived from BAC and EAC (VAC = BAC - EAC).',
    'TCPI is computed to BAC using (BAC - EV)/(BAC - AC) when the denominator is non-zero; null indicates an undefined target under current conditions.',
  ],
};

export function aggregateEvm(inputs: EvmInputs[]): EvmResult {
  const sum = (k: keyof EvmInputs) => inputs.reduce((a, b) => a + (b[k] ?? 0), 0);
  return calculateEvm({
    plannedValue: sum('plannedValue'),
    earnedValue: sum('earnedValue'),
    actualCost: sum('actualCost'),
    budgetAtCompletion: sum('budgetAtCompletion'),
  });
}

export function calculateEvm(input: EvmInputs): EvmResult {
  const pv = input.plannedValue;
  const ev = input.earnedValue;
  const ac = input.actualCost;
  const bac = input.budgetAtCompletion;
  const sv = ev - pv;
  const cv = ev - ac;
  const spi = pv === 0 ? null : ev / pv;
  const cpi = ac === 0 ? null : ev / ac;
  let eac: number;
  if (cpi === null || cpi === 0) eac = bac;
  else eac = bac / cpi;
  const etc = eac - ac;
  const vac = bac - eac;
  const denomTcpi = bac - ac;
  const tcpi = denomTcpi === 0 ? null : (bac - ev) / denomTcpi;
  return { pv, ev, ac, sv, cv, spi, cpi, eac, etc, vac, tcpi };
}

export type EvmSafeResult =
  | (EvmResult & { complete: true; missing: string[] })
  | { complete: false; missing: string[]; pv: number | null; ev: number | null; ac: number | null; sv: null; cv: null; spi: null; cpi: null; eac: null; etc: null; vac: null; tcpi: null };

/** Safe null-returning calculator for incomplete integrated data (never invents values). */
export function calculateEvmSafe(input: Partial<EvmInputs> | null | undefined): EvmSafeResult {
  const missing: string[] = [];
  const num = (v: any, name: string): number | null => {
    if (v === null || v === undefined || v === '' || !Number.isFinite(Number(v))) { missing.push(name); return null; }
    return Number(v);
  };
  const pv = num(input?.plannedValue, 'plannedValue');
  const ev = num(input?.earnedValue, 'earnedValue');
  const ac = num(input?.actualCost, 'actualCost');
  const bac = num(input?.budgetAtCompletion, 'budgetAtCompletion');
  if (pv === null || ev === null || ac === null || bac === null) {
    return { complete: false, missing, pv, ev, ac, sv: null, cv: null, spi: null, cpi: null, eac: null, etc: null, vac: null, tcpi: null };
  }
  return { ...calculateEvm({ plannedValue: pv, earnedValue: ev, actualCost: ac, budgetAtCompletion: bac }), complete: true, missing: [] };
}
