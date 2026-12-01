import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR"|"CLIENT"|"ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function tokenFor(u: any) { return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any); }
function auth(t: string) { return { Authorization: `Bearer ${t}` }; }

describe("Project finance (contractor-private) - procurement commitment eligibility", () => {
  let contractor: any, cu: any, otherC: any, ou: any, hu: any;
  let project: any, otherProject: any, boq: any;
  let reqDraft: any, reqQuoted: any, reqOrdered: any, reqDelivered: any, reqCancelled: any;
  let pDraft: any, pQuoted: any, pOrdered1: any, pOrdered2: any, pDelivered: any, pCancelled: any;
  let tc="", th="", to="";

  beforeAll(async () => {
    cu = await mkUser(`fin-c-${Date.now()}@e.com`, "CONTRACTOR");
    ou = await mkUser(`fin-o-${Date.now()}@e.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "Fin C", userId: cu.id } as any });
    otherC = await prisma.contractor.create({ data: { legalName: "Fin O", userId: ou.id } as any });
    cu = await prisma.user.findUnique({ where: { id: cu.id } }) as any;
    ou = await prisma.user.findUnique({ where: { id: ou.id } }) as any;
    hu = await mkUser(`fin-h-${Date.now()}@e.com`, "CLIENT");
    project = await prisma.project.create({ data: { name: "Fin P", contractorId: contractor.id, clientId: hu.id } as any });
    otherProject = await prisma.project.create({ data: { name: "Fin Other", contractorId: otherC.id, clientId: hu.id } as any });
    boq = await (prisma as any).boq.create({ data: { projectId: project.id, title: "B", status: "APPROVED", isOfficial: true, currency: "TZS", totalMinor: 100000 } });
    await (prisma as any).boqItem.create({ data: { boqId: boq.id, description: "Item1", unit: "m2", quantity: 1, rateMinor: 100000, amountMinor: 100000, sortOrder: 0 } });

    reqDraft = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "DRAFT", currency: "TZS", totalMinor: 0 } });
    reqQuoted = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "QUOTED", currency: "TZS", totalMinor: 0 } });
    reqOrdered = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "ORDERED", currency: "TZS", totalMinor: 0 } });
    reqDelivered = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "DELIVERED", currency: "TZS", totalMinor: 0 } });
    reqCancelled = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "CANCELLED", currency: "TZS", totalMinor: 0 } });
    await (prisma as any).procurementQuotation.create({ data: { procurementRequestId: reqQuoted.id, supplierName: "S", quotedAmountMinor: 7777, currency: "TZS", receivedById: cu.id } });

    pDraft = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqDraft.id, amountMinor: 9000, currency: "TZS" } });
    pQuoted = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqQuoted.id, amountMinor: 8000, currency: "TZS" } });
    pOrdered1 = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqOrdered.id, amountMinor: 30000, currency: "TZS" } });
    pOrdered2 = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqOrdered.id, amountMinor: 20000, currency: "TZS" } });
    pDelivered = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqDelivered.id, amountMinor: 15000, currency: "TZS" } });
    pCancelled = await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: reqCancelled.id, amountMinor: 50000, currency: "TZS" } });
    tc=tokenFor(cu); th=tokenFor(hu); to=tokenFor(ou);
  });

  afterAll(async () => {
    try { await (prisma as any).projectExpense.deleteMany({ where: { projectId: { in: [project?.id, otherProject?.id] } } }); } catch {}
    try { await (prisma as any).procurementQuotation.deleteMany({ where: { procurementRequestId: { in: [reqDraft?.id, reqQuoted?.id, reqOrdered?.id, reqDelivered?.id, reqCancelled?.id].filter(Boolean) } } }); } catch {}
    try { await (prisma as any).procurementPurchase.deleteMany({ where: { procurementRequestId: { in: [reqDraft?.id, reqQuoted?.id, reqOrdered?.id, reqDelivered?.id, reqCancelled?.id].filter(Boolean) } } }); } catch {}
    try { await (prisma as any).procurementRequest.deleteMany({ where: { id: { in: [reqDraft?.id, reqQuoted?.id, reqOrdered?.id, reqDelivered?.id, reqCancelled?.id].filter(Boolean) } } }); } catch {}
    try { await (prisma as any).boqItem.deleteMany({ where: { boqId: boq?.id } }); } catch {}
    try { await (prisma as any).boq.deleteMany({ where: { id: boq?.id } }); } catch {}
    try { await prisma.project.deleteMany({ where: { id: { in: [project?.id, otherProject?.id].filter(Boolean) } } as any }); } catch {}
  });

  async function overview(pid = project.id, t = tc) {
    const r = await request(app).get(`/api/v1/projects/${pid}/finance/overview`).set(auth(t));
    expect(r.status).toBe(200);
    return r.body.finance;
  }
  async function addExpense(body: any, pid = project.id, t = tc) {
    return request(app).post(`/api/v1/projects/${pid}/finance/expenses`).set(auth(t)).send({ expenseDate:"2026-01-10", description:"X", amountMinor: 1, currency:"TZS", category:"MAT", ...body });
  }

  // Genuine commitments = ORDERED + DELIVERED purchases only = 30000+20000+15000 = 65000
  const COMMITTED = 30000 + 20000 + 15000;

  it("1) DRAFT purchase/request is NOT a genuine commitment (proposed)", async () => {
    const f = await overview();
    expect(f.procurement.committedRequestStatuses).toEqual(["ORDERED","DELIVERED"]);
    expect(f.procurement.proposedOrQuotedRequestStatuses).toEqual(["DRAFT","QUOTED"]);
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED);
    expect(f.outstandingProcurementCommitmentsMinor).toBe(COMMITTED); // no linked expenses yet
    expect(f.statusMapping.proposedOrQuotedNotCommitted).toMatch(/DRAFT or QUOTED/i);
  });

  it("2) QUOTED purchase/request is NOT a genuine commitment; quoted amount remains separately identifiable", async () => {
    const f = await overview();
    expect(f.quotedProcurementMinor).toBe(7777); // quotation value, separate
    expect(f.procurement.quotedTotalMinor).toBe(7777);
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED); // excludes quoted purchase 8000
  });

  it("3) ORDERED purchase is a genuine commitment", async () => {
    const f = await overview();
    expect(f.procurement.committedPurchaseCount).toBe(3); // 2 ordered + 1 delivered
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED);
  });

  it("4) DELIVERED purchase remains a genuine commitment", async () => {
    const f = await overview();
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED); // includes delivered 15000
  });

  it("5) CANCELLED purchase/request is excluded", async () => {
    const f = await overview();
    expect(f.procurement.excludedRequestStatuses).toContain("CANCELLED");
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED); // excludes cancelled 50000
  });

  it("6a) full overlap — purchase fully represented by linked ACTIVE expense, no double counting", async () => {
    const r = await addExpense({ description:"Full P2", amountMinor: 20000, procurementPurchaseId: pOrdered2.id });
    expect(r.status).toBe(201);
    const f = await overview();
    expect(f.procurementCommitmentsMinor).toBe(COMMITTED);
    expect(f.commitmentAmountAlreadyRepresentedByExpensesMinor).toBe(20000);
    expect(f.outstandingProcurementCommitmentsMinor).toBe(COMMITTED - 20000);
    expect(f.totalConsumedOrReservedMinor).toBe(f.actualExpensesMinor + (COMMITTED - 20000));
  });

  it("6b) partial overlap — only outstanding balance remains", async () => {
    const r = await addExpense({ description:"Partial P1", amountMinor: 10000, procurementPurchaseId: pOrdered1.id });
    expect(r.status).toBe(201);
    const f = await overview();
    expect(f.commitmentAmountAlreadyRepresentedByExpensesMinor).toBe(30000); // 20000 + 10000
    expect(f.outstandingProcurementCommitmentsMinor).toBe(COMMITTED - 30000);
  });

  it("6c) excess/multiple linked expenses — excess remains actual, commitment capped (never below zero)", async () => {
    const r1 = await addExpense({ description:"Extra P1a", amountMinor: 15000, procurementPurchaseId: pOrdered1.id });
    const r2 = await addExpense({ description:"Extra P1b", amountMinor: 10000, procurementPurchaseId: pOrdered1.id });
    expect(r1.status).toBe(201); expect(r2.status).toBe(201);
    const f = await overview();
    // p1 linked 35000 > 30000 => represented capped at 30000 for p1; p2 still 20000
    expect(f.commitmentAmountAlreadyRepresentedByExpensesMinor).toBe(50000);
    expect(f.outstandingProcurementCommitmentsMinor).toBe(COMMITTED - 50000);
    expect(f.actualExpensesMinor).toBeGreaterThanOrEqual(55000);
    expect(f.totalConsumedOrReservedMinor).toBe(f.actualExpensesMinor + (COMMITTED - 50000));
  });

  it("7) remaining available budget reflects only genuine commitments; corrected/VOID excluded", async () => {
    const base = await overview();
    expect(base.remainingAvailableBudgetMinor).toBe(100000 - base.actualExpensesMinor - base.outstandingProcurementCommitmentsMinor);
    const c = await addExpense({ description:"To correct", amountMinor: 5000 });
    const afterAdd = await overview();
    expect(afterAdd.actualExpensesMinor).toBe(base.actualExpensesMinor + 5000);
    expect(afterAdd.remainingAvailableBudgetMinor).toBe(100000 - afterAdd.actualExpensesMinor - afterAdd.outstandingProcurementCommitmentsMinor);
    await request(app).post(`/api/v1/projects/${project.id}/finance/expenses/${c.body.expense.id}/correct`).set(auth(tc)).send({ amountMinor: 2000, correctionReason:"fix" }).expect(201);
    const afterCorr = await overview();
    expect(afterCorr.actualExpensesMinor).toBe(base.actualExpensesMinor + 2000);
    const v = await addExpense({ description:"To void", amountMinor: 700 });
    await (prisma as any).projectExpense.update({ where: { id: v.body.expense.id }, data: { status: "VOID" } });
    const afterVoid = await overview();
    expect(afterVoid.actualExpensesMinor).toBe(afterCorr.actualExpensesMinor);
  });

  it("rejects zero/negative amounts and protects correction/privacy rules", async () => {
    expect((await addExpense({ amountMinor: 0 })).status).toBe(400);
    expect((await addExpense({ amountMinor: -1 })).status).toBe(400);
    const c = await addExpense({ description:"once", amountMinor: 1234 });
    await request(app).post(`/api/v1/projects/${project.id}/finance/expenses/${c.body.expense.id}/correct`).set(auth(tc)).send({ amountMinor: 1111, correctionReason:"ok" }).expect(201);
    await request(app).post(`/api/v1/projects/${project.id}/finance/expenses/${c.body.expense.id}/correct`).set(auth(tc)).send({ amountMinor: 1112, correctionReason:"again" }).expect(400);
    await request(app).get(`/api/v1/projects/${project.id}/finance/expenses`).set(auth(th)).expect(403);
    await request(app).get(`/api/v1/projects/${project.id}/finance/overview`).set(auth(to)).expect(403);
  });
});
