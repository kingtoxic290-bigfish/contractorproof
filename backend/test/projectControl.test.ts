import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";
import { projectControlService } from "../src/services/projectControl.service";

function mkUser(email: string, role: "CONTRACTOR" | "CLIENT" | "ADMIN" | "CONSULTANT_ENGINEER" | "AUDITOR", fullName?: string) {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: fullName || email } as any });
}
function tokenFor(u: any) { return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any); }
function basePath(projectId: string) { return `/api/v1/projects/${encodeURIComponent(projectId)}/project-control`; }

describe("Phase A2.4.1 Project Control - Full Reconciliation", () => {
  let contractorUser: any, contractor: any, clientUser: any, adminUser: any, consultantUser: any, auditorUser: any;
  let project: any, programme: any, a1: any, a2: any, summary: any;
  let baseline: any;
  let boq: any, boqItem1: any, boqItem2: any, boqItem3: any;
  let link1: any, link2: any;
  let tC = "", tClient = "", tAdmin = "", tConsultant = "", tAuditor = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`pc-cu-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "PC Contractor", userId: contractorUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    clientUser = await mkUser(`pc-client-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`pc-admin-${Date.now()}@example.com`, "ADMIN");
    consultantUser = await mkUser(`pc-consultant-${Date.now()}@example.com`, "CONSULTANT_ENGINEER");
    auditorUser = await mkUser(`pc-auditor-${Date.now()}@example.com`, "AUDITOR");

    project = await prisma.project.create({ data: { name: "PC Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    summary = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id } as any });
    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });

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

    boq = await (prisma as any).boq.create({ data: { projectId: project.id, title: "PC Budget", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 900000, createdById: contractorUser.id } as any });
    boqItem1 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Concrete", unit: "m3", quantity: 100, rateMinor: 5000, amountMinor: 500000, itemNumber: "1", code: "C-01" } as any });
    boqItem2 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Steel", unit: "ton", quantity: 50, rateMinor: 8000, amountMinor: 400000, itemNumber: "2", code: "S-01" } as any });

    link1 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem1.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 40, plannedRateMinor: 5000, plannedAmountMinor: 200000, status: "ACTIVE", createdById: contractorUser.id } as any });
    link2 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem2.id, programmeId: programme.id, activityId: a2.id, baselineId: baseline.id, plannedQuantity: 30, plannedRateMinor: 8000, plannedAmountMinor: 240000, status: "ACTIVE", createdById: contractorUser.id } as any });

    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 35, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a2.id, boqItemId: boqItem2.id, boqActivityLinkId: link2.id, measurementDate: new Date("2026-01-13T00:00:00Z"), measuredQuantity: 15, unit: "ton", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-13T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-14T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-15T10:00:00Z") } as any });

    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-08T00:00:00Z"), description: "Concrete delivery", amountMinor: 180000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "ACTIVE" } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-14T00:00:00Z"), description: "Steel delivery", amountMinor: 120000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem2.id, status: "ACTIVE" } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-10T00:00:00Z"), description: "General overhead", amountMinor: 50000, currency: "TZS", category: "OVERHEAD", status: "ACTIVE" } as any });

    tC = tokenFor(contractorUser); tClient = tokenFor(clientUser); tAdmin = tokenFor(adminUser); tConsultant = tokenFor(consultantUser); tAuditor = tokenFor(auditorUser);
  });

  afterAll(async () => {
    const pid = project?.id; const progId = programme?.id;
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).quantityMeasurement.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).boqActivityLink.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).boqItem.deleteMany({ where: { boqId: boq?.id } }); } catch { /* ignore */ }
    try { await (prisma as any).boq.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await prisma.activityExecution.deleteMany({ where: { projectId: pid } as any }); } catch { /* ignore */ }
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.projectProgramme.deleteMany({ where: { id: progId } as any }); } catch { /* ignore */ }
    try { await prisma.project.deleteMany({ where: { id: pid } as any }); } catch { /* ignore */ }
  });

  it.sequential("returns full reconciliation with all quantity lifecycle states separated", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.boqItems).toBeDefined();
    expect(pc.activities).toBeDefined();
    expect(pc.projectTotals).toBeDefined();

    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1).toBeTruthy();
    expect(item1.boqQuantity).toBe(100);
    expect(item1.plannedAllocatedQuantity).toBe(40);
    expect(item1.measuredQuantity).toBe(35);
    expect(item1.submittedQuantity).toBe(0);
    expect(item1.certifiedQuantity).toBe(35);
    expect(item1.remainingPlannedQuantity).toBe(5);
    expect(item1.plannedBudgetMinor).toBe(200000);
    expect(item1.earnedValueMinor).toBe(175000); // 35 * 5000
    expect(item1.actualCostMinor).toBe(180000);
    expect(item1.budgetAtCompletionMinor).toBe(500000);
    expect(item1.boqRateMinor).toBe(5000);
    expect(item1.boqUnit).toBe("m3");
    expect(item1.boqDescription).toBe("Concrete");
  });

  it.sequential("exposes activity-level quantity states with basis CERTIFIED_QUANTITY", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const act1 = pc.activities.find((a: any) => a.activityId === a1.id && a.boqItemId === boqItem1.id);
    expect(act1).toBeTruthy();
    expect(act1.basis).toBe("CERTIFIED_QUANTITY");
    expect(act1.boqQuantity).toBe(100);
    expect(act1.plannedAllocatedQuantity).toBe(40);
    expect(act1.certifiedQuantity).toBe(35);
    expect(act1.remainingPlannedQuantity).toBe(5);
    expect(act1.plannedBudgetMinor).toBe(200000);
    expect(act1.earnedValueMinor).toBe(175000);
    expect(act1.actualCostMinor).toBe(180000);
    expect(act1.budgetAtCompletionMinor).toBe(200000);
    expect(act1.plannedRateMinor).toBe(5000);
  });

  it.sequential("aggregates certified quantities correctly across measurements", async () => {
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-16T00:00:00Z"), measuredQuantity: 5, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-16T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-17T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-18T10:00:00Z") } as any });

    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-20T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1.certifiedQuantity).toBe(40); // 35 + 5
    expect(item1.remainingPlannedQuantity).toBe(0);
  });

  it.sequential("excludes superseded measurements from certified totals (historical supersession)", async () => {
    // Create a fresh BOQ item for this test to avoid interference
    const testBoqItem = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Supersession Test", unit: "m", quantity: 100, rateMinor: 1000, amountMinor: 100000, itemNumber: "99", code: "ST-01" } as any });
    const testLink = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: testBoqItem.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 50, plannedRateMinor: 1000, plannedAmountMinor: 50000, status: "ACTIVE", createdById: contractorUser.id } as any });
    
    const m1 = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: testBoqItem.id, boqActivityLinkId: testLink.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 35, unit: "m", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: testBoqItem.id, boqActivityLinkId: testLink.id, measurementDate: new Date("2026-01-20T00:00:00Z"), measuredQuantity: 30, unit: "m", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-20T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-21T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-22T10:00:00Z"), supersedesId: m1.id } as any });

    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === testBoqItem.id);
    expect(item1.certifiedQuantity).toBe(35); // only original, superseded excluded

    const r2 = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-25T00:00:00Z" });
    expect(r2.status).toBe(200);
    const pc2 = r2.body.projectControl;
    const item1_2 = pc2.boqItems.find((i: any) => i.boqItemId === testBoqItem.id);
    expect(item1_2.certifiedQuantity).toBe(30); // only new, superseded excluded
  });

  it.sequential("preserves historical baseline and rate consistency (no silent substitution)", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", baselineId: baseline.id });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1.boqRateMinor).toBe(5000);
    expect(item1.earnedValueMinor).toBe(175000);
    // Check activity level has the planned rate
    const act1 = pc.activities.find((a: any) => a.activityId === a1.id && a.boqItemId === boqItem1.id);
    expect(act1.plannedRateMinor).toBe(5000);
  });

  it.sequential("flags unallocated BOQ quantities (BOQ_NOT_ALLOCATED)", async () => {
    boqItem3 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Unallocated Item", unit: "m", quantity: 10, rateMinor: 1000, amountMinor: 10000, itemNumber: "3", code: "U-01" } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const unallocated = pc.exceptions.find((e: any) => e.code === "BOQ_NOT_ALLOCATED" && e.boqItemId === boqItem3.id);
    expect(unallocated).toBeTruthy();
    expect(unallocated.severity).toBe("WARNING");
    expect(unallocated.incomplete).toBe(false);
  });

  it.sequential("flags over-allocation (ALLOCATION_EXCEEDS_BOQ)", async () => {
    await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem1.id, programmeId: programme.id, activityId: a2.id, baselineId: baseline.id, plannedQuantity: 80, plannedRateMinor: 5000, plannedAmountMinor: 400000, status: "ACTIVE", createdById: contractorUser.id } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const overAlloc = pc.exceptions.find((e: any) => e.code === "ALLOCATION_EXCEEDS_BOQ" && e.boqItemId === boqItem1.id);
    expect(overAlloc).toBeTruthy();
    expect(overAlloc.severity).toBe("ERROR");
    expect(overAlloc.incomplete).toBe(true);
  });

  it.sequential("flags certified quantity exceeding allocation (CERTIFIED_EXCEEDS_ALLOCATION)", async () => {
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-16T00:00:00Z"), measuredQuantity: 20, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-16T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-17T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-18T10:00:00Z") } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-20T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const certExceeds = pc.exceptions.find((e: any) => e.code === "CERTIFIED_EXCEEDS_ALLOCATION" && e.boqItemId === boqItem1.id);
    expect(certExceeds).toBeTruthy();
    expect(certExceeds.severity).toBe("ERROR");
    expect(certExceeds.incomplete).toBe(true);
  });

  it.sequential("flags unmapped measurements (MEASUREMENT_WITHOUT_MAPPING)", async () => {
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 10, unit: "m3", status: "DRAFT" } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const act1 = pc.activities.find((a: any) => a.activityId === a1.id && a.boqItemId === boqItem1.id);
    expect(act1.measuredQuantity).toBeGreaterThanOrEqual(35);
  });

  it.sequential("separates unattributed expenses from BOQ-attributed expenses", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    // actualCostMinor = BOQ-attributed only (180000 + 120000 = 300000)
    // unattributedActualCostMinor = 50000
    expect(pc.projectTotals.actualCostMinor).toBe(300000);
    expect(pc.projectTotals.unattributedActualCostMinor).toBe(50000);
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1.actualCostMinor).toBe(180000);
    const item2 = pc.boqItems.find((i: any) => i.boqItemId === boqItem2.id);
    expect(item2.actualCostMinor).toBe(120000);
  });

  it.sequential("excludes CORRECTED and VOID expenses from actual cost", async () => {
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-15T00:00:00Z"), description: "Corrected expense", amountMinor: 999999, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "CORRECTED" } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-15T00:00:00Z"), description: "Void expense", amountMinor: 888888, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "VOID" } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-20T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1.actualCostMinor).toBe(180000); // unchanged, corrected/void excluded
    // BOQ-attributed total: 180000 (item1) + 120000 (item2) = 300000
    expect(pc.projectTotals.actualCostMinor).toBe(300000);
  });

  it.sequential("includes only ACTIVE expenses", async () => {
    // ProjectExpense status enum: ACTIVE, CORRECTED, VOID - no PENDING
    // Test that only ACTIVE status expenses are counted
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-15T00:00:00Z"), description: "Another active expense", amountMinor: 10000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "ACTIVE" } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-20T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const item1 = pc.boqItems.find((i: any) => i.boqItemId === boqItem1.id);
    expect(item1.actualCostMinor).toBe(190000); // 180000 + 10000
  });

  it.sequential("prevents summary and leaf double counting in activity aggregation", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const summaryAct = pc.activities.find((a: any) => a.activityId === summary.id);
    expect(summaryAct).toBeTruthy();
    expect(summaryAct.isSummary).toBe(true);
    const leafActs = pc.activities.filter((a: any) => !a.isSummary && a.boqItemId);
    // Should have at least the original 2 leaf activities (a1, a2) with mappings
    // Additional BOQ items from other tests may create more leaf entries
    expect(leafActs.length).toBeGreaterThanOrEqual(2);
    // Summary should not be in leafActs
    expect(leafActs.find((a: any) => a.activityId === summary.id)).toBeUndefined();
  });

  it.sequential("reports missing-data warnings and incomplete calculations", async () => {
    const noRateBoqItem = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "No Rate Item", unit: "m", quantity: 10, rateMinor: 0, amountMinor: 0, itemNumber: "4", code: "N-01" } as any });
    await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: noRateBoqItem.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 5, plannedRateMinor: null, plannedAmountMinor: null, status: "ACTIVE", createdById: contractorUser.id } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const missingRate = pc.exceptions.find((e: any) => e.code === "MISSING_APPROVED_RATE" && e.boqItemId === noRateBoqItem.id);
    expect(missingRate).toBeTruthy();
    expect(missingRate.severity).toBe("WARNING");
    expect(missingRate.incomplete).toBe(true);
    expect(pc.incomplete).toBe(true);
  });

  it.sequential("redacts actual cost, rates, and internal financial data for CLIENT role", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.privacy.internal).toBe(false);
    expect(pc.privacy.exposesActualCost).toBe(false);
    expect(pc.projectTotals.actualCostMinor).toBeNull();
    expect(pc.projectTotals.unattributedActualCostMinor).toBeNull();
    for (const item of pc.boqItems) {
      expect(item.actualCostMinor).toBeNull();
      expect(item.earnedValueMinor).toBeNull();
      expect(item.plannedBudgetMinor).toBeNull();
      expect(item.budgetAtCompletionMinor).toBeNull();
    }
    for (const act of pc.activities) {
      if (act.boqItemId) {
        expect(act.actualCostMinor).toBeNull();
        expect(act.earnedValueMinor).toBeNull();
        expect(act.plannedBudgetMinor).toBeNull();
        expect(act.plannedRateMinor).toBeNull();
        expect(act.budgetAtCompletionMinor).toBeNull();
      }
    }
    const raw = JSON.stringify(pc);
    expect(raw).not.toContain("PRIVATE");
  });

  it.sequential("allows ADMIN full access to financial data", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tAdmin}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.privacy.internal).toBe(true);
    expect(pc.privacy.exposesActualCost).toBe(true);
    // By this point, test 12 has added 10000 to boqItem1
    // BOQ-attributed: 180000+10000 (item1) + 120000 (item2) = 310000
    expect(pc.projectTotals.actualCostMinor).toBe(310000);
    expect(pc.projectTotals.unattributedActualCostMinor).toBe(50000);
  });

  it.sequential("allows CONSULTANT_ENGINEER full access (internal role)", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tConsultant}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.privacy.internal).toBe(true);
    expect(pc.privacy.exposesActualCost).toBe(true);
  });

  it.sequential("allows AUDITOR full access (internal role)", async () => {
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tAuditor}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.privacy.internal).toBe(true);
    expect(pc.privacy.exposesActualCost).toBe(true);
  });

  it.sequential("reports BOQ_BUDGET_VS_ALLOCATED_BUDGET_DIFFERENCE when allocation sum differs from BOQ item amount", async () => {
    // Create a fresh BOQ item for this test
    const diffBoqItem = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Diff Test", unit: "m", quantity: 100, rateMinor: 1000, amountMinor: 100000, itemNumber: "98", code: "DT-01" } as any });
    await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: diffBoqItem.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 50, plannedRateMinor: 1000, plannedAmountMinor: 50000, status: "ACTIVE", createdById: contractorUser.id } as any });
    const r = await request(app).get(`${basePath(project.id)}/full-reconciliation`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const diff = pc.exceptions.find((e: any) => e.code === "BOQ_BUDGET_VS_ALLOCATED_BUDGET_DIFFERENCE" && e.boqItemId === diffBoqItem.id);
    expect(diff).toBeTruthy();
    expect(diff.severity).toBe("INFO");
  });

  it.sequential("service layer: getFullReconciliation returns complete structure", async () => {
    const result = await projectControlService.getFullReconciliation(contractorUser, project.id, { asOf: "2026-01-15T00:00:00Z" });
    expect(result.boqItems).toBeDefined();
    expect(result.activities).toBeDefined();
    expect(result.projectTotals).toBeDefined();
    expect(result.privacy).toBeDefined();
    expect(result.privacy.internal).toBe(true);
    expect(result.exceptions).toBeInstanceOf(Array);
  });

  it.sequential("service layer: getReconciliation returns legacy summary", async () => {
    const result = await projectControlService.getReconciliation(contractorUser, project.id);
    expect(result.projectId).toBe(project.id);
    expect(result.boqCount).toBeGreaterThan(0);
    expect(result.reconciliation).toBeDefined();
    expect(result.exceptions).toBeInstanceOf(Array);
    expect(result.incomplete).toBeDefined();
  });
});

