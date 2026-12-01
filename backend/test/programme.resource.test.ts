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

describe("Resource management (Phase 4)", () => {
  let contractorUser: any, contractor: any, otherUser: any, otherContractor: any, clientUser: any, adminUser: any, project: any, programme: any, a1: any, a2: any;
  let tC = "", tH = "", tO = "", tA = "";

  beforeAll(async () => {
    contractorUser = await mkUser(`rc-cu-${Date.now()}@example.com`, "CONTRACTOR");
    otherUser = await mkUser(`rc-oc-${Date.now()}@example.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "RC Contractor", userId: contractorUser.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "Other RC", userId: otherUser.id } as any });
    contractorUser = await prisma.user.findUnique({ where: { id: contractorUser.id } }) as any;
    otherUser = await prisma.user.findUnique({ where: { id: otherUser.id } }) as any;
    clientUser = await mkUser(`rc-h-${Date.now()}@example.com`, "CLIENT");
    adminUser = await mkUser(`rc-a-${Date.now()}@example.com`, "ADMIN");
    project = await prisma.project.create({ data: { name: "RC Project", contractorId: contractor.id, clientId: clientUser.id, contractStartDate: new Date("2026-01-05") } as any });
    programme = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date("2026-01-05") } as any });
    a1 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Excavation", durationDays: 5, isMilestone: false, parentId: null } as any });
    a2 = await prisma.programmeActivity.create({ data: { programmeId: programme.id, name: "Foundations", durationDays: 3, isMilestone: false, parentId: null } as any });
    await prisma.programmeCalendar.create({ data: { programmeId: programme.id, timezone: "UTC", workingDays: [1, 2, 3, 4, 5] } as any });
    tC = tokenFor(contractorUser); tH = tokenFor(clientUser); tO = tokenFor(otherUser); tA = tokenFor(adminUser);
  });

  afterAll(async () => {
    const ids = [project?.id, programme?.id, a1?.id, a2?.id].filter(Boolean);
    try { await prisma.resourceAllocation.deleteMany({ where: { projectId: { in: ids as string[] } } } as any); } catch {}
    try { await prisma.equipment.deleteMany({ where: { contractorId: { in: [contractor?.id, otherContractor?.id].filter(Boolean) as string[] } } } as any); } catch {}
    try { await prisma.teamMember.deleteMany() } catch {}
    try { await prisma.team.deleteMany({ where: { contractorId: { in: [contractor?.id, otherContractor?.id].filter(Boolean) as string[] } } } as any); } catch {}
    try { await prisma.resourceUnavailability.deleteMany() } catch {}
    try { await prisma.resourceCalendar.deleteMany() } catch {}
    try { await prisma.programmeActivity.deleteMany({ where: { id: { in: [a1?.id, a2?.id].filter(Boolean) as string[] } } } as any); } catch {}
    try { await prisma.projectProgramme.delete({ where: { id: programme?.id } } as any); } catch {}
    try { await prisma.project.delete({ where: { id: project?.id } } as any); } catch {}
  });

  it("contractor can create and list equipment", async () => {
    const r = await request(app).post(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/equipment`).set("Authorization", `Bearer ${tC}`).send({ name: "Excavator 20T", type: "excavator", unit: "hour", hourlyRateMinor: 150000, dailyRateMinor: 1200000 });
    expect(r.status).toBe(201);
    expect(r.body.data.equipment.id).toBeDefined();
    expect(r.body.data.equipment.name).toBe("Excavator 20T");

    const list = await request(app).get(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/equipment`).set("Authorization", `Bearer ${tC}`);
    expect(list.status).toBe(200);
    expect(list.body.data.equipment.length).toBeGreaterThanOrEqual(1);
  });

  it("other contractor cannot create equipment for this contractor", async () => {
    const r = await request(app).post(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/equipment`).set("Authorization", `Bearer ${tO}`).send({ name: "Stolen excavator", type: "excavator" });
    expect(r.status).toBe(403);
  });

  it("contractor can create and list teams", async () => {
    const r = await request(app).post(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/teams`).set("Authorization", `Bearer ${tC}`).send({ name: "Earthworks Team", description: "Excavation crew" });
    expect(r.status).toBe(201);
    expect(r.body.data.team.id).toBeDefined();

    const list = await request(app).get(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/teams`).set("Authorization", `Bearer ${tC}`);
    expect(list.status).toBe(200);
    expect(list.body.data.teams.length).toBeGreaterThanOrEqual(1);
  });

  it("contractor can allocate a worker to an activity", async () => {
    const worker = await prisma.worker.create({ data: { contractorId: contractor.id, firstName: "John", lastName: "Builder", role: "labourer", skills: ["concrete"], status: "ACTIVE" } as any });
    const r = await request(app).post(`/api/v1/projects/${encodeURIComponent(project.id)}/allocations`).set("Authorization", `Bearer ${tC}`).send({
      activityId: a1.id,
      resourceType: "WORKER",
      resourceId: worker.id,
      plannedStartDate: "2026-01-05",
      plannedFinishDate: "2026-01-11",
      allocationUnits: 1,
      allocationPercent: 100,
      plannedHours: 40,
      role: "labourer",
    });
    expect(r.status).toBe(201);
    expect(r.body.data.allocation.id).toBeDefined();

    const allocs = await request(app).get(`/api/v1/activities/${encodeURIComponent(a1.id)}/allocations`).set("Authorization", `Bearer ${tC}`);
    expect(allocs.status).toBe(200);
    expect(allocs.body.data.allocations.length).toBeGreaterThanOrEqual(1);
  });

  it("contractor can allocate equipment to an activity", async () => {
    const eq = await request(app).post(`/api/v1/contractors/${encodeURIComponent(contractor.id)}/equipment`).set("Authorization", `Bearer ${tC}`).send({ name: "Roller", type: "compactor", unit: "day" });
    const eqId = eq.body.data.equipment.id;
    const r = await request(app).post(`/api/v1/projects/${encodeURIComponent(project.id)}/allocations`).set("Authorization", `Bearer ${tC}`).send({
      activityId: a2.id,
      resourceType: "EQUIPMENT",
      resourceId: eqId,
      plannedStartDate: "2026-01-12",
      plannedFinishDate: "2026-01-14",
      allocationUnits: 1,
      plannedHours: 24,
    });
    expect(r.status).toBe(201);

    const resAllocs = await request(app).get(`/api/v1/resources/EQUIPMENT/${encodeURIComponent(eqId)}/allocations`).set("Authorization", `Bearer ${tC}`);
    expect(resAllocs.status).toBe(200);
    expect(resAllocs.body.data.allocations.length).toBeGreaterThanOrEqual(1);
  });

  it("resource availability returns working days and utilization", async () => {
    const worker = await prisma.worker.create({ data: { contractorId: contractor.id, firstName: "Jane", lastName: "Operator", role: "operator", skills: ["roller"], status: "ACTIVE" } as any });
    const r = await request(app).get(`/api/v1/resources/WORKER/${encodeURIComponent(worker.id)}/availability?startDate=2026-01-05&endDate=2026-01-16`).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.data.availability.totalWorkingDays).toBeGreaterThan(0);
    expect(r.body.data.availability.utilizationPercent).toBeDefined();
  });

  it("over-allocation detection returns conflicts", async () => {
    const worker = await prisma.worker.create({ data: { contractorId: contractor.id, firstName: "Over", lastName: "Allocated", role: "labourer", status: "ACTIVE" } as any });
    // Allocate same worker to two overlapping activities
    await request(app).post(`/api/v1/projects/${encodeURIComponent(project.id)}/allocations`).set("Authorization", `Bearer ${tC}`).send({
      activityId: a1.id, resourceType: "WORKER", resourceId: worker.id,
      plannedStartDate: "2026-01-05", plannedFinishDate: "2026-01-11", allocationUnits: 1,
    });
    await request(app).post(`/api/v1/projects/${encodeURIComponent(project.id)}/allocations`).set("Authorization", `Bearer ${tC}`).send({
      activityId: a2.id, resourceType: "WORKER", resourceId: worker.id,
      plannedStartDate: "2026-01-08", plannedFinishDate: "2026-01-14", allocationUnits: 1,
    });
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/over-allocations`).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.data.overAllocations.conflicts.length).toBeGreaterThan(0);
    expect(r.body.data.overAllocations.conflicts[0].activities.length).toBe(2);
  });

  it("resource costing returns planned costs by activity and resource", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/resource-costs`).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.data.costs.totalPlannedCostMinor).toBeDefined();
    expect(r.body.data.costs.costByActivity).toBeDefined();
    expect(r.body.data.costs.costByResource).toBeDefined();
  });

  it("levelling identification returns suggestions without modifying schedule", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/leveling`).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.data.leveling.overAllocations).toBeDefined();
    expect(r.body.data.leveling.suggestions).toBeDefined();
    expect(r.body.data.leveling.safeguard).toContain("does not modify");
  });

  it("resource loading returns timeline data", async () => {
    const r = await request(app).get(`/api/v1/projects/${encodeURIComponent(project.id)}/resource-loading?groupBy=day`).set("Authorization", `Bearer ${tC}`);
    expect(r.status).toBe(200);
    expect(r.body.data.loading.loading).toBeDefined();
  });

  it("client can read allocations but not create them", async () => {
    const r = await request(app).post(`/api/v1/projects/${encodeURIComponent(project.id)}/allocations`).set("Authorization", `Bearer ${tH}`).send({
      activityId: a1.id, resourceType: "WORKER", resourceId: "00000000-0000-0000-0000-000000000000",
      plannedStartDate: "2026-01-05",
    });
    expect(r.status).toBe(403);

    const read = await request(app).get(`/api/v1/activities/${encodeURIComponent(a1.id)}/allocations`).set("Authorization", `Bearer ${tH}`);
    expect(read.status).toBe(200);
  });
});
