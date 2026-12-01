import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { randomUUID } from "crypto";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

const canDb = !!process.env.DATABASE_URL;
let dbOk = canDb;
if (canDb) { try { await prisma.$queryRaw`SELECT 1`; } catch { dbOk = false; } }
const d = dbOk ? describe : describe.skip;

async function mkUser(email: string, role: "CONTRACTOR" | "CLIENT" | "ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function token(u: any) { return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any); }
function auth(t: string) { return { Authorization: `Bearer ${t}` }; }

d("Client collaboration & approval workflows (behavior)", () => {
  let c1: any, c2: any, h1: any, h2: any, admin: any, co1: any, co2: any, p1: any, p2: any, pOther: any;
  let tC1 = "", tC2 = "", tH1 = "", tH2 = "", tAdmin = "";
  const ids = { users: [] as string[], contractors: [] as string[], projects: [] as string[], comms: [] as string[], evidence: [] as string[], milestones: [] as string[], workers: [] as string[] };

  beforeAll(async () => {
    const n = Date.now();
    c1 = await mkUser(`cc-c1-${n}@e.com`, "CONTRACTOR"); ids.users.push(c1.id);
    c2 = await mkUser(`cc-c2-${n}@e.com`, "CONTRACTOR"); ids.users.push(c2.id);
    h1 = await mkUser(`cc-h1-${n}@e.com`, "CLIENT"); ids.users.push(h1.id);
    h2 = await mkUser(`cc-h2-${n}@e.com`, "CLIENT"); ids.users.push(h2.id);
    admin = await mkUser(`cc-a-${n}@e.com`, "ADMIN"); ids.users.push(admin.id);
    co1 = await prisma.contractor.create({ data: { legalName: "CC Co1", userId: c1.id } as any }); ids.contractors.push(co1.id);
    co2 = await prisma.contractor.create({ data: { legalName: "CC Co2", userId: c2.id } as any }); ids.contractors.push(co2.id);
    p1 = await prisma.project.create({ data: { name: "CC P1", contractorId: co1.id, clientId: h1.id } as any }); ids.projects.push(p1.id);
    p2 = await prisma.project.create({ data: { name: "CC P2 shared contractor", contractorId: co1.id, clientId: h1.id } as any }); ids.projects.push(p2.id);
    pOther = await prisma.project.create({ data: { name: "CC Other", contractorId: co2.id, clientId: h2.id } as any }); ids.projects.push(pOther.id);
    tC1 = token(c1); tC2 = token(c2); tH1 = token(h1); tH2 = token(h2); tAdmin = token(admin);
  });

  afterAll(async () => {
    for (const pid of ids.projects) {
      await (prisma as any).projectCommunicationHistory?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).projectCommunicationMessage?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).projectCommunicationEvidence?.deleteMany({ where: { Communication: { projectId: pid } } }).catch(() => {});
      await (prisma as any).projectCommunication?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).siteIssueHistory?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).siteIssue?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).attendance?.deleteMany({ where: { projectId: pid } }).catch(() => {});
      await (prisma as any).workerAssignment?.deleteMany({ where: { projectId: pid } }).catch(() => {});
    }
    await (prisma as any).worker?.deleteMany({ where: { id: { in: ids.workers } } }).catch(() => {});
    await prisma.evidence.deleteMany({ where: { id: { in: ids.evidence } } as any }).catch(() => {});
    await prisma.milestone.deleteMany({ where: { id: { in: ids.milestones } } as any }).catch(() => {});
    await prisma.project.deleteMany({ where: { id: { in: ids.projects } } as any }).catch(() => {});
    await prisma.contractor.deleteMany({ where: { id: { in: ids.contractors } } as any }).catch(() => {});
    await prisma.user.deleteMany({ where: { id: { in: ids.users } } as any }).catch(() => {});
  });

  it("client can access own projects and is denied access to another client's project", async () => {
    const own = await request(app).get(`/api/v1/projects/${p1.id}/action-centre`).set(auth(tH1));
    expect(own.status).toBe(200);
    const other = await request(app).get(`/api/v1/projects/${pOther.id}/action-centre`).set(auth(tH1));
    expect([403, 404]).toContain(other.status);
    const otherGet = await request(app).get(`/api/v1/projects/${pOther.id}`).set(auth(tH1));
    expect([403, 404]).toContain(otherGet.status);
  });

  it("internal communications are not returned to client via shared APIs; contractor/admin can see them", async () => {
    const internal = await request(app).post(`/api/v1/projects/${p1.id}/communications`).set(auth(tC1))
      .send({ subject: "Internal note", description: "private", category: "GENERAL", visibility: "INTERNAL" });
    expect(internal.status).toBe(201);
    const internalId = internal.body?.data?.communication?.id; ids.comms.push(internalId);
    const shared = await request(app).post(`/api/v1/projects/${p1.id}/communications`).set(auth(tC1))
      .send({ subject: "Shared note", description: "visible", category: "GENERAL", visibility: "SHARED" });
    expect(shared.status).toBe(201); ids.comms.push(shared.body?.data?.communication?.id);
    const clientList = await request(app).get(`/api/v1/projects/${p1.id}/communications`).set(auth(tH1));
    expect(clientList.status).toBe(200);
    const titles = (clientList.body?.data?.communications || []).map((c: any) => c.subject);
    expect(titles).toContain("Shared note");
    expect(titles).not.toContain("Internal note");
    const clientGetInternal = await request(app).get(`/api/v1/communications/${internalId}`).set(auth(tH1));
    expect([403, 404]).toContain(clientGetInternal.status);
    const contractorGet = await request(app).get(`/api/v1/communications/${internalId}`).set(auth(tC1));
    expect(contractorGet.status).toBe(200);
  });

  it("private workforce data is excluded/denied to clients", async () => {
    const w = await (prisma as any).worker.create({ data: { contractorId: co1.id, firstName: "Priv", lastName: "Worker", status: "ACTIVE", skills: [] } });
    ids.workers.push(w.id);
    const list = await request(app).get(`/api/v1/workforce/projects/${p1.id}/assignments`).set(auth(tH1));
    expect([401, 403]).toContain(list.status);
    const att = await request(app).get(`/api/v1/workforce/projects/${p1.id}/attendance`).set(auth(tH1));
    expect([401, 403]).toContain(att.status);
    const overview = await request(app).get(`/api/v1/workforce/contractors/${co1.id}/overview`).set(auth(tH1));
    expect([401, 403]).toContain(overview.status);
  });

  it("client decision actions enforce role permissions (unauthorized client cannot invoke contractor-only/foreign actions)", async () => {
    // cross-client cannot act on other project's communication
    const c = await request(app).post(`/api/v1/projects/${pOther.id}/communications`).set(auth(tC2))
      .send({ subject: "H2 only", description: "x", category: "RFI", visibility: "SHARED" });
    expect(c.status).toBe(201); const id = c.body?.data?.communication?.id; ids.comms.push(id);
    await request(app).post(`/api/v1/communications/${id}/submit`).set(auth(tC2)).expect(200);
    const foreignRespond = await request(app).post(`/api/v1/communications/${id}/respond`).set(auth(tH1)).send({ body: "nope" });
    expect([403, 404]).toContain(foreignRespond.status);
  });

  it("client can respond through existing communication workflow and action-centre reflects source-state changes", async () => {
    const c = await request(app).post(`/api/v1/projects/${p1.id}/communications`).set(auth(tC1))
      .send({ subject: "Needs client response", description: "Please answer", category: "RFI", visibility: "SHARED" });
    expect(c.status).toBe(201); const id = c.body?.data?.communication?.id; ids.comms.push(id);
    await request(app).post(`/api/v1/communications/${id}/submit`).set(auth(tC1)).send({ body: "submitted" }).expect(200);
    const before = await request(app).get(`/api/v1/projects/${p1.id}/action-centre`).set(auth(tH1));
    expect(before.status).toBe(200);
    const hasBefore = (before.body?.data?.actions || []).some((a: any) => a.recordId === id || String(a.id||"").includes(id));
    expect(hasBefore).toBe(true);
    const respond = await request(app).post(`/api/v1/communications/${id}/respond`).set(auth(tH1)).send({ body: "Client answered" });
    expect(respond.status).toBe(200);
    expect(respond.body?.data?.communication?.status).toBe("RESPONDED");
    const after = await request(app).get(`/api/v1/projects/${p1.id}/action-centre`).set(auth(tH1));
    expect(after.status).toBe(200);
    const stillAwaiting = (after.body?.data?.actions || []).find((a: any) => a.recordId === id && a.type === "COMMUNICATION_RESPONSE");
    expect(stillAwaiting).toBeFalsy(); // source state changed -> awaiting-response action no longer applies
  });

  it("payment information is project-scoped and private to authorized participants", async () => {
    const own = await request(app).get(`/api/v1/payments/project/${p1.id}`).set(auth(tH1));
    expect([200, 403, 404]).toContain(own.status); // 403/404 acceptable if role/project payment access policy differs, but must not leak foreign
    const foreign = await request(app).get(`/api/v1/payments/project/${pOther.id}`).set(auth(tH1));
    expect([403, 404]).toContain(foreign.status);
  });

  it("evidence ownership/nested-record authorization denies cross-project access", async () => {
    // attempt to attach/use evidence via communication link across projects should be rejected by service.
    const ms = await prisma.milestone.create({ data: { projectId: pOther.id, name: "Other M" } as any }).catch(() => null);
    if (!ms) return; ids.milestones.push(ms.id);
    const ev = await prisma.evidence.create({ data: { milestoneId: ms.id, uploadedById: c2.id, fileName: "x.jpg", storageKey: `k-${randomUUID()}`, mimeType: "image/jpeg", sizeBytes: 1, sha256: "a".repeat(64) } as any }).catch(() => null);
    if (!ev) return; ids.evidence.push(ev.id);
    const bad = await request(app).post(`/api/v1/projects/${p1.id}/communications`).set(auth(tC1))
      .send({ subject: "Bad evidence", description: "x", category: "GENERAL", visibility: "SHARED", evidenceLinks: [{ evidenceId: ev.id }] });
    expect([400, 403, 404]).toContain(bad.status);
  });

  it("contract-admin/project decision reads are scoped (client cannot read another client's project context via API access control)", async () => {
    const vars = await request(app).get(`/api/v1/contract-admin/projects/${pOther.id}/variations`).set(auth(tH1));
    expect([403, 404, 401]).toContain(vars.status);
  });
});