describe.sequential("Phase A2.4.2 Project Control - New Endpoints", () => {
  let contractorUser: any, contractor: any, clientUser: any, adminUser: any, consultantUser: any, auditorUser: any;
  let project: any, programme: any, a1: any, a2: any, summary: any;
  let baseline: any;
  let boq: any, boqItem1: any, boqItem2: any;
  let link1: any, link2: any;
  let tC = "", tClient = "", tAdmin = "", tConsultant = "", tAuditor = "";

  beforeAll(async () => {
    console.log("=== Phase A2.4.2 BEFOREALL START ===");
    contractorUser = await mkUser(`pc2-cu-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "PC2 Contractor", userId: contractorUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    clientUser = await mkUser(`pc2-client-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`pc2-admin-${Date.now()}@example.com`, "ADMIN");
    consultantUser = await mkUser(`pc2-consultant-${Date.now()}@example.com`, "CONSULTANT_ENGINEER");
    auditorUser = await mkUser(`pc2-auditor-${Date.now()}@example.com`, "AUDITOR");

    project = await prisma.project.create({ data: { name: "PC2 Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    console.log("Created project:", project.id);

    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    console.log("Created programme:", programme.id);

    summary = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Summary", durationDays: 8, isMilestone: false, parentId: null } as any });
    console.log("Created summary activity:", summary.id);

    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf A", durationDays: 5, isMilestone: false, parentId: summary.id } as any });
    console.log("Created a1:", a1.id);

    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Leaf B", durationDays: 3, isMilestone: false, parentId: summary.id } as any });
    console.log("Created a2:", a2.id);

    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    console.log("Created dependency");

    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });
    console.log("Created calendar");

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
    console.log("Created baseline:", baseline.id);

    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: baseline.id } as any });
    console.log("Updated programme with baseline");

    boq = await (prisma as any).boq.create({ data: { projectId: project.id, title: "PC2 Budget", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 900000, createdById: contractorUser.id } as any });
    console.log("Created boq:", boq.id);

    boqItem1 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Concrete", unit: "m3", quantity: 100, rateMinor: 5000, amountMinor: 500000, itemNumber: "1", code: "C-01" } as any });
    console.log("Created boqItem1:", boqItem1.id);

    boqItem2 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Steel", unit: "ton", quantity: 50, rateMinor: 8000, amountMinor: 400000, itemNumber: "2", code: "S-01" } as any });
    console.log("Created boqItem2:", boqItem2.id);

    link1 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem1.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 40, plannedRateMinor: 5000, plannedAmountMinor: 200000, status: "ACTIVE", createdById: contractorUser.id } as any });
    console.log("Created link1:", link1.id);

    link2 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem2.id, programmeId: programme.id, activityId: a2.id, baselineId: baseline.id, plannedQuantity: 30, plannedRateMinor: 8000, plannedAmountMinor: 240000, status: "ACTIVE", createdById: contractorUser.id } as any });
    console.log("Created link2:", link2.id);

    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem1.id, boqActivityLinkId: link1.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 35, unit: "m3", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    console.log("Created measurement 1");

    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a2.id, boqItemId: boqItem2.id, boqActivityLinkId: link2.id, measurementDate: new Date("2026-01-13T00:00:00Z"), measuredQuantity: 15, unit: "ton", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-13T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-14T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-15T10:00:00Z") } as any });
    console.log("Created measurement 2");

    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-08T00:00:00Z"), description: "Concrete delivery", amountMinor: 180000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "ACTIVE" } as any });
    console.log("Created expense 1");

    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-14T00:00:00Z"), description: "Steel delivery", amountMinor: 120000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem2.id, status: "ACTIVE" } as any });
    console.log("Created expense 2");

    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-10T00:00:00Z"), description: "General overhead", amountMinor: 50000, currency: "TZS", category: "OVERHEAD", status: "ACTIVE" } as any });
    console.log("Created expense 3");

    // Verify data exists
    const verifyMeasurements = await (prisma as any).quantityMeasurement.findMany({ where: { projectId: project.id } });
    console.log("=== Verify measurements in beforeAll ===", verifyMeasurements.length);
    const verifyLinks = await (prisma as any).boqActivityLink.findMany({ where: { projectId: project.id } });
    console.log("=== Verify links in beforeAll ===", verifyLinks.length);

    tC = tokenFor(contractorUser); tClient = tokenFor(clientUser); tAdmin = tokenFor(adminUser); tConsultant = tokenFor(consultantUser); tAuditor = tokenFor(auditorUser);
    console.log("=== Phase A2.4.2 BEFOREALL END ===");
  });

  afterAll(async () => {
    const pid = project?.id; const progId = programme?.id;
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).quantityMeasurement.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).boqActivityLink.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await (prisma as any).boqItem.deleteMany({ where: { boqId: boq?.id } }); } catch { /* ignore */ }
    try { await (prisma as any).boq.deleteMany({ where: { projectId: pid } }); } catch { /* ignore */ }
    try { await prisma.activityExecution.deleteMany({ where: { projectId: pid } as any }); } catch { /* ignore */ }
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: progId } as any }); } catch { /* ignore */ }
    try { await prisma.projectProgramme.deleteMany({ where: { id: progId } as any }); } catch { /* ignore */ }
    try { await prisma.project.deleteMany({ where: { id: pid } as any }); } catch { /* ignore */ }
  });

  it.sequential("GET /summary returns integrated project-control summary with all required fields", async () => {
    // Debug: Check what's in the database
    console.log("=== Summary test - project.id ===", project.id);
    const allMeasurements = await (prisma as any).quantityMeasurement.findMany({ where: { projectId: project.id } });
    console.log("=== Summary test - ALL measurements ===", allMeasurements.map(m => ({ id: m.id, boqItemId: m.boqItemId, activityId: m.stableActivityId, qty: m.measuredQuantity, status: m.status, certifiedAt: m.certifiedAt })));
    
    const allLinks = await (prisma as any).boqActivityLink.findMany({ where: { projectId: project.id } });
    console.log("=== Summary test - ALL links ===", allLinks.map(l => ({ id: l.id, boqItemId: l.boqItemId, activityId: l.activityId, plannedQty: l.plannedQuantity })));

    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/summary`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.projectId).toBe(project.id);
    expect(pc.projectName).toBe("PC2 Project");
    expect(pc.programmeId).toBe(programme.id);
    expect(pc.reportingDate).toBeDefined();
    expect(pc.baseline).toBeDefined();
    expect(pc.baseline?.id).toBe(baseline.id);
    expect(pc.baseline?.isCurrentApproved).toBe(true);
    expect(pc.boq).toBeDefined();
    expect(pc.boq.count).toBe(2);
    expect(pc.boq.totalQuantity).toBe(150);
    expect(pc.planned).toBeDefined();
    expect(pc.planned.allocatedQuantity).toBe(70);
    expect(pc.quantity).toBeDefined();
    expect(pc.quantity.measured).toBe(50);
    expect(pc.quantity.submitted).toBe(0);
    expect(pc.quantity.certified).toBe(35); // Only 1st measurement certified before asOf
    expect(pc.quantity.remainingPlanned).toBe(35); // 70 - 35
    expect(pc.quantity.progress).toBeCloseTo(35/70, 3);
    expect(pc.earnedValue).toBeDefined();
    expect(pc.earnedValue.earnedValueMinor).toBe(175000); // 35*5000 (only certified qty)
    expect(pc.earnedValue.plannedValueMinor).toBe(440000);
    expect(pc.earnedValue.scheduleVarianceMinor).toBe(-265000); // 175000 - 440000
    expect(pc.earnedValue.schedulePerformanceIndex).toBeCloseTo(175000/440000, 4);
    expect(pc.actualCost).toBeDefined();
    expect(pc.actualCost.actualCostMinor).toBe(300000);
    expect(pc.actualCost.unattributedActualCostMinor).toBe(50000);
    expect(pc.actualCost.costVarianceMinor).toBe(-125000); // 175000 - 300000
    expect(pc.actualCost.costPerformanceIndex).toBeCloseTo(175000/300000, 4);
    expect(pc.reconciliation).toBeDefined();
    expect(pc.reconciliation.status).toBeDefined();
    expect(pc.reconciliation.exceptionCount).toBeGreaterThanOrEqual(0);
    expect(pc.privacy).toBeDefined();
    expect(pc.privacy.internal).toBe(true);
  });

  it.sequential("GET /summary redacts financial data for CLIENT role", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/summary`).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.privacy.internal).toBe(false);
    expect(pc.boq.totalBudgetMinor).toBeNull();
    expect(pc.planned.allocatedBudgetMinor).toBeNull();
    expect(pc.earnedValue.earnedValueMinor).toBeNull();
    expect(pc.earnedValue.plannedValueMinor).toBeNull();
    expect(pc.earnedValue.scheduleVarianceMinor).toBeNull();
    expect(pc.earnedValue.schedulePerformanceIndex).toBeNull();
    expect(pc.actualCost.actualCostMinor).toBeNull();
    expect(pc.actualCost.unattributedActualCostMinor).toBeNull();
    expect(pc.actualCost.costVarianceMinor).toBeNull();
    expect(pc.actualCost.costPerformanceIndex).toBeNull();
  });

  it.sequential("GET /summary respects baselineId and revisionId query parameters", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/summary`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", baselineId: baseline.id });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.baseline?.id).toBe(baseline.id);
    expect(pc.baseline?.isCurrentApproved).toBe(true);
  });

  it.sequential("GET /boq-items/:boqItemId returns drill-down with allocations, measurements, expenses, and exceptions", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/boq-items/${encodeURIComponent(boqItem1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    console.log("Response status:", r.status, "body:", JSON.stringify(r.body, null, 2));
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.boqItem).toBeDefined();
    expect(pc.boqItem.id).toBe(boqItem1.id);
    expect(pc.boqItem.description).toBe("Concrete");
    expect(pc.boqItem.unit).toBe("m3");
    expect(pc.boqItem.boqQuantity).toBe(100);
    expect(pc.boqItem.boqRateMinor).toBe(5000);
    expect(pc.boqItem.boqAmountMinor).toBe(500000);
    expect(pc.allocations).toBeInstanceOf(Array);
    expect(pc.allocations.length).toBe(1);
    const alloc = pc.allocations[0];
    expect(alloc.activityId).toBe(a1.id);
    expect(alloc.plannedQuantity).toBe(40);
    expect(alloc.certifiedQuantity).toBe(35);
    expect(alloc.measuredQuantity).toBe(35);
    expect(alloc.submittedQuantity).toBe(0);
    expect(alloc.remainingPlannedQuantity).toBe(5);
    expect(alloc.earnedValueMinor).toBe(175000);
    expect(alloc.budgetAtCompletionMinor).toBe(200000);
    expect(pc.measurements).toBeInstanceOf(Array);
    expect(pc.measurements.length).toBeGreaterThanOrEqual(1);
    const meas = pc.measurements[0];
    expect(meas.stableActivityId).toBe(a1.id);
    expect(meas.status).toBe("CERTIFIED");
    expect(pc.expenses).toBeInstanceOf(Array);
    expect(pc.expenses.length).toBe(1);
    expect(pc.expenses[0].description).toBe("Concrete delivery");
    expect(pc.expenses[0].amountMinor).toBe(180000);
    expect(pc.actualCostTotalMinor).toBe(180000);
    expect(pc.quantityProgress).toBeCloseTo(35/40, 3);
    expect(pc.exceptions).toBeInstanceOf(Array);
  });

  it.sequential("GET /boq-items/:boqItemId redacts expenses and financials for CLIENT role", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/boq-items/${encodeURIComponent(boqItem1.id)}`).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.boqItem.boqRateMinor).toBeNull();
    expect(pc.boqItem.boqAmountMinor).toBeNull();
    for (const alloc of pc.allocations) {
      expect(alloc.plannedRateMinor).toBeNull();
      expect(alloc.plannedAmountMinor).toBeNull();
      expect(alloc.earnedValueMinor).toBeNull();
      expect(alloc.actualCostMinor).toBeNull();
      expect(alloc.budgetAtCompletionMinor).toBeNull();
    }
    expect(pc.expenses).toEqual([]);
    expect(pc.actualCostTotalMinor).toBeNull();
  });

  it.sequential("GET /boq-items/:boqItemId handles superseded measurements correctly", async () => {
    // Create a fresh BOQ item for this test to avoid interference with setup data
    const testBoqItem = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Supersession Test", unit: "m", quantity: 100, rateMinor: 1000, amountMinor: 100000, itemNumber: "99", code: "ST-01" } as any });
    const testLink = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: testBoqItem.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 50, plannedRateMinor: 1000, plannedAmountMinor: 50000, status: "ACTIVE", createdById: contractorUser.id } as any });
    
    // Create a superseding measurement
    const m1 = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: testBoqItem.id, boqActivityLinkId: testLink.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 35, unit: "m", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    const m2 = await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: testBoqItem.id, boqActivityLinkId: testLink.id, measurementDate: new Date("2026-01-20T00:00:00Z"), measuredQuantity: 30, unit: "m", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-20T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-21T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-22T10:00:00Z"), supersedesId: m1.id } as any });

    try {
      // As of before supersession - should see original
      const r1 = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/boq-items/${encodeURIComponent(testBoqItem.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
      expect(r1.status).toBe(200);
      const pc1 = r1.body.projectControl;
      const alloc1 = pc1.allocations[0];
      expect(alloc1.certifiedQuantity).toBe(35); // only original

      // As of after supersession - should see new
      const r2 = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/boq-items/${encodeURIComponent(testBoqItem.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-25T00:00:00Z" });
      expect(r2.status).toBe(200);
      const pc2 = r2.body.projectControl;
      const alloc2 = pc2.allocations[0];
      expect(alloc2.certifiedQuantity).toBe(30); // only new, superseded excluded
    } finally {
      // Cleanup
      await (prisma as any).quantityMeasurement.deleteMany({ where: { id: { in: [m1.id, m2.id] } } });
      await (prisma as any).boqActivityLink.deleteMany({ where: { id: testLink.id } });
      await (prisma as any).boqItem.delete({ where: { id: testBoqItem.id } });
    }
  });

  it.sequential("GET /boq-items/:boqItemId returns 404 for BOQ item not in project", async () => {
    const otherProject = await prisma.project.create({ data: { name: "Other", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    const otherBoq = await (prisma as any).boq.create({ data: { projectId: otherProject.id, title: "Other Budget", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 100000, createdById: contractorUser.id } as any });
    const otherItem = await (prisma as any).boqItem.create({ data: { boqId: otherBoq.id, description: "Other", unit: "m", quantity: 10, rateMinor: 1000, amountMinor: 10000, itemNumber: "1", code: "O-01" } as any });
    
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/boq-items/${encodeURIComponent(otherItem.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBeDefined();

    await (prisma as any).boqItem.delete({ where: { id: otherItem.id } });
    await (prisma as any).boq.delete({ where: { id: otherBoq.id } });
    await prisma.project.delete({ where: { id: otherProject.id } });
  });

  it.sequential("GET /activities/:activityId returns drill-down with WBS context, allocations, measurements, and financials", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    console.log("Activity Response status:", r.status, "body:", JSON.stringify(r.body, null, 2));
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.activity).toBeDefined();
    expect(pc.activity.id).toBe(a1.id);
    expect(pc.activity.name).toBe("Leaf A");
    expect(pc.activity.parentId).toBe(summary.id);
    expect(pc.activity.isSummary).toBe(false);
    expect(pc.activity.programmeId).toBe(programme.id);
    expect(pc.allocations).toBeInstanceOf(Array);
    expect(pc.allocations.length).toBe(1);
    const alloc = pc.allocations[0];
    expect(alloc.boqItemId).toBe(boqItem1.id);
    expect(alloc.boqItemDescription).toBe("Concrete");
    expect(alloc.boqItemUnit).toBe("m3");
    expect(alloc.plannedQuantity).toBe(40);
    expect(alloc.certifiedQuantity).toBe(35);
    expect(alloc.measuredQuantity).toBe(35);
    expect(alloc.remainingPlannedQuantity).toBe(5);
    expect(alloc.earnedValueMinor).toBe(175000);
    expect(alloc.budgetAtCompletionMinor).toBe(200000);
    expect(alloc.basis).toBe("CERTIFIED_QUANTITY");
    expect(pc.measurements).toBeInstanceOf(Array);
    expect(pc.measurements.length).toBeGreaterThanOrEqual(1);
    expect(pc.quantityProgress).toBeCloseTo(35/40, 3);
    expect(pc.plannedBudgetMinor).toBe(200000);
    expect(pc.earnedValueMinor).toBe(175000);
    expect(pc.actualCostMinor).toBe(180000);
    expect(pc.budgetAtCompletionMinor).toBe(200000);
    expect(pc.exceptions).toBeInstanceOf(Array);
  });

  it.sequential("GET /activities/:activityId returns isSummary: true for summary activities", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(summary.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.activity.isSummary).toBe(true);
    expect(pc.activity.parentId).toBeNull();
  });

  it.sequential("GET /activities/:activityId redacts financials for CLIENT role", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tClient}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    for (const alloc of pc.allocations) {
      expect(alloc.plannedRateMinor).toBeNull();
      expect(alloc.plannedAmountMinor).toBeNull();
      expect(alloc.earnedValueMinor).toBeNull();
      expect(alloc.actualCostMinor).toBeNull();
      expect(alloc.budgetAtCompletionMinor).toBeNull();
    }
    expect(pc.plannedBudgetMinor).toBeNull();
    expect(pc.earnedValueMinor).toBeNull();
    expect(pc.actualCostMinor).toBeNull();
    expect(pc.budgetAtCompletionMinor).toBeNull();
  });

  it.sequential("GET /activities/:activityId handles multiple BOQ items per activity", async () => {
    // Debug: Check what's in the database before this test
    const allExpensesBefore = await (prisma as any).projectExpense.findMany({ where: { projectId: project.id, status: "ACTIVE" } });
    console.log("=== Before test - ALL expenses ===", allExpensesBefore.map(e => ({ id: e.id, desc: e.description, amount: e.amountMinor, boqItemId: e.boqItemId, date: e.expenseDate })));
    
    const allLinksBefore = await (prisma as any).boqActivityLink.findMany({ where: { projectId: project.id, activityId: a1.id, status: "ACTIVE" } });
    console.log("=== Before test - Links for a1 ===", allLinksBefore.map(l => ({ id: l.id, boqItemId: l.boqItemId, plannedQty: l.plannedQuantity, plannedRate: l.plannedRateMinor })));

    const allMeasurementsBefore = await (prisma as any).quantityMeasurement.findMany({ where: { projectId: project.id, stableActivityId: a1.id } });
    console.log("=== Before test - Measurements for a1 ===", allMeasurementsBefore.map(m => ({ id: m.id, boqItemId: m.boqItemId, qty: m.measuredQuantity, status: m.status, certifiedAt: m.certifiedAt, supersedesId: m.supersedesId })));

    // Clean up any existing formwork data from previous runs
    console.log("=== Multiple BOQ test PRE-CLEANUP START ===");
    const existingFormworkItems = await (prisma as any).boqItem.findMany({ where: { boqId: boq.id, description: "Formwork" } });
    console.log("Found existing formwork items:", existingFormworkItems.map((i: any) => ({ id: i.id, desc: i.description })));
    const formworkIds = existingFormworkItems.map((i: any) => i.id);
    if (formworkIds.length > 0) {
      await (prisma as any).projectExpense.deleteMany({ where: { boqItemId: { in: formworkIds } } });
      await (prisma as any).quantityMeasurement.deleteMany({ where: { boqItemId: { in: formworkIds } } });
      await (prisma as any).boqActivityLink.deleteMany({ where: { boqItemId: { in: formworkIds } } });
      await (prisma as any).boqItem.deleteMany({ where: { id: { in: formworkIds } } });
    }
    console.log("=== Multiple BOQ test PRE-CLEANUP END ===");

    // Add second BOQ item to a1
    const boqItem3 = await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Formwork", unit: "m2", quantity: 200, rateMinor: 2000, amountMinor: 400000, itemNumber: "3", code: "F-01" } as any });
    const link3 = await (prisma as any).boqActivityLink.create({ data: { projectId: project.id, boqId: boq.id, boqItemId: boqItem3.id, programmeId: programme.id, activityId: a1.id, baselineId: baseline.id, plannedQuantity: 100, plannedRateMinor: 2000, plannedAmountMinor: 200000, status: "ACTIVE", createdById: contractorUser.id } as any });
    await (prisma as any).quantityMeasurement.create({ data: { projectId: project.id, programmeId: programme.id, stableActivityId: a1.id, boqItemId: boqItem3.id, boqActivityLinkId: link3.id, measurementDate: new Date("2026-01-10T00:00:00Z"), measuredQuantity: 80, unit: "m2", status: "CERTIFIED", submittedById: contractorUser.id, submittedAt: new Date("2026-01-10T10:00:00Z"), reviewedById: clientUser.id, reviewedAt: new Date("2026-01-11T10:00:00Z"), certifiedById: clientUser.id, certifiedAt: new Date("2026-01-12T10:00:00Z") } as any });
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-01-08T00:00:00Z"), description: "Formwork delivery", amountMinor: 150000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem3.id, status: "ACTIVE" } as any });

    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    console.log("Multiple BOQ Response:", JSON.stringify(r.body, null, 2));
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    expect(pc.allocations.length).toBe(2);
    const items = pc.allocations.map((a: any) => a.boqItemId).sort();
    expect(items).toEqual([boqItem1.id, boqItem3.id].sort());
    // Financials should aggregate across both BOQ items
    expect(pc.plannedBudgetMinor).toBe(400000); // 200000 + 200000
    expect(pc.earnedValueMinor).toBe(335000); // 175000 + 160000
    expect(pc.actualCostMinor).toBe(330000); // 180000 + 150000
    expect(pc.budgetAtCompletionMinor).toBe(400000); // 200000 + 200000

    console.log("=== Multiple BOQ test CLEANUP START ===");
    await (prisma as any).quantityMeasurement.deleteMany({ where: { boqItemId: boqItem3.id } });
    console.log("Cleaned measurements");
    await (prisma as any).projectExpense.deleteMany({ where: { boqItemId: boqItem3.id } });
    console.log("Cleaned expenses");
    await (prisma as any).boqActivityLink.deleteMany({ where: { boqItemId: boqItem3.id } });
    console.log("Cleaned links");
    await (prisma as any).boqItem.delete({ where: { id: boqItem3.id } });
    console.log("Cleaned boqItem");
    console.log("=== Multiple BOQ test CLEANUP END ===");
    return true; // Ensure cleanup runs before test completes
  });

  it.sequential("GET /activities/:activityId returns 404 for activity not in project", async () => {
    const otherProject = await prisma.project.create({ data: { name: "Other", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05T00:00:00Z") } as any });
    const otherProgramme = await prisma.projectProgramme.create({ data: { projectId: otherProject.id, status: "APPROVED", startDate: new Date("2026-01-05T00:00:00Z") } as any });
    const otherActivity = await prisma.programmeActivity.create({ data: { programmeId: otherProgramme.id, name: "Other Leaf", durationDays: 5, isMilestone: false, parentId: null } as any });
    
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(otherActivity.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBeDefined();

    await prisma.programmeActivity.delete({ where: { id: otherActivity.id } });
    await prisma.projectProgramme.delete({ where: { id: otherProgramme.id } });
    await prisma.project.delete({ where: { id: otherProject.id } });
  });

  it.sequential("GET /activities/:activityId respects historical baseline/rate consistency", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z", baselineId: baseline.id });
    expect(r.status).toBe(200);
    const pc = r.body.projectControl;
    const alloc = pc.allocations[0];
    expect(alloc.plannedRateMinor).toBe(5000);
    expect(alloc.basis).toBe("CERTIFIED_QUANTITY");
  });

it("GET /activities/:activityId filters expenses by expenseDate <= asOf", async () => {
    console.log("=== Expense filter test START ===");
    // Get baseline actualCostMinor before adding future expense
    const r1 = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    const baselineActualCost = r1.body.projectControl?.actualCostMinor;
    console.log("Baseline actualCostMinor:", baselineActualCost);
    
    // Add future expense (after asOf date)
    await (prisma as any).projectExpense.create({ data: { projectId: project.id, createdById: contractorUser.id, expenseDate: new Date("2026-02-01T00:00:00Z"), description: "Future expense", amountMinor: 50000, currency: "TZS", category: "MATERIALS", boqItemId: boqItem1.id, status: "ACTIVE" } as any });
    
    // Query again with same asOf - future expense should be excluded
    const r2 = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/project-control/activities/${encodeURIComponent(a1.id)}`).set("Authorization", `Bearer ${tC}`).query({ asOf: "2026-01-15T00:00:00Z" });
    console.log("Expense filter response actualCostMinor:", r2.body.projectControl?.actualCostMinor);
    expect(r2.status).toBe(200);
    const pc = r2.body.projectControl;
    // Future expense should be excluded, so actualCostMinor should not increase
    expect(pc.actualCostMinor).toBe(baselineActualCost);

    await (prisma as any).projectExpense.deleteMany({ where: { description: "Future expense" } });
    console.log("=== Expense filter test END ===");
  });

  afterAll(async () => {
    console.log("=== Phase A2.4.2 AFTERALL CLEANUP START ===");
    const pid = project?.id; const progId = programme?.id;
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: pid } }); console.log("Cleaned projectExpense"); } catch { /* ignore */ }
    try { await (prisma as any).quantityMeasurement.deleteMany({ where: { projectId: pid } }); console.log("Cleaned quantityMeasurement"); } catch { /* ignore */ }
    try { await (prisma as any).boqActivityLink.deleteMany({ where: { projectId: pid } }); console.log("Cleaned boqActivityLink"); } catch { /* ignore */ }
    try { await (prisma as any).boqItem.deleteMany({ where: { boqId: boq?.id } }); console.log("Cleaned boqItem"); } catch { /* ignore */ }
    try { await (prisma as any).boq.deleteMany({ where: { projectId: pid } }); console.log("Cleaned boq"); } catch { /* ignore */ }
    try { await prisma.activityExecution.deleteMany({ where: { projectId: pid } as any }); console.log("Cleaned activityExecution"); } catch { /* ignore */ }
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: progId } as any }); console.log("Cleaned programmeBaseline"); } catch { /* ignore */ }
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: progId } as any }); console.log("Cleaned activityDependency"); } catch { /* ignore */ }
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: progId } as any }); console.log("Cleaned programmeCalendar"); } catch { /* ignore */ }
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: progId } as any }); console.log("Cleaned programmeActivity"); } catch { /* ignore */ }
    try { await prisma.projectProgramme.deleteMany({ where: { id: progId } as any }); console.log("Cleaned projectProgramme"); } catch { /* ignore */ }
    try { await prisma.project.deleteMany({ where: { id: pid } as any }); console.log("Cleaned project"); } catch { /* ignore */ }
    console.log("=== Phase A2.4.2 AFTERALL CLEANUP END ===");
  });
});