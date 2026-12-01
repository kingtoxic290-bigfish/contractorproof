import { describe, it, expect } from 'vitest';
import { calculateEvm } from '../src/services/evm.service';

describe('EVM formulas', () => {
  it('basic', () => {
    const r = calculateEvm({ plannedValue: 100, earnedValue: 80, actualCost: 90, budgetAtCompletion: 200 });
    expect(r.sv).toBe(-20);
    expect(r.cv).toBe(-10);
    expect(r.spi).toBe(0.8);
    expect(r.cpi).toBeCloseTo(0.8889, 4);
  });
  it('zero denominators', () => {
    const r = calculateEvm({ plannedValue: 0, earnedValue: 0, actualCost: 0, budgetAtCompletion: 100 });
    expect(r.spi).toBeNull();
    expect(r.cpi).toBeNull();
    expect(r.tcpi).toBe(1);
  });
});

import { aggregateEvm } from '../src/services/evm.service';

describe('EVM aggregation', () => {
  it('sums without double counting', () => {
    const r = aggregateEvm([
      { plannedValue: 10, earnedValue: 5, actualCost: 6, budgetAtCompletion: 20 },
      { plannedValue: 20, earnedValue: 15, actualCost: 18, budgetAtCompletion: 30 },
    ]);
    expect(r.pv).toBe(30);
    expect(r.ev).toBe(20);
    expect(r.ac).toBe(24);
  });
});
