import { describe, expect, it } from "vitest";
import { boqCalculationService } from "../src/services/boqCalculation.service";

describe("BOQ calculation engine", () => {
  it("calculates item amounts from quantity and rate", () => {
    const res = boqCalculationService.calculate([
      { description: "Excavation", unit: "m3", quantity: 10, rateMinor: 50000, itemType: "MEASURED" },
    ]);
    expect(res.items[0].amountMinor).toBe(500000);
    expect(res.subtotalMinor).toBe(500000);
    expect(res.totalMinor).toBe(500000);
  });

  it("handles decimal quantities", () => {
    const res = boqCalculationService.calculate([
      { description: "Plaster", unit: "m2", quantity: 12.5, rateMinor: 10000 },
    ]);
    expect(res.items[0].amountMinor).toBe(125000);
  });

  it("calculates section subtotals", () => {
    const res = boqCalculationService.calculate([
      { description: "A", unit: "m", quantity: 2, rateMinor: 1000, sectionId: "s1" },
      { description: "B", unit: "m", quantity: 3, rateMinor: 1000, sectionId: "s1" },
      { description: "C", unit: "m", quantity: 1, rateMinor: 2000, sectionId: "s2" },
    ]);
    expect(res.sectionSubtotals["s1"]).toBe(5000);
    expect(res.sectionSubtotals["s2"]).toBe(2000);
  });

  it("handles preliminaries, provisional sums, prime cost, contingencies", () => {
    const res = boqCalculationService.calculate([
      { description: "Prelim", unit: "ls", quantity: 1, rateMinor: 10000, itemType: "PRELIMINARY" },
      { description: "Provisional", unit: "ls", quantity: 1, rateMinor: 20000, itemType: "PROVISIONAL_SUM" },
      { description: "PC", unit: "ls", quantity: 1, rateMinor: 30000, itemType: "PRIME_COST" },
      { description: "Contingency", unit: "ls", quantity: 1, rateMinor: 5000, itemType: "CONTINGENCY" },
    ]);
    expect(res.preliminariesMinor).toBe(10000);
    expect(res.provisionalSumsMinor).toBe(20000);
    expect(res.primeCostMinor).toBe(30000);
    expect(res.contingencyMinor).toBe(5000);
  });

  it("handles fixed adjustments", () => {
    const res = boqCalculationService.calculate([
      { description: "Work", unit: "m", quantity: 10, rateMinor: 1000 },
    ], [
      { amountMinor: 5000, type: "ADDITION" },
    ]);
    expect(res.adjustmentsMinor).toBe(5000);
    expect(res.totalMinor).toBe(15000);
  });

  it("handles percentage adjustments", () => {
    const res = boqCalculationService.calculate([
      { description: "Work", unit: "m", quantity: 10, rateMinor: 1000 },
    ], [
      { isPercentage: true, percentage: 10, type: "ADDITION" },
    ]);
    expect(res.adjustmentsMinor).toBe(1000);
    expect(res.totalMinor).toBe(11000);
  });

  it("handles empty sections", () => {
    const res = boqCalculationService.calculate([]);
    expect(res.subtotalMinor).toBe(0);
    expect(res.totalMinor).toBe(0);
  });

  it("rounds correctly", () => {
    const res = boqCalculationService.calculate([
      { description: "X", unit: "m", quantity: 1, rateMinor: 333 },
    ]);
    expect(res.items[0].amountMinor).toBe(333);
  });
});
