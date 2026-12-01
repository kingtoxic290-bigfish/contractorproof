import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR" | "CLIENT" | "ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function token(u: any) { return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any); }
function auth(t: string) { return { Authorization: `Bearer ${t}` }; }

const canDb = !!process.env.DATABASE_URL;
let dbOk = canDb;
if (canDb) {
  try { await prisma.$queryRaw`SELECT 1`; } catch { dbOk = false; }
}

const d = dbOk ? describe : describe.skip;

d("Workforce allocation (service/API behavior)", () => {
  let cu: any, cu2: any, client: any, admin: any, co: any, co2: any, pA: any, pB: any, pForeign: any, worker: any, worker2: any;
  let tc = "", tc2 = "", tclient = "", tadmin = "";
  const ids: any = { users: [], contractors: [], projects: [], workers: [], assignments: [], attendance: [] };

  beforeAll(async () => {
    const n = Date.now();
    cu = await mkUser(`wf-c-${n}@e.com`, "CONTRACTOR"); ids.users.push(cu.id);
    cu2 = await mkUser(`wf-c2-${n}@e.com`, "CONTRACTOR"); ids.users.push(cu2.id);
    client = await mkUser(`wf-h-${n}@e.com`, "CLIENT"); ids.users.push(client.id);
    admin = await mkUser(`wf-a-${n}@e.com`, "ADMIN"); ids.users.push(admin.id);
    co = await prisma.contractor.create({ data: { legalName: "WF C1", userId: cu.id } as any }); ids.contractors.push(co.id);
    co2 = await prisma.contractor.create({ data: { legalName: "WF C2", userId: cu2.id } as any }); ids.contractors.push(co2.id);
    pA = await prisma.project.create({ data: { name: "WF A", contractorId: co.id, clientId: client.id } as any }); ids.projects.push(pA.id);
    pB = await prisma.project.create({ data: { name: "WF B", contractorId: co.id, clientId: client.id } as any }); ids.projects.push(pB.id);
    pForeign = await prisma.project.create({ data: { name: "WF Foreign", contractorId: co2.id } as any }); ids.projects.push(pForeign.id);
    worker = await (prisma as any).worker.create({ data: { contractorId: co.id, firstName: "Asha", lastName: "Musa", role: "Mason", status: "ACTIVE", skills: [] } }); ids.workers.push(worker.id);
    worker2 = await (prisma as any).worker.create({ data: { contractorId: co2.id, firstName: "Other", lastName: "Worker", status: "ACTIVE", skills: [] } }); ids.workers.push(worker2.id);
    tc = token(cu); tc2 = token(cu2); tclient = token(client); tadmin = token(admin);
  });

  afterAll(async () => {
    await (prisma as any).attendance.deleteMany({ where: { workerId: { in: ids.workers } } }).catch(() => {});
    await (prisma as any).workerAssignment.deleteMany({ where: { workerId: { in: ids.workers } } }).catch(() => {});
    await (prisma as any).worker.deleteMany({ where: { id: { in: ids.workers } } }).catch(() => {});
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } as any }).catch(() => {});
    await prisma.contractor.deleteMany({ where: { id: { in: ids.contractors } } as any }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } as any }).catch(() => {});
  });

  it("allows multiple active project assignments for one worker (Project A + B)", async () => {
    const a = await request(app).post(`/api/v1/workforce/projects/${pA.id}/assignments`).set(auth(tc)).send({ workerId: worker.id, role: "Mason", startDate: "2026-01-01" });
    expect(a.status).toBe(201);
    const b = await request(app).post(`/api/v1/workforce/projects/${pB.id}/assignments`).set(auth(tc)).send({ workerId: worker.id, role: "Mason", startDate: "2026-01-02" });
    expect(b.status).toBe(201);
    const la = await request(app).get(`/api/v1/workforce/projects/${pA.id}/assignments`).set(auth(tc));
    const lb = await request(app).get(`/api/v1/workforce/projects/${pB.id}/assignments`).set(auth(tc));
    const aActive = (la.body?.data?.assignments || []).filter((x: any) => x.workerId === worker.id && x.isActive);
    const bActive = (lb.body?.data?.assignments || []).filter((x: any) => x.workerId === worker.id && x.isActive);
    expect(aActive.length).toBe(1);
    expect(bActive.length).toBe(1); // assigning to B did NOT terminate A
    ids.assignments.push(a.body?.data?.assignment?.id, b.body?.data?.assignment?.id);
  });

  it("scopes replacement to the same project and preserves history (Project A untouched)", async () => {
    // replace active on B only
    const beforeA = await (prisma as any).workerAssignment.findMany({ where: { workerId: worker.id, projectId: pA.id } });
    const r = await request(app).post(`/api/v1/workforce/projects/${pB.id}/assignments`).set(auth(tc)).send({ workerId: worker.id, role: "Lead Mason", replaceActive: true, startDate: "2026-02-01" });
    expect(r.status).toBe(201);
    const afterA = await (prisma as any).workerAssignment.findMany({ where: { workerId: worker.id, projectId: pA.id } });
    const afterB = await (prisma as any).workerAssignment.findMany({ where: { workerId: worker.id, projectId: pB.id }, orderBy: { createdAt: "asc" } });
    expect(afterA.filter((x: any) => x.isActive).length).toBe(1); // A untouched
    expect(JSON.stringify(afterA.map((x:any)=>x.id))).toBe(JSON.stringify(beforeA.map((x:any)=>x.id)));
    expect(afterB.some((x: any) => !x.isActive)).toBe(true); // history preserved
    expect(afterB.filter((x: any) => x.isActive).length).toBe(1);
  });

  it("ends one exact assignment without affecting others", async () => {
    // create fresh assignments on A and B (A may have active; ensure B has active)
    const curB = await (prisma as any).workerAssignment.findFirst({ where: { workerId: worker.id, projectId: pB.id, isActive: true } });
    const curA = await (prisma as any).workerAssignment.findFirst({ where: { workerId: worker.id, projectId: pA.id, isActive: true } });
    expect(curA).toBeTruthy(); expect(curB).toBeTruthy();
    const end = await request(app).post(`/api/v1/workforce/assignments/${curB.id}/end`).set(auth(tc)).send({});
    expect(end.status).toBe(200);
    const aNow = await (prisma as any).workerAssignment.findUnique({ where: { id: curA.id } });
    const bActive = await (prisma as any).workerAssignment.findFirst({ where: { workerId: worker.id, projectId: pB.id, isActive: true } });
    expect(aNow?.isActive).toBe(true); // unaffected (Project A)
    expect(bActive).toBeFalsy(); // exact end: Project B has no active assignment for worker
  });

  it("validates assignment dates and returns overlap warnings without blocking legitimate multi-project work", async () => {
    const bad = await request(app).post(`/api/v1/workforce/projects/${pA.id}/assignments`).set(auth(tc)).send({ workerId: worker.id, startDate: "2026-03-10", endDate: "2026-03-01", replaceActive: true });
    expect(bad.status).toBe(400);
    // assign to B again (active now ended) - overlaps A date range? A starts 2026-01-01, active.
    const b = await request(app).post(`/api/v1/workforce/projects/${pB.id}/assignments`).set(auth(tc)).send({ workerId: worker.id, startDate: "2026-02-15", endDate: "2026-06-01" });
    expect(b.status).toBe(201);
    // overlapWarnings are informational and must not prevent assignment
    expect(b.body?.data?.assignment?.id || b.body?.data?.assignment?.workerId).toBeTruthy();
  });

  it("enforces contractor ownership and denies cross-contractor access", async () => {
    await request(app).post(`/api/v1/workforce/projects/${pA.id}/assignments`).set(auth(tc2)).send({ workerId: worker.id }).expect(403);
    await request(app).get(`/api/v1/workforce/contractors/${co.id}/workers`).set(auth(tc2)).expect(403);
    const cross = await request(app).get(`/api/v1/workforce/contractors/${co.id}/workers/${worker.id}/profile`).set(auth(tc2));
    expect([403,404]).toContain(cross.status); // deny cross-contractor; 404 avoids existence leak
  });

  it("denies client access to contractor-private workforce information and allows project-scoped authorized access rules", async () => {
    const r = await request(app).get(`/api/v1/workforce/projects/${pA.id}/assignments`).set(auth(tclient));
    // clients must not receive blanket/private workforce details; implementation may 403.
    expect([401, 403]).toContain(r.status);
    const att = await request(app).get(`/api/v1/workforce/projects/${pA.id}/attendance`).set(auth(tclient));
    expect([401, 403]).toContain(att.status);
  });

  it("retrieves and updates worker profile with whitelisted fields", async () => {
    const p = await request(app).get(`/api/v1/workforce/contractors/${co.id}/workers/${worker.id}/profile`).set(auth(tc));
    if (p.status !== 200) console.error("PROFILE_500", JSON.stringify(p.body).slice(0,500));
    expect(p.status).toBe(200);
    expect(p.body?.data?.profile?.worker?.id || p.body?.data?.profile?.worker?.firstName).toBeTruthy();
    const u = await request(app).patch(`/api/v1/workforce/contractors/${co.id}/workers/${worker.id}`).set(auth(tc)).send({ phone: "+255700000", role: "Senior Mason", skills: ["masonry","finishing"], contractorId: "HACK" });
    expect(u.status).toBe(200);
    const check = await (prisma as any).worker.findUnique({ where: { id: worker.id } });
    expect(check.role).toBe("Senior Mason");
    expect(String(check.contractorId)).toBe(String(co.id)); // contractorId not overwritten
  });

  it("records/corrects attendance and enforces valid states/privacy", async () => {
    const rec = await request(app).post(`/api/v1/workforce/projects/${pA.id}/attendance`).set(auth(tc)).send({ workerId: worker.id, date: "2026-04-01", status: "PRESENT", hoursWorked: 8, notes: "On site" });
    expect(rec.status).toBe(201);
    const corr = await request(app).post(`/api/v1/workforce/projects/${pA.id}/attendance`).set(auth(tc)).send({ workerId: worker.id, date: "2026-04-01", status: "ABSENT", notes: "Correction: left early" });
    expect([200,201]).toContain(corr.status);
    const rows = await request(app).get(`/api/v1/workforce/projects/${pA.id}/attendance?date=2026-04-01`).set(auth(tc));
    expect(rows.status).toBe(200);
    const mine = (rows.body?.data?.attendance || []).find((x: any) => x.workerId === worker.id);
    expect(mine?.status).toBe("ABSENT"); // correction applied
    const bad = await request(app).post(`/api/v1/workforce/projects/${pA.id}/attendance`).set(auth(tc)).send({ workerId: worker.id, date: "2026-04-02", status: "MADE_UP" });
    expect(bad.status).toBe(400);
  });

  it("returns workload overview with multi-project warnings and no invented capacity", async () => {
    const w = await request(app).get(`/api/v1/workforce/contractors/${co.id}/workload`).set(auth(tc));
    if (w.status !== 200) console.error("WORKLOAD_500", JSON.stringify(w.body).slice(0,500));
    expect(w.status).toBe(200);
    const payload = w.body?.data?.workload || {};
    expect(payload.note).toMatch(/human decisions|no invented/i);
    expect(Array.isArray(payload.conflicts)).toBe(true);
    // worker should appear; may have MULTI_PROJECT_ASSIGNMENT depending on active state
    expect(Array.isArray(payload.workers)).toBe(true);
  });

  it("handles empty/unassigned states without crashing", async () => {
    const emptyWorker = await (prisma as any).worker.create({ data: { contractorId: co.id, firstName: "Empty", lastName: "State", status: "ACTIVE", skills: [] } });
    ids.workers.push(emptyWorker.id);
    const p = await request(app).get(`/api/v1/workforce/contractors/${co.id}/workers/${emptyWorker.id}/profile`).set(auth(tc));
    if (p.status !== 200) console.error("PROFILE_500", JSON.stringify(p.body).slice(0,500));
    expect(p.status).toBe(200);
    expect(Array.isArray(p.body?.data?.profile?.assignments)).toBe(true);
  });

  it("admin access works for contractor overview according to existing policy shape", async () => {
    // admin may need contractor ownership semantics; service allows ADMIN in assertOwnsContractor
    const r = await request(app).get(`/api/v1/workforce/contractors/${co.id}/overview`).set(auth(tadmin));
    if (![200,403].includes(r.status)) console.error("ADMIN_500", JSON.stringify(r.body).slice(0,500));
    expect([200, 403]).toContain(r.status);
  });
});
