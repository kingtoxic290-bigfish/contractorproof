import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, cleanupQaUsers } from "./qa/fixtures";
import { randomUUID } from "crypto";

describe("Programme calendar CRUD", () => {
  afterEach(cleanupQaUsers);

  it("create edit delete holidays and exceptions with permissions", async () => {
    const contractor = await registerContractor("Cal Contractor");
    const homeowner = await registerClient("Cal Homeowner");
    const other = await registerContractor("Other Cal Contractor");

    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "Cal Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date()  } as any,
    });

    await request(app)
      .post("/api/v1/programme")
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const prog = await prisma.projectProgramme.findUnique({ where: { projectId: project.id } });
    expect(prog).toBeTruthy();

    // get/create calendar
    const calGet = await request(app)
      .get(`/api/v1/programme/${prog!.id}/calendar`)
      .set("Authorization", `Bearer ${contractor.token}`);
    expect(calGet.status).toBe(200);
    let calendar = calGet.body;
    if (!calendar || !calendar.id) {
      const calUpd = await request(app)
        .patch(`/api/v1/programme/${prog!.id}/calendar`)
        .set("Authorization", `Bearer ${contractor.token}`)
        .send({ timezone: "UTC", workingDays: [1,2,3,4,5] });
      expect(calUpd.status).toBe(200);
      calendar = calUpd.body;
    }

    // homeowner read-only cannot edit
    const hResHome = await request(app)
      .post(`/api/v1/programme/calendars/${calendar.id}/holidays`)
      .set("Authorization", `Bearer ${homeowner.token}`)
      .send({ date: "2026-12-25" });
    expect(hResHome.status).toBe(403);

    // other contractor cannot edit
    const hResOther = await request(app)
      .post(`/api/v1/programme/calendars/${calendar.id}/holidays`)
      .set("Authorization", `Bearer ${other.token}`)
      .send({ date: "2026-12-25" });
    expect(hResOther.status).toBe(403);

    // assigned contractor can create holiday
    const hRes = await request(app)
      .post(`/api/v1/programme/calendars/${calendar.id}/holidays`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ date: "2026-12-25" });
    expect([201, 200]).toContain(hRes.status);
    const holidayId = hRes.body.id;

    // create exception
    const eRes = await request(app)
      .post(`/api/v1/programme/calendars/${calendar.id}/exceptions`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ date: "2026-12-26", isWorking: true });
    expect([201, 200]).toContain(eRes.status);
    const exceptionId = eRes.body.id;

    // delete holiday and exception
    if (holidayId) {
      const dH = await request(app)
        .delete(`/api/v1/programme/calendars/${calendar.id}/holidays/${holidayId}`)
        .set("Authorization", `Bearer ${contractor.token}`);
      expect([204, 200]).toContain(dH.status);
    }
    if (exceptionId) {
      const dE = await request(app)
        .delete(`/api/v1/programme/calendars/${calendar.id}/exceptions/${exceptionId}`)
        .set("Authorization", `Bearer ${contractor.token}`);
      expect([204, 200]).toContain(dE.status);
    }

    // approved programme immutable for calendar edits
    await request(app)
      .post(`/api/v1/programme/${prog!.id}/submit`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });
    await request(app)
      .post(`/api/v1/programme/${prog!.id}/approve`)
      .set("Authorization", `Bearer ${homeowner.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });
    const hResApproved = await request(app)
      .post(`/api/v1/programme/calendars/${calendar.id}/holidays`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ date: "2026-12-31" });
    expect(hResApproved.status).toBe(403);
  });
});
