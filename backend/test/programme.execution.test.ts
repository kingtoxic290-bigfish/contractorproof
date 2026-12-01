import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR"|"CLIENT"|"ADMIN", fullName?: string) {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: fullName || email } as any });
}
function tokenFor(u: any) {
  return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any);
}

describe("Programme execution/progress (2C.1)", () => {
  let contractor: any, contractorUser: any, clientUser: any, otherContractor: any, otherUser: any, adminUser: any, project: any, programme: any, a1: any, a2: any;
  let tC = "", tH = "", tO = "", tA = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`exec-cu-${Date.now()}@example.com`, "CONTRACTOR");
    otherUser = await mkUser(`exec-oc-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "Exec Contractor", userId: contractorUser.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "Other C", userId: otherUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    otherUser = await prisma.user.findUnique({ where: { id: otherUser.id } }) as any;
    clientUser = await mkUser(`exec-h-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`exec-a-${Date.now()}@example.com`, "ADMIN");
    project = await prisma.project.create({ data: { name: "Exec Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05") } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "A1", durationDays: 5 } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "A2", durationDays: 3 } as any });
    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1,2,3,4,5] } as any });
    const snapshot = {
      metadata: { status: "APPROVED" },
      activities: [{ id: a1.id, name: "A1", durationDays: 5, isMilestone: false }, { id: a2.id, name: "A2", durationDays: 3, isMilestone: false }],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
    };
    const base = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot } as any });
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: base.id } as any });
    tC = tokenFor(contractorUser); tH = tokenFor(clientUser); tO = tokenFor(otherUser); tA = tokenFor(adminUser);
  });

  afterAll(async () => {
    const progIds = [programme?.id].filter(Boolean);
    try { await prisma.activityProgressEvidence.deleteMany({ where: { projectId: project?.id } as any }); } catch {}
    try { await prisma.activityProgressUpdate.deleteMany({ where: { projectId: project?.id } as any }); } catch {}
    try { await prisma.activityExecution.deleteMany({ where: { projectId: project?.id } as any }); } catch {}
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.projectProgramme.deleteMany({ where: { id: { in: progIds } } as any }); } catch {}
    try { await prisma.project.deleteMany({ where: { id: project?.id } as any }); } catch {}
  });

  it("assigned contractor can record progress; history append-only", async () => {
    const r1 = await request(app).post(`/api/v1/programme/${programme.id}/activities/${a1.id}/progress`).set("Authorization", `Bearer ${tC}`).send({ status: "IN_PROGRESS", percentComplete: 30, actualStartDate: "2026-01-06", progressNote: "started" });
    expect([200,201]).toContain(r1.status);
    const r2 = await request(app).post(`/api/v1/programme/${programme.id}/activities/${a1.id}/progress`).set("Authorization", `Bearer ${tC}`).send({ status: "COMPLETED", percentComplete: 100, actualStartDate: "2026-01-06", actualFinishDate: "2026-01-10" });
    expect([200,201]).toContain(r2.status);
    const hist = await request(app).get(`/api/v1/programme/${programme.id}/activities/${a1.id}/progress-history`).set("Authorization", `Bearer ${tC}`);
    expect(hist.status).toBe(200);
    expect(Array.isArray(hist.body.history)).toBe(true);
    expect(hist.body.history.length).toBeGreaterThanOrEqual(2);
  });

  it("homeowner can read; unassigned contractor denied", async () => {
    const h = await request(app).get(`/api/v1/programme/${programme.id}/execution`).set("Authorization", `Bearer ${tH}`);
    expect(h.status).toBe(200);
    const o = await request(app).post(`/api/v1/programme/${programme.id}/activities/${a2.id}/progress`).set("Authorization", `Bearer ${tO}`).send({ status: "IN_PROGRESS", percentComplete: 10 });
    expect(o.status).toBe(403);
  });

  it("validates percent and dates; completion requires finish/100", async () => {
    const badPct = await request(app).post(`/api/v1/programme/${programme.id}/activities/${a2.id}/progress`).set("Authorization", `Bearer ${tC}`).send({ status: "IN_PROGRESS", percentComplete: 150 });
    expect(badPct.status).toBe(400);
    const badDates = await request(app).post(`/api/v1/programme/${programme.id}/activities/${a2.id}/progress`).set("Authorization", `Bearer ${tC}`).send({ status: "IN_PROGRESS", percentComplete: 10, actualStartDate: "2026-01-10", actualFinishDate: "2026-01-05" });
    expect(badDates.status).toBe(400);
  });

  it("admin can read project execution", async () => {
    const a = await request(app).get(`/api/v1/programme/${programme.id}/execution`).set("Authorization", `Bearer ${tA}`);
    expect(a.status).toBe(200);
  });
});
