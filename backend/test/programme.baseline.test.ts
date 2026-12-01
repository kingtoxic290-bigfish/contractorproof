import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR" | "CLIENT" | "ADMIN", fullName?: string) {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: fullName || email } as any });
}
function tokenFor(u: any) {
  return signAccessToken({ sub: u.id, role: u.role, email: u.email } as any);
}

function baselinePath(programmeId: string, baselineId?: string) {
  const base = `/api/v1/programme/programmes/${encodeURIComponent(programmeId)}/baselines`;
  return baselineId ? `${base}/${encodeURIComponent(baselineId)}/compare` : base;
}

describe("Programme baselines (Phase 3)", () => {
  let contractorUser: any, contractor: any, otherUser: any, otherContractor: any, clientUser: any, adminUser: any, project: any, programme: any, a1: any, a2: any;
  let tC = "", tH = "", tO = "", tA = "", currentBaselineId = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`bl-cu-${Date.now()}@example.com`, "CONTRACTOR");
    otherUser = await mkUser(`bl-oc-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "BL Contractor", userId: contractorUser.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "Other BL C", userId: otherUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    otherUser = await prisma.user.findUnique({ where: { id: otherUser.id } }) as any;
    clientUser = await mkUser(`bl-h-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`bl-a-${Date.now()}@example.com`, "ADMIN");
    project = await prisma.project.create({ data: { name: "BL Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05") } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Excavation", durationDays: 5, isMilestone: false, parentId: null } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Foundations", durationDays: 3, isMilestone: false, parentId: null } as any });
    await prisma.activityDependency.create({ data: { programmeId: programme.id, predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });
    const snapshot = {
      metadata: { name: "Approved baseline", status: "APPROVED", createdBy: contractorUser.id },
      activities: [
        { id: a1.id, name: "Excavation", durationDays: 5, isMilestone: false, parentId: null },
        { id: a2.id, name: "Foundations", durationDays: 3, isMilestone: false, parentId: null },
      ],
      dependencies: [{ predecessorId: a1.id, successorId: a2.id, type: "FS", offsetWorkingDays: 0 }],
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
      milestones: [],
      scheduledDates: {
        [a1.id]: { start: "2026-01-05", finish: "2026-01-11", totalFloat: 0, isCritical: true },
        [a2.id]: { start: "2026-01-12", finish: "2026-01-14", totalFloat: 0, isCritical: true },
      },
    };
    const base = await prisma.programmeBaseline.create({ data: { programmeId: programme.id, snapshot } as any });
    await prisma.projectProgramme.update({ where: { id: programme.id }, data: { currentApprovedBaselineId: base.id } as any });
    currentBaselineId = base.id;
    tC = tokenFor(contractorUser); tH = tokenFor(clientUser); tO = tokenFor(otherUser); tA = tokenFor(adminUser);
  });

  afterAll(async () => {
    const progIds = [programme?.id].filter(Boolean);
    try { await prisma.programmeBaseline.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.activityDependency.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.programmeCalendar.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.programmeActivity.deleteMany({ where: { programmeId: { in: progIds } } as any }); } catch {}
    try { await prisma.projectProgramme.deleteMany({ where: { id: { in: progIds } } as any }); } catch {}
    try { await prisma.project.deleteMany({ where: { id: project?.id } as any }); } catch {}
  });

  it("assigned contractor can capture a baseline from an approved programme", async () => {
    const r = await request(app).post(baselinePath(programme.id)).set("Authorization", `Bearer ${tC}`).send({ name: "Capture T0", description: "Baseline captured at tender" });
    expect(r.status).toBe(201);
    expect(r.body.baseline.id).toBeDefined();
    expect(r.body.baseline.snapshot.metadata.name).toBe("Capture T0");
    expect(r.body.baseline.snapshot.metadata.description).toBe("Baseline captured at tender");
    expect(r.body.baseline.snapshot.metadata.createdBy).toBe(contractorUser.id);
    expect(r.body.baseline.snapshot.activities.length).toBe(2);
    expect(r.body.baseline.snapshot.scheduledDates[a1.id].start).toContain("2026-01-05");
  });

  it("multiple baselines can be captured and listed", async () => {
    await request(app).post(baselinePath(programme.id)).set("Authorization", `Bearer ${tC}`).send({ name: "Baseline T1" });
    const list = await request(app).get(baselinePath(programme.id)).set("Authorization", `Bearer ${tC}`);
    expect(list.status).toBe(200);
    const names = list.body.baselines.map((b: any) => b.snapshot.metadata.name);
    expect(names).toContain("Capture T0");
    expect(names).toContain("Baseline T1");
    expect(list.body.currentApprovedBaselineId).toBeDefined();
  });

  it("client can read baselines", async () => {
    const r = await request(app).get(baselinePath(programme.id)).set("Authorization", `Bearer ${tH}`);
    expect(r.status).toBe(200);
    expect(Array.isArray(r.body.baselines)).toBe(true);
  });

  it("unassigned contractor cannot create a baseline", async () => {
    const r = await request(app).post(baselinePath(programme.id)).set("Authorization", `Bearer ${tO}`).send({ name: "Should fail" });
    expect(r.status).toBe(403);
  });

  it("baseline creation requires an approved programme", async () => {
    const draftProject = await prisma.project.create({ data: { name: "BL Draft Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-02-01") } as any });
    const draft = await prisma.projectProgramme.create({ data: { projectId: draftProject.id, status: "DRAFT", startDate: new Date("2026-02-01") } as any });
    const r = await request(app).post(baselinePath(draft.id)).set("Authorization", `Bearer ${tC}`).send({ name: "Draft baseline" });
    expect(r.status).toBe(400);
    expect(r.body.error).toBe("PROGRAMME_NOT_APPROVED");
    await prisma.projectProgramme.delete({ where: { id: draft.id } });
    await prisma.project.delete({ where: { id: draftProject.id } });
  });

  it("capturing a baseline does not modify existing baselines (immutability)", async () => {
    const before = await prisma.programmeBaseline.findUnique({ where: { id: currentBaselineId } });
    const beforeSnap = JSON.stringify(before!.snapshot);
    await request(app).post(baselinePath(programme.id)).set("Authorization", `Bearer ${tC}`).send({ name: "Rebaseline candidate" });
    const after = await prisma.programmeBaseline.findUnique({ where: { id: currentBaselineId } });
    expect(JSON.stringify(after!.snapshot)).toBe(beforeSnap);
    const list = await request(app).get(baselinePath(programme.id)).set("Authorization", `Bearer ${tC}`);
    expect(list.body.baselines.length).toBeGreaterThanOrEqual(3);
  });

  it("compare baseline returns per-activity variance and project summary", async () => {
    await prisma.activityExecution.create({
      data: {
        programmeId: programme.id,
        projectId: project.id,
        stableActivityId: a2.id,
        baselineId: currentBaselineId,
        status: "COMPLETED",
        percentComplete: 100,
        actualStartDate: new Date("2026-01-13"),
        actualFinishDate: new Date("2026-01-16"),
        remainingDurationDays: 0,
      } as any,
    });
    const r = await request(app).get(baselinePath(programme.id, currentBaselineId)).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.baselineId).toBe(currentBaselineId);
    expect(r.body.activitySummary.total).toBeGreaterThanOrEqual(2);
    const row = r.body.activities.find((x: any) => x.stableActivityId === a2.id);
    expect(row).toBeDefined();
    // actual finish is later than baseline finish -> delayed
    expect(row.status).toBe("delayed");
    expect(row.actualFinishVarianceCalendarDays).toBeGreaterThan(0);
    expect(r.body.overallFinishVarianceCalendarDays).toBeDefined();
    expect(r.body.baselineId).toBeDefined();
    expect(r.body.baselineId.length).toBeGreaterThan(0);
  });

  it("compare baseline respects permission boundaries", async () => {
    const r = await request(app).get(baselinePath(programme.id, currentBaselineId)).set("Authorization", `Bearer ${tO}`);
    expect(r.status).toBe(403);
  });
});
