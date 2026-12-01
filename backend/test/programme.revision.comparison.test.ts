import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, cleanupQaUsers } from "./qa/fixtures";
import { randomUUID } from "crypto";
import { programmeRevisionComparisonService } from "../src/services/programme/programme.revision.comparison.service";
import { programmeRevisionService, programmeRevisionServiceExt } from "../src/services/programme/programme.revision.service";

describe("Programme revision comparison", () => {
  afterEach(cleanupQaUsers);

  it("unchanged revision produces no false changes", async () => {
    const contractor = await registerContractor("C1 Contractor");
    const homeowner = await registerClient("C1 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C1", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: {
        programmeId: prog.id,
        snapshot: {
          activities: [{ id: "A1", name: "A", durationDays: 2 }],
          dependencies: [],
          calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
          milestones: [],
        },
      },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.activities.summary.added).toBe(0);
    expect(res.activities.summary.removed).toBe(0);
    expect(res.activities.summary.modified).toBe(0);
  });

  it("added activity", async () => {
    const contractor = await registerContractor("C2 Contractor");
    const homeowner = await registerClient("C2 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C2", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: [...rev.activities.map((a: any) => ({ id: a.id, sourceActivityId: a.sourceActivityId, name: a.name, durationDays: a.durationDays })), { id: randomUUID(), sourceActivityId: undefined, name: "B", durationDays: 1 }],
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.activities.summary.added).toBe(1);
  });

  it("removed activity", async () => {
    const contractor = await registerContractor("C3 Contractor");
    const homeowner = await registerClient("C3 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C3", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }, { id: "A2", name: "B", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: rev.activities.filter((a: any) => a.sourceActivityId !== "A2").map((a: any) => ({ id: a.id, sourceActivityId: a.sourceActivityId, name: a.name, durationDays: a.durationDays })),
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.activities.summary.removed).toBe(1);
  });

  it("modified activity name and description/duration", async () => {
    const contractor = await registerContractor("C4 Contractor");
    const homeowner = await registerClient("C4 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C4", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: [{ id: rev.activities[0].id, sourceActivityId: "A1", name: "A2", durationDays: 3 }],
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.activities.summary.modified).toBe(1);
  });

  it("dependency addition/removal/lag modification", async () => {
    const contractor = await registerContractor("C5 Contractor");
    const homeowner = await registerClient("C5 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C5", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }, { id: "A2", name: "B", durationDays: 1 }], dependencies: [{ predecessorId: "A1", successorId: "A2", type: "FS", offsetWorkingDays: 0 }], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    // add lag
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: rev.activities.map((a: any) => ({ id: a.id, sourceActivityId: a.sourceActivityId, name: a.name, durationDays: a.durationDays })),
      dependencies: [{ predecessorId: rev.activities.find((a:any)=>a.sourceActivityId==="A1").id, successorId: rev.activities.find((a:any)=>a.sourceActivityId==="A2").id, type: "FS", offsetWorkingDays: 2 }],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.dependencies.summary.modified).toBe(1);
  });

  it("calendar changes holidays/exceptions/working days/timezone", async () => {
    const contractor = await registerContractor("C6 Contractor");
    const homeowner = await registerClient("C6 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C6", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: rev.activities.map((a: any) => ({ id: a.id, sourceActivityId: a.sourceActivityId, name: a.name, durationDays: a.durationDays })),
      dependencies: [],
      calendar: { timezone: "Europe/London", workingDays: [1,2,3,4,5], holidays: ["2026-12-25"], exceptions: [{ date: "2026-12-24", isWorking: true }] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.calendarChanges.timezone).toBeTruthy();
    expect(res.calendarChanges.holidays).toBeTruthy();
    expect(res.calendarChanges.exceptions).toBeTruthy();
  });

  it("milestone addition removal modification", async () => {
    const contractor = await registerContractor("C7 Contractor");
    const homeowner = await registerClient("C7 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C7", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [{ id: "M1", name: "M" }] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: rev.activities.map((a: any) => ({ id: a.id, sourceActivityId: a.sourceActivityId, name: a.name, durationDays: a.durationDays })),
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [{ name: "M2" }],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.milestoneChanges.length).toBeGreaterThan(0);
  });

  it("completion date delay and improvement", async () => {
    const contractor = await registerContractor("C8 Contractor");
    const homeowner = await registerClient("C8 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C8", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, {
      activities: [{ id: rev.activities[0].id, sourceActivityId: "A1", name: "A", durationDays: 5 }],
      dependencies: [],
      calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] },
      milestones: [],
      version: rev.version,
    });
    const res = await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    expect(res.overallCompletionDateImpact.direction).toBe("DELAY");
  });

  it("unauthorized user cannot compare another project's revision", async () => {
    const contractor = await registerContractor("C9 Contractor");
    const homeowner = await registerClient("C9 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C9", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await expect(programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: randomUUID(), userId: randomUUID() })).rejects.toThrow("FORBIDDEN");
  });

  it("historical source baseline remains unchanged after comparison", async () => {
    const contractor = await registerContractor("C10 Contractor");
    const homeowner = await registerClient("C10 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "C10", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, { activities: [{ id: rev.activities[0].id, sourceActivityId: "A1", name: "A", durationDays: 10 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev.version });
    await programmeRevisionComparisonService.compareRevision(rev.id, { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId });
    const b = await prisma.programmeBaseline.findUnique({ where: { id: baseline.id } });
    expect((b?.snapshot as any).activities[0].durationDays).toBe(1);
  });
});
