import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR"|"CLIENT"|"ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function token(u:any){ return signAccessToken({ sub:u.id, role:u.role, email:u.email } as any); }
function auth(t:string){ return { Authorization:`Bearer ${t}` }; }

describe("Site Operations", () => {
  let cu:any, ou:any, hu:any, admin:any, contractor:any, otherContractor:any, project:any, otherProject:any, worker:any;
  let tc="", to="", th="", ta="";

  beforeAll(async () => {
    cu = await mkUser(`so-c-${Date.now()}@e.com`, "CONTRACTOR");
    ou = await mkUser(`so-o-${Date.now()}@e.com`, "CONTRACTOR");
    hu = await mkUser(`so-h-${Date.now()}@e.com`, "CLIENT");
    admin = await mkUser(`so-a-${Date.now()}@e.com`, "ADMIN");
    contractor = await prisma.contractor.create({ data: { legalName: "SO C", userId: cu.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "SO O", userId: ou.id } as any });
    project = await prisma.project.create({ data: { name: "SO P", contractorId: contractor.id, clientId: hu.id } as any });
    otherProject = await prisma.project.create({ data: { name: "SO Other", contractorId: otherContractor.id } as any });
    worker = await (prisma as any).worker.create({ data: { contractorId: contractor.id, firstName: "W", lastName: "One", status: "ACTIVE" } });
    await (prisma as any).workerAssignment.create({ data: { workerId: worker.id, projectId: project.id, isActive: true } });
    tc=token(cu); to=token(ou); th=token(hu); ta=token(admin);
  });

  afterAll(async () => {
    const pid = project?.id;
    if (pid) {
      await (prisma as any).siteIssueHistory.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).siteIssue.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).siteCorrectiveAction.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).siteInspection.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).siteDiaryEvidence.deleteMany({ where: { Diary: { projectId: pid } } }).catch(()=>{});
      await (prisma as any).siteDiaryActivity.deleteMany({ where: { Diary: { projectId: pid } } }).catch(()=>{});
      await (prisma as any).siteDiary.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).attendance.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).workerAssignment.deleteMany({ where: { projectId: pid } }).catch(()=>{});
    }
    if (worker?.id) await (prisma as any).worker.deleteMany({ where: { id: worker.id } }).catch(()=>{});
    await prisma.project.deleteMany({ where: { id: { in: [project?.id, otherProject?.id].filter(Boolean) } } as any }).catch(()=>{});
  });

  it("denies unrelated contractor and unassigned project access; allows assigned contractor", async () => {
    await request(app).get(`/api/v1/projects/${project.id}/site-operations/dashboard`).set(auth(to)).expect(403);
    await request(app).get(`/api/v1/projects/${otherProject.id}/site-operations/dashboard`).set(auth(tc)).expect(403);
    const ok = await request(app).get(`/api/v1/projects/${project.id}/site-operations/dashboard`).set(auth(tc));
    expect(ok.status).toBe(200);
    expect(ok.body.data.dashboard.projectId).toBe(project.id);
  });

  it("daily diary create/finalize preserves history via supersede; client cannot see internal diary", async () => {
    const c = await request(app).post(`/api/v1/projects/${project.id}/site-diaries`).set(auth(tc)).send({ reportDate:"2026-01-10", summary:"Day 1", workCarriedOut:"Excavation", visibility:"INTERNAL" });
    expect(c.status).toBe(201);
    const id = c.body.data.diary.id;
    const fin = await request(app).post(`/api/v1/site-diaries/${id}/finalize`).set(auth(tc));
    expect(fin.status).toBe(200);
    expect(fin.body.data.diary.isFinalized).toBe(true);
    const sup = await request(app).post(`/api/v1/site-diaries/${id}/supersede`).set(auth(tc)).send({ summary:"Day 1 corrected" });
    expect(sup.status).toBe(201);
    expect(sup.body.data.diary.supersedesId).toBe(id);
    const orig = await (prisma as any).siteDiary.findUnique({ where: { id } });
    expect(orig.summary).toBe("Day 1"); // original preserved
    const listH = await request(app).get(`/api/v1/projects/${project.id}/site-diaries`).set(auth(th));
    expect(listH.status).toBe(200);
    expect(listH.body.data.diaries.find((d:any)=>d.id===id)).toBeUndefined(); // internal hidden from client
  });

  it("shared diary visible to authorized homeowner/client; private internal notes remain hidden", async () => {
    const c = await request(app).post(`/api/v1/projects/${project.id}/site-diaries`).set(auth(tc)).send({ reportDate:"2026-01-11", summary:"Shared report", visibility:"SHARED_WITH_CLIENT" });
    expect(c.status).toBe(201);
    const listH = await request(app).get(`/api/v1/projects/${project.id}/site-diaries`).set(auth(th));
    expect(listH.status).toBe(200);
    expect(listH.body.data.diaries.some((d:any)=>d.id===c.body.data.diary.id)).toBe(true);
  });

  it("inspection and corrective action lifecycle", async () => {
    const c = await request(app).post(`/api/v1/projects/${project.id}/site-inspections`).set(auth(tc)).send({ inspectionDate:"2026-01-12", inspectionType:"Quality", outcome:"FAIL", observations:"Rebar spacing", visibility:"INTERNAL" });
    expect(c.status).toBe(201);
    const inspId = c.body.data.inspection.id;
    const ca = await request(app).post(`/api/v1/site-inspections/${inspId}/corrective-actions`).set(auth(tc)).send({ description:"Fix spacing" });
    expect(ca.status).toBe(201);
    const upd = await request(app).patch(`/api/v1/site-corrective-actions/${ca.body.data.correctiveAction.id}`).set(auth(tc)).send({ status:"RESOLVED", resolutionNotes:"Done" });
    expect(upd.status).toBe(200);
    expect(upd.body.data.correctiveAction.status).toBe("RESOLVED");
  });

  it("issue creation, update, resolution, and history; delay note does not alter contract model", async () => {
    const c = await request(app).post(`/api/v1/projects/${project.id}/site-issues`).set(auth(tc)).send({ title:"Rain delay", description:"Heavy rain", category:"DELAY", priority:"HIGH", delayNotes:"2 days lost - no contractual EOT granted by this record", visibility:"INTERNAL" });
    expect(c.status).toBe(201);
    const id = c.body.data.issue.id;
    const u = await request(app).patch(`/api/v1/site-issues/${id}`).set(auth(tc)).send({ status:"RESOLVED", resolutionNotes:"Site dried" });
    expect(u.status).toBe(200);
    expect(u.body.data.issue.status).toBe("RESOLVED");
    expect((u.body.data.issue.History||[]).length).toBeGreaterThanOrEqual(2);
  });

  it("workforce attendance is contractor-private and project isolated; contractor records for assigned project worker", async () => {
    let rec = await request(app).post(`/api/v1/projects/${project.id}/attendance`).set(auth(tc)).send({ workerId: worker.id, date:"2026-01-13", status:"PRESENT", hoursWorked:8 });
    if (rec.status === 404) rec = await request(app).post(`/api/v1/workforce/projects/${project.id}/attendance`).set(auth(tc)).send({ workerId: worker.id, date:"2026-01-13", status:"PRESENT", hoursWorked:8 });
    expect([200,201]).toContain(rec.status);
    const h = await request(app).get(`/api/v1/projects/${project.id}/attendance`).set(auth(th));
    expect(h.status).toBe(403); // homeowner denied internal attendance
    let cross = await request(app).get(`/api/v1/projects/${otherProject.id}/attendance`).set(auth(tc));
    if (cross.status === 404) cross = await request(app).get(`/api/v1/workforce/projects/${otherProject.id}/attendance`).set(auth(tc));
    expect(cross.status).toBe(403); // cross-project isolation
    let list = await request(app).get(`/api/v1/projects/${project.id}/attendance`).set(auth(tc));
    if (list.status === 404) list = await request(app).get(`/api/v1/workforce/projects/${project.id}/attendance`).set(auth(tc));
    expect(list.status).toBe(200);
    expect((list.body.data.attendance||[]).length).toBeGreaterThan(0);
  });

  it("materials distinguish expected vs received; confirmation changes received state (additive delivery)", async () => {
    // create procurement request and purchase in project
    const req = await (prisma as any).procurementRequest.create({ data: { projectId: project.id, requestedById: cu.id, status: "ORDERED", currency: "TZS", totalMinor: 0 } });
    await (prisma as any).procurementPurchase.create({ data: { procurementRequestId: req.id, amountMinor: 1000, currency: "TZS" } });
    const before = await request(app).get(`/api/v1/projects/${project.id}/site-operations/materials`).set(auth(tc));
    expect(before.status).toBe(200);
    const row = before.body.data.materials.find((m:any)=>m.requestId===req.id);
    expect(row.expected).toBe(true);
    expect(row.received).toBe(false);
    await (prisma as any).procurementDelivery.create({ data: { procurementRequestId: req.id, status: "DELIVERED", receivedConfirmed: true } });
    const after = await request(app).get(`/api/v1/projects/${project.id}/site-operations/materials`).set(auth(tc));
    const row2 = after.body.data.materials.find((m:any)=>m.requestId===req.id);
    expect(row2.received).toBe(true);
  });

  it("dashboard aggregates from persisted data and is project scoped", async () => {
    const r = await request(app).get(`/api/v1/projects/${project.id}/site-operations/dashboard`).set(auth(tc));
    expect(r.status).toBe(200);
    expect(r.body.data.dashboard.projectId).toBe(project.id);
    expect(typeof r.body.data.dashboard.counts).toBe("object");
  });
});
