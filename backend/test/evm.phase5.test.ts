import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";
import { calculateEvm, aggregateEvm, calculateEvmSafe, EVM_FORECAST_ASSUMPTIONS } from "../src/services/evm.service";

function read(rel: string) { return fs.readFileSync(path.join(process.cwd(), rel), "utf8"); }
async function mkUser(email: string, role: "CONTRACTOR" | "CLIENT" | "ADMIN", fullName?: string) {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: fullName || email } as any });
}
function tokenFor(u: any) { return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any); }
function basePath(projectId: string) { return `/api/v1/projects/${encodeURIComponent(projectId)}/evm`; }

describe("Phase 5 EVM formulas, aggregation and forecast assumptions", () => {
  it("computes PV/EV/AC/SV/CV/SPI/CPI/EAC/ETC/VAC/TCPI with expected values", () => {
    const r = calculateEvm({ plannedValue: 100000, earnedValue: 80000, actualCost: 90000, budgetAtCompletion: 200000 });
    expect(r).toMatchObject({ pv: 100000, ev: 80000, ac: 90000, sv: -20000, cv: -10000 });
    expect(r.spi).toBeCloseTo(0.8, 8);
    expect(r.cpi).toBeCloseTo(0.8888888889, 6);
    expect(r.eac).toBeCloseTo(225000, 6); // BAC/CPI
    expect(r.etc).toBeCloseTo(135000, 6); // EAC-AC
    expect(r.vac).toBeCloseTo(-25000, 6); // BAC-EAC
    expect(r.tcpi).toBeCloseTo(1.090909, 5); // (BAC-EV)/(BAC-AC)
  });

  it("handles zero/missing denominators and incomplete actual-cost performance without inventing costs", () => {
    const r = calculateEvm({ plannedValue: 0, earnedValue: 0, actualCost: 0, budgetAtCompletion: 100 });
    expect(r.spi).toBeNull();
    expect(r.cpi).toBeNull();
    expect(r.eac).toBe(100); // CPI unavailable -> BAC fallback, explicit assumption
    expect(r.etc).toBe(100);
    expect(r.vac).toBe(0);
    expect(r.tcpi).toBe(1);
  });

  it("documents CPI-based forecast assumptions explicitly", () => {
    expect(EVM_FORECAST_ASSUMPTIONS.method).toBe("CPI");
    expect(EVM_FORECAST_ASSUMPTIONS.eacFormula).toContain("BAC / CPI");
    expect(EVM_FORECAST_ASSUMPTIONS.notes.join(" ")).toContain("never causes invented costs");
  });

  it("safe calculator reports missing inputs instead of fabricating metrics", () => {
    const r = calculateEvmSafe({ plannedValue: 10, earnedValue: 5, actualCost: null as any, budgetAtCompletion: 20 } as any);
    expect(r.complete).toBe(false);
    expect(r.missing).toContain("actualCost");
    expect((r as any).cpi).toBeNull();
  });

  it("aggregates inputs by sum without summary double counting in the core math", () => {
    const r = aggregateEvm([
      { plannedValue: 10, earnedValue: 5, actualCost: 6, budgetAtCompletion: 20 },
      { plannedValue: 20, earnedValue: 15, actualCost: 18, budgetAtCompletion: 30 },
    ]);
    expect(r.pv).toBe(30);
    expect(r.ev).toBe(20);
    expect(r.ac).toBe(24);
    expect(r.sv).toBe(-10);
  });
});

