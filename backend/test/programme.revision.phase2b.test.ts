import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, cleanupQaUsers } from "./qa/fixtures";
import { randomUUID } from "crypto";

describe("Phase 2B revision service layer", () => {
  afterEach(cleanupQaUsers);

  it("creates revision from current approved baseline and preserves history", async () => {
    const contractor = await registerContractor("Rev Contractor");
    const homeowner = await registerClient("Rev Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "Rev Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const createRes = await request(app)
      .post("/api/v1/programme")
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });
    expect([201, 200]).toContain(createRes.status);
    const prog = await prisma.projectProgramme.findUnique({ where: { projectId: project.id } });
    expect(prog).toBeTruthy();
    // add activity and submit/approve via service logic paths not directly exposed; create baseline directly for test
    const baseline = await prisma.programmeBaseline.create({
      data: {
        programmeId: prog!.id,
        snapshot: {
          activities: [{ id: "A1", name: "A", durationDays: 2 }],
          dependencies: [],
          calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
          milestones: [],
        },
      },
    });
    await prisma.projectProgramme.update({ where: { id: prog!.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog!.id);
    expect(rev.revisionNumber).toBe(1);
    expect(rev.baseBaselineId).toBe(baseline.id);
    expect(rev.activities.length).toBe(1);
    expect(rev.activities[0].sourceActivityId).toBe("A1");
  });
});