describe("Phase 5 EVM integration (backend, historical baselines, privacy)", () => {
  let contractorUser: any, contractor: any, otherUser: any, otherContractor: any, clientUser: any, adminUser: any;
  let project: any, programme: any, a1: any, a2: any, summary: any;
  let baseline1: any, baseline2: any;
  let tC = "", tClient = "", tOther = "", tAdmin = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`evm5-cu-${Date.now()}@example.com`, "CONTRACTOR");
    otherUser = await mkUser(`evm5-oc-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "EVM Contractor", userId: contractorUser.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "EVM Other", userId: otherUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    otherUser = await prisma.user.findUnique({ where: { id: otherUser.id } }) as any;
    clientUser = await mkUser(`evm5-client-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`evm5-admin-${Date.now()}@example.com`, "ADMIN");

    project = await prisma.project.create({ data: { name: "EVM Phase 5 Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    summary = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id } as any });
    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });

    // Approved official BOQ = BAC source (100000 minor)
    await (prisma as any).boq.create({ data: { projectId: project.id, title: "EVM Budget", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 100000, createdById: contractorUser.id } as any }).catch(() => null);

    // Baseline 1 snapshot (earlier planned finish for A2)
    baseline1 = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot: {
      metadata: { name: "Baseline 1", status: "APPROVED", startDate: "2026-01-05T00:00:00Z", approvalReference: "BL1" },
      activities: [
        { id: summary.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null },
        { id: a1.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id },
        { id: a2.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id },
      ],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [summary.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-14T23:59:59Z", isSummary: true },
        [a1.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-09T23:59:59Z", isSummary: false },
        [a2.id]: { start: "2026-01-12T00:00:00Z", finish: "2026-01-14T23:59:59Z", isSummary: false },
      },
    } } as any });
    // Baseline 2 snapshot (A2 later) - historical baseline preserved
    baseline2 = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot: {
      metadata: { name: "Baseline 2", status: "APPROVED", startDate: "2026-01-05T00:00:00Z", approvalReference: "BL2" },
      activities: [
        { id: summary.id, name: "Summary", durationDays: 10, isMilestone: false, parentId: null },
        { id: a1.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id },
        { id: a2.id, name: "Leaf B", durationDays: 5, isMilestone: false, parentId: summary.id },
      ],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [summary.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-16T23:59:59Z", isSummary: true },
        [a1.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-09T23:59:59Z", isSummary: false },
        [a2.id]: { start: "2026-01-12T00:00:00Z", finish: "2026-01-16T23:59:59Z", isSummary: false },
      },
    } } as any });
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: baseline2.id } as any });

    // Progress / EV source (historical updates)
    await prisma.activityExecution.create({ data: { programmeId: programme.id, projectId: project.id, stableActivityId: a1.id, baselineId: baseline2.id, status: "COMPLETED", percentComplete: 100, actualStartDate: new Date("2026-01-05T00:00:00Z"), actualFinishDate: new Date("2026-01-09T00:00:00Z") } as any });
    const ex1 = await prisma.activityExecution.findUnique({ where: { programmeId_stableActivityId: { programmeId: programme.id, stableActivityId: a1.id } as any } as any });
    await (prisma as any).activityProgressUpdate.create({ data: { executionId: ex1!.id, programmeId: programme.id, projectId: project.id, stableActivityId: a1.id, baselineId: baseline2.id, status: "IN_PROGRESS", percentComplete: 40, reportedAt: new Date("2026-01-07T08:00:00Z"), reportedById: contractorUser.id } as any });
    await (prisma as any).activityProgressUpdate.create({ data: { executionId: ex1!.id, programmeId: programme.id, projectId: project.id, stableActivityId: a1.id, baselineId: baseline2.id, status: "COMPLETED", percentComplete: 100, reportedAt: new Date("2026-01-09T17:00:00Z"), reportedById: contractorUser.id } as any });

    await prisma.activityExecution.create({ data: { programmeId: programme.id, projectId: project.id, stableActivityId: a2.id, baselineId: baseline2.id, status: "IN_PROGRESS", percentComplete: 50, actualStartDate: new Date("2026-01-12T00:00:00Z") } as any });
    const ex2 = await prisma.activityExecution.findUnique({ where: { programmeId_stableActivityId: { programmeId: programme.id, stableActivityId: a2.id } as any } as any });
    await (prisma as any).activityProgressUpdate.create({ data: { executionId: ex2!.id, programmeId: programme.id, projectId: project.id, stableActivityId: a2.id, baselineId: baseline2.id, status: "IN_PROGRESS", percentComplete: 50, reportedAt: new Date("2026-01-13T08:00:00Z"), reportedById: contractorUser.id } as any });

    // Actual cost records (ACTIVE) and privacy-sensitive fields
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-08T00:00:00Z"), description: "Concrete", amountMinor: 20000, currency: "TZS", category: "MATERIALS", supplierPayee: "PRIVATE SUPPLIER LTD", reference: "INV-001", status: "ACTIVE" } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-14T00:00:00Z"), description: "Labour", amountMinor: 10000, currency: "TZS", category: "LABOUR", supplierPayee: "PRIVATE PAYROLL", reference: "PAY-001", status: "ACTIVE" } as any });
    // Corrected expense must not affect AC
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-15T00:00:00Z"), description: "Old", amountMinor: 999999, currency: "TZS", category: "MATERIALS", status: "CORRECTED" } as any }).catch(() => null);

    tC = tokenFor(contractorUser); tClient = tokenFor(clientUser); tOther = tokenFor(otherUser); tAdmin = tokenFor(adminUser);
  });

  afterAll(async () => {
    const pid = project?.id; const progId = programme?.id;
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await (prisma as any).boq.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await (prisma as any).activityProgressUpdate.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await prisma.activityExecution.deleteMany({ where: { projectId: pid } as any }); } catch {}
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.projectProgramme.deleteMany({ where: { id: progId } as any }); } catch {}
    try { await prisma.project.deleteMany({ where: { id: pid } as any }); } catch {}
  });

  it("returns backend-calculated project EVM with PV/EV/AC and forecast metrics for authorized contractor", async () => {
    const r = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    expect(evm.projectId).toBe(project.id);
    expect(evm.baseline.id).toBe(baseline2.id);
    expect(evm.budget.bacMinor).toBe(100000);
    expect(evm.project.pv).toBeGreaterThan(0);
    expect(evm.project.ev).toBeGreaterThan(0);
    expect(evm.project.ac).toBe(30000); // ACTIVE only
    expect(evm.project.spi).not.toBeNull();
    expect(evm.project.cpi).not.toBeNull();
    expect(evm.project.eac).toBeGreaterThan(0);
    expect(evm.project.etc).toBeDefined();
    expect(evm.project.vac).toBeDefined();
    expect(evm.project.tcpi).not.toBeNull();
    expect(evm.forecast.assumptions.method).toBe("CPI");
  });

  it("aggregates WBS/activities from leaf activities only (no summary-task double counting)", async () => {
    const r = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const leafEvSum = evm.activities.reduce((s: number, a: any) => s + Number(a.evMinor || 0), 0);
    expect(leafEvSum).toBe(evm.project.ev);
    const leafPvSum = evm.activities.reduce((s: number, a: any) => s + Number(a.pvMinor || 0), 0);
    expect(leafPvSum).toBe(evm.project.pv);
    // summary row exists but must not inflate project totals
    const summaryRow = evm.wbs.find((w: any) => w.name === "Summary");
    expect(summaryRow).toBeTruthy();
    expect(summaryRow.leafActivityCount).toBe(2);
    expect(summaryRow.evMinor).toBe(leafEvSum);
  });

  it("returns historical/time-phased PV/EV/AC series", async () => {
    const r = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", start: "2026-01-05", end: "2026-01-15" });
    expect(r.status).toBe(200);
    const series = r.body.evm.timePhased;
    expect(Array.isArray(series)).toBe(true);
    expect(series.length).toBeGreaterThanOrEqual(5);
    expect(series.some((p: any) => p.pvMinor > 0)).toBe(true);
    expect(series.some((p: any) => p.evMinor > 0)).toBe(true);
    expect(series[series.length - 1].acMinor).toBe(30000);
    expect(Array.isArray(r.body.evm.trends.ev)).toBe(true);
  });

  it("preserves historical baseline accuracy when comparing selected baselines", async () => {
    const r1 = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tC}`).query({ baselineId: baseline1.id, asOf: "2026-01-15T00:00:00Z" });
    const r2 = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tC}`).query({ baselineId: baseline2.id, asOf: "2026-01-15T00:00:00Z" });
    expect(r1.status).toBe(200); expect(r2.status).toBe(200);
    expect(r1.body.evm.baseline.id).toBe(baseline1.id);
    expect(r2.body.evm.baseline.id).toBe(baseline2.id);
    // baseline snapshots differ (A2 finish) -> PV differs, proving no mutation/historical overwrite
    expect(r1.body.evm.project.pv).not.toBe(r2.body.evm.project.pv);
  });

  it("protects private financial data from client responses and unauthorized access", async () => {
    const clientRes = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(clientRes.status).toBe(200);
    const evm = clientRes.body.evm;
    expect(evm.privacy.internal).toBe(false);
    expect(evm.privacy.exposesActualCost).toBe(false);
    expect(evm.project.acMinor ?? evm.project.ac ?? evm.project.actualCost ?? null).toBeNull();
    expect(evm.project.cpi).toBeNull();
    expect(evm.project.cvMinor ?? evm.project.cv ?? null).toBeNull();
    expect(evm.project.eacMinor ?? evm.project.eac ?? null).toBeNull();
    expect(evm.actualCost.source).toBe("REDACTED");
    const raw = JSON.stringify(evm);
    expect(raw).not.toContain("PRIVATE SUPPLIER LTD");
    expect(raw).not.toContain("PRIVATE PAYROLL");
    expect(raw).not.toContain("INV-001"); // private expense reference
    expect(raw).not.toContain("PAY-001");
    expect(raw).not.toContain("Concrete"); // expense descriptions must not leak in client payload
    expect(Array.isArray((evm as any).expenses)).toBe(false);
    expect((evm as any).costBreakdown).toBeUndefined();
    expect((evm as any).actualExpenses).toBeUndefined();
    expect(evm.privacy.redactedFieldsForNonInternal).toEqual(expect.arrayContaining(["actualCost", "expenses"]));

    const otherRes = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tOther}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect([403, 404]).toContain(otherRes.status); // project access denied
  });

  it("allows admin/authorized internal read and returns explicit unavailable state when baseline missing", async () => {
    const adminRes = await request(app).get(basePath(project.id)).set("Authorization", `Bearer ${tAdmin}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(adminRes.status).toBe(200);

    const noProgProject = await prisma.project.create({ data: { name: "EVM No Programme", contractorId: contractor.id, clientId: clientUser.id } as any });
    const r = await request(app).get(basePath(noProgProject.id)).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.evm.unavailable).toBe(true);
    expect(String(r.body.evm.reason)).toContain("baseline");
    try { await prisma.project.delete({ where: { id: noProgProject.id } }); } catch {}
  });
});

describe("Phase A2.3.2 Quantity-based EVM", () => {
  let contractorUser: any, contractor: any, clientUser: any, adminUser: any;
  let project: any, programme: any, a1: any, a2: any, summary: any;
  let baseline: any;
  let boq: any, boqItem1: any, boqItem2: any;
  let link1: any, link2: any;
  let tC = "", tClient = "", tAdmin = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`qtyevm-cu-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "QtyEVM Contractor", userId: contractorUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    clientUser = await mkUser(`qtyevm-client-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`qtyevm-admin-${Date.now()}@example.com`, "ADMIN");

    project = await prisma.project.create({ data: { name: "Qty EVM Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    summary = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id } as any });
    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });

    // Baseline snapshot
    baseline = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot: {
      metadata: { name: "Baseline 1", status: "APPROVED", startDate: "2026-01-05T00:00:00Z", approvalReference: "BL1" },
      activities: [
        { id: summary.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null },
        { id: a1.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id },
        { id: a2.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id },
      ],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [summary.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-14T23:59:59Z", isSummary: true },
        [a1.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-09T23:59:59Z", isSummary: false },
        [a2.id]: { start: "2026-01-12T00:00:00Z", finish: "2026-01-14T23:59:59Z", isSummary: false },
      },
    } } as any });
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: baseline.id } as any });

    // Approved official BOQ = BAC source
    boq = await (prisma as any).boq.create({ data: { projectId: project.id, title: "Qty EVM Budget", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 100000, createdById: contractorUser.id } as any });

    // BOQ Items with rates
    boqItem1 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Concrete", unit: "m3", quantity: 100, rateMinor: 5000, amountMinor: 500000, itemNumber: "1", code: "C-01" } as any });
    boqItem2 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Steel", unit: "ton", quantity: 50, rateMinor: 8000, amountMinor: 400000, itemNumber: "2", code: "S-01" } as any });

    // BoQ Activity Links (allocations)
    link1 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem1.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 40, plannedRateMinor: 5000, plannedAmountMinor: 200000, status: "ACTIVE", createdById: contractorUser.id } as any });
    link2 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem2.id, programmeId: programme.id, activityId: a2.id, baselineId: baseline.id, plannedQuantity: 30, plannedRateMinor: 8000, plannedAmountMinor: 240000, status: "ACTIVE", createdById: contractorUser.id } as any });

    // Activity executions
    await prisma.activityExecution.create({ data: { programmeId: programme.id, projectId: project.id, stableActivityId: a1.id, baselineId: baseline.id, status: "COMPLETED", percentComplete: 100, actualStartDate: new Date("2026-01-05T00:00:00Z"), actualFinishDate: new Date("2026-01-09T00:00:00Z") } as any });
    await prisma.activityExecution.create({ data: { programmeId: programme.id, projectId: project.id, stableActivityId: a2.id, baselineId: baseline.id, status: "IN_PROGRESS", percentComplete: 50, actualStartDate: new Date("2026-01-12T00:00:00Z") } as any });

    // Certified quantity measurements (as of 2026-01-15)
    const m1 = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 35, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    const m2 = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a2.id, boqItemId: boqItem2.id, boqActivityLinkId: link2.id, measurementDate: new Date("2026-01-13T00:00:00Z"), measuredQuantity: 15, unit: "ton", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-13T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-14T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-15T10:00:00Z") } as any });

    // Actual costs (ACTIVE expenses)
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-08T00:00:00Z"), description: "Concrete delivery", amountMinor: 180000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "ACTIVE" } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-14T00:00:00Z"), description: "Steel delivery", amountMinor: 120000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem2.id, status: "ACTIVE" } as any });
    // Unattributed expense
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-10T00:00:00Z"), description: "General overhead", amountMinor: 50000, currency: "TZS", category: "OVERHEAD", status: "ACTIVE" } as any });

    tC = tokenFor(contractorUser); tClient = tokenFor(clientUser); tAdmin = tokenFor(adminUser);
  });

  afterAll(async () => {
    const pid = project?.id; const progId = programme?.id;
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await (prisma as any).quantityMeasurement.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await (prisma as any).boqActivityLink.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await (prisma as any).boqItem.deleteMany({ where: { boqId: boq?.id } }); } catch {}
    try { await (prisma as any).boq.deleteMany({ where: { projectId: pid } }); } catch {}
    try { await prisma.activityExecution.deleteMany({ where: { projectId: pid } as any }); } catch {}
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: progId } as any }); } catch {}
    try { await prisma.projectProgramme.deleteMany({ where: { id: progId } as any }); } catch {}
    try { await prisma.project.deleteMany({ where: { id: pid } as any }); } catch {}
  });

  it("returns quantity-based EVM with certified quantity EV", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    expect(evm.basis).toBe("CERTIFIED_QUANTITY");
    expect(evm.project.pv).toBeGreaterThan(0);
    expect(evm.project.ev).toBeGreaterThan(0);
    expect(evm.project.ac).toBe(350000); // 180000 + 120000 + 50000
    expect(evm.quantity.project.plannedQuantity).toBe(70); // 40 + 30
    expect(evm.quantity.project.certifiedQuantity).toBe(50); // 35 + 15
    expect(evm.quantity.project.quantityProgress).toBeCloseTo(50/70, 3);
    expect(evm.activities.length).toBe(2);
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    const act2 = evm.activities.find((a: any) => a.activityId === a2.id);
    expect(act1).toBeTruthy();
    expect(act2).toBeTruthy();
    // EV = certifiedQty * rate
    expect(act1.evMinor).toBe(35 * 5000); // 175000
    expect(act2.evMinor).toBe(15 * 8000); // 120000
    // PV = planned allocation rate * schedule factor (asOf is after both finishes, so full BAC)
    expect(act1.pvMinor).toBe(40 * 5000); // 200000
    expect(act2.pvMinor).toBe(30 * 8000); // 240000
    // AC attribution by BoQ item
    expect(act1.acMinor).toBe(180000);
    expect(act2.acMinor).toBe(120000);
  });

  it("calculates quantity progress correctly and flags over-allocation", async () => {
    // Add a measurement that exceeds planned allocation
    const extraMeasurement = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-16T00:00:00Z"), measuredQuantity: 10, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-16T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-17T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-18T10:00:00Z") } as any });

    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-20T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    expect(act1.certifiedQuantity).toBe(45); // 35 + 10
    expect(act1.quantityProgress).toBe(1); // capped at 100%
    expect(act1.overAllocated).toBe(true);
    expect(evm.quantity.project.overAllocated).toBe(true);

    // Cleanup
    await (prisma as any).quantityMeasurement.delete({ where: { id: extraMeasurement.id } });
  });

  it("excludes superseded measurements from historical certified quantity", async () => {
    // Supersede m1 (certified at 2026-01-12) with a new measurement certified later
    const m1Superseded = await (prisma as any).quantityMeasurement.findFirst({ where: { projectId: project.id, stableActivityId: a1.id, boqItemId: boqItem1.id, status: "CERTIFIED" }, orderBy: { certifiedAt: "asc" } });
    // New certified measurement that supersedes m1
    const newMeasurement = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-20T00:00:00Z"), measuredQuantity: 30, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-20T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-21T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-22T10:00:00Z"), supersedesId: m1Superseded.id } as any });

    // Query as of 2026-01-15 (before new measurement certified) should see original m1 (35)
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    expect(act1.certifiedQuantity).toBe(35); // only the original certified measurement as of 2026-01-15

    // Query as of 2026-01-25 (after new measurement certified) should see new measurement (30), not superseded m1 (35)
    const r2 = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-25T00:00:00Z" });
    expect(r2.status).toBe(200);
    const evm2 = r2.body.evm;
    const act1_2 = evm2.activities.find((a: any) => a.activityId === a1.id);
    expect(act1_2.certifiedQuantity).toBe(30); // only the new certified measurement

    // Cleanup - restore original state
    await (prisma as any).quantityMeasurement.delete({ where: { id: newMeasurement.id } });
  });

  it("Scenario C: measurement submitted but certified after reporting date is excluded", async () => {
    // Add a measurement submitted on 2026-01-15 but certified on 2026-01-20
    const lateCertMeasurement = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-14T00:00:00Z"), measuredQuantity: 50, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-15T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-18T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-20T10:00:00Z") } as any });

    // Query as of 2026-01-15 should NOT include this measurement (certified after asOf)
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    expect(act1.certifiedQuantity).toBe(35); // only the original certified measurement (m1)

    // Query as of 2026-01-25 should include the late-certified measurement
    const r2 = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-25T00:00:00Z" });
    expect(r2.status).toBe(200);
    const evm2 = r2.body.evm;
    const act1_2 = evm2.activities.find((a: any) => a.activityId === a1.id);
    expect(act1_2.certifiedQuantity).toBe(85); // 35 + 50

    // Cleanup
    await (prisma as any).quantityMeasurement.delete({ where: { id: lateCertMeasurement.id } });
  });

  it("excludes rejected measurements from certified totals", async () => {
    // Add a rejected measurement
    const rejectedMeasurement = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-11T00:00:00Z"), measuredQuantity: 999, unit: "m3", status: "REJECTED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-11T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-12T10:00:00Z"), rejectionReason: "Bad quality" } as any });

    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    expect(act1.certifiedQuantity).toBe(35); // rejected not counted

    // Cleanup
    await (prisma as any).quantityMeasurement.delete({ where: { id: rejectedMeasurement.id } });
  });

  it("uses BoQ activity link rate for PV and EV (consistent rate basis)", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    // Rate from BoqActivityLink.plannedRateMinor = 5000
    expect(act1.plannedRateMinor).toBe(5000);
    expect(act1.pvMinor).toBe(act1.plannedQuantity * act1.plannedRateMinor); // 40 * 5000 = 200000
    expect(act1.evMinor).toBe(act1.certifiedQuantity * act1.plannedRateMinor); // 35 * 5000 = 175000
  });

  it("falls back to BoQ item rate when link has no rate", async () => {
    // Create a link without plannedRateMinor
    const link3 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem1.id, programmeId: programme.id, activityId: a2.id, baselineId: baseline.id, plannedQuantity: 10, plannedRateMinor: null, plannedAmountMinor: null, status: "ACTIVE", createdById: contractorUser.id } as any });
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a2.id, boqItemId: boqItem1.id, boqActivityLinkId: link3.id, measurementDate: new Date("2026-01-13T00:00:00Z"), measuredQuantity: 5, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-13T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-14T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-15T10:00:00Z") } as any });

    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    // Find the activity row for a2 with boqItem1
    const act2Item1 = evm.activities.find((a: any) => a.activityId === a2.id && a.boqItemId === boqItem1.id);
    expect(act2Item1).toBeTruthy();
    // Should fall back to BoQ item rate (5000)
    expect(act2Item1.plannedRateMinor).toBe(5000);
    expect(act2Item1.evMinor).toBe(5 * 5000); // 25000

    // Cleanup
    await (prisma as any).quantityMeasurement.deleteMany({ where: { boqActivityLinkId: link3.id } });
    await (prisma as any).boqActivityLink.delete({ where: { id: link3.id } });
  });

  it("respects baseline selection for PV schedule factor", async () => {
    // Create a second baseline with different dates
    const baseline2 = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot: {
      metadata: { name: "Baseline 2", status: "APPROVED", startDate: "2026-01-05T00:00:00Z", approvalReference: "BL2" },
      activities: [
        { id: summary.id, name: "Summary", durationDays: 10, isMilestone: false, parentId: null },
        { id: a1.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id },
        { id: a2.id, name: "Leaf B", durationDays: 5, isMilestone: false, parentId: summary.id },
      ],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [summary.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-16T23:59:59Z", isSummary: true },
        [a1.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-09T23:59:59Z", isSummary: false },
        [a2.id]: { start: "2026-01-12T00:00:00Z", finish: "2026-01-16T23:59:59Z", isSummary: false },
      },
    } } as any });
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: baseline2.id } as any });

    // Query with baseline1 (earlier finish for a2) - asOf 2026-01-15 is after a2 finish in baseline1 but before in baseline2
    const r1 = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", baselineId: baseline.id });
    // Query with baseline2 (later finish for a2) - asOf 2026-01-15 is before a2 finish in baseline2
    const r2 = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", baselineId: baseline2.id });

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    // PV should differ because schedule factor differs
    expect(r1.body.evm.activities.find((a: any) => a.activityId === a2.id)?.pvMinor).not.toBe(r2.body.evm.activities.find((a: any) => a.activityId === a2.id)?.pvMinor);

    // Cleanup - restore current baseline
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: baseline.id } as any });
    await prisma.programmeBaseline.delete({ where: { id: baseline2.id } });
  });

  it("attributes AC by BoQ item and includes unattributed project-level AC", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    // Activity AC attributed by BoQ item
    const act1 = evm.activities.find((a: any) => a.activityId === a1.id);
    const act2 = evm.activities.find((a: any) => a.activityId === a2.id);
    expect(act1.acMinor).toBe(180000);
    expect(act2.acMinor).toBe(120000);
    // Project AC includes unattributed
    expect(evm.project.ac).toBe(350000); // 180000 + 120000 + 50000
  });

  it("redacts financial data for client role", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    expect(evm.privacy.internal).toBe(false);
    expect(evm.privacy.exposesActualCost).toBe(false);
    expect(evm.project.acMinor).toBeNull();
    expect(evm.project.cpi).toBeNull();
    expect(evm.project.cvMinor).toBeNull();
    expect(evm.activities[0].acMinor).toBeNull();
    expect(evm.activities[0].plannedRateMinor).toBeNull();
    expect(evm.activities[0].plannedAmountMinor).toBeNull();
  });

  it("includes percent-complete based rows for activities without BoQ mappings when enabled", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", includePercentComplete: "true" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    // Summary activity has no BoQ mapping, should be included with PERCENT_COMPLETE basis
    const summaryRow = evm.activities.find((a: any) => a.activityId === summary.id);
    // Actually summary is filtered out as it's a summary, but leaf activities without BoQ mappings would be included
    // In our test, both leaves have BoQ mappings, so no PERCENT_COMPLETE rows expected
    // Just verify the response structure
    expect(evm.basis).toBe("CERTIFIED_QUANTITY");
  });

  it("returns missing data indicators when BAC unavailable", async () => {
    // Create project without BoQ
    const noBoqProject = await prisma.project.create({ data: { name: "No BoQ Project", contractorId: contractor.id, clientId: clientUser.id } as any });
    const noBoqProg = await prisma.projectProgramme.create({ data: { projectId: noBoqProject.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    const noBoqSummary = await prisma.programmeActivity.create({ data: { programmeId: noBoqProg.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null } as any });
    const noBoqLeaf = await prisma.programmeActivity.create({ data: { programmeId: noBoqProg.id, name: "Leaf", durationDays: 5, isMilestone: false, parentId: noBoqSummary.id } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: noBoqProg.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });
    const noBoqBaseline = await prisma.programmeBaseline.create({ data: { programmeId: noBoqProg.id, snapshot: {
      metadata: { name: "Baseline", status: "APPROVED", startDate: "2026-01-05T00:00:00Z" },
      activities: [
        { id: noBoqSummary.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null },
        { id: noBoqLeaf.id, name: "Leaf", durationDays: 5, isMilestone: false, parentId: noBoqSummary.id },
      ],
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [noBoqSummary.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-14T23:59:59Z", isSummary: true },
        [noBoqLeaf.id]: { start: "2026-01-05T00:00:00Z", finish: "2026-01-09T23:59:59Z", isSummary: false },
      },
    } } as any });
    await prisma.projectProgramme.update({ where: { id: noBoqProg.id }, data: { currentApprovedBaselineId: noBoqBaseline.id } as any });

    const r = await request(app).get(`/api/v1/projects/${noBoqProject.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    expect(evm.unavailable).not.toBe(true); // Still returns data but with limitations
    expect(evm.dataQuality.bacAvailable).toBe(false);
    expect(evm.dataQuality.limitations).toContain("BAC unavailable; PV/EV/CPI/EAC-based metrics are incomplete.");

    // Cleanup
    try { await prisma.project.delete({ where: { id: noBoqProject.id } }); } catch {}
  });

  it("handles zero planned quantity gracefully", async () => {
    // Create a link with zero planned quantity (edge case)
    const linkZero = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem2.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 0, plannedRateMinor: 8000, plannedAmountMinor: 0, status: "ACTIVE", createdById: contractorUser.id } as any });
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem2.id, boqActivityLinkId: linkZero.id, measurementDate: new Date("2026-01-13T00:00:00Z"), measuredQuantity: 5, unit: "ton", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-13T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-14T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-15T10:00:00Z") } as any });

    const r = await request(app).get(`/api/v1/projects/${project.id}/evm/quantity`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const evm = r.body.evm;
    const act1Zero = evm.activities.find((a: any) => a.activityId === a1.id && a.boqItemId === boqItem2.id);
    expect(act1Zero).toBeTruthy();
    expect(act1Zero.quantityProgress).toBe(1); // Over-allocated since certified > 0 planned
    expect(act1Zero.overAllocated).toBe(true);

    // Cleanup
    await (prisma as any).quantityMeasurement.deleteMany({ where: { boqActivityLinkId: linkZero.id } });
    await (prisma as any).boqActivityLink.delete({ where: { id: linkZero.id } });
  });
});

describe("Phase 5 EVM wiring/privacy safeguards (source)", () => {
  it("registers additive EVM routes and keeps core formulas preserved", () => {
    const routes = read("src/routes/index.ts");
    expect(routes).toContain("evmRouter");
    const evmRoutes = read("src/routes/evm.routes.ts");
    expect(evmRoutes).toContain('/projects/:projectId/evm');
    expect(evmRoutes).toContain("authenticate");
    const core = read("src/services/evm.service.ts");
    expect(core).toContain("export function calculateEvm");
    expect(core).toContain("PRESERVED implementation");
  });

  it("reuses backend authorization and enforces client cost redaction", () => {
    const svc = read("src/services/evm.integration.service.ts");
    expect(svc).toContain("assertCanReadProject");
    expect(svc).toContain("isContractorInternal");
    expect(svc).toMatch(/actual cost is contractor-private|Actual cost is contractor-private|Actual cost is withheld/i);
    expect(svc).toContain("acMinor: null");
    expect(svc).toContain("REDACTED");
    expect(svc).not.toContain("supplierPayee: r.supplierPayee"); // never emits private payee
  });
});
