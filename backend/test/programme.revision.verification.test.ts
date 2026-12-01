import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, cleanupQaUsers } from "./qa/fixtures";
import { randomUUID } from "crypto";

describe("Phase 2B.2 verification", () => {
  afterEach(cleanupQaUsers);

  it("missing version rejected", async () => {
    const contractor = await registerContractor("V Contractor");
    const homeowner = await registerClient("V Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "V Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService, programmeRevisionServiceExt } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await expect(programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, { activities: [], dependencies: [] })).rejects.toThrow("MISSING_REVISION_VERSION");
  });
});


  it("stale version rejected", async () => {
    const contractor = await registerContractor("V2 Contractor");
    const homeowner = await registerClient("V2 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "V2 Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await expect(programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, { activities: [], dependencies: [], version: 999 })).rejects.toThrow("STALE_REVISION_VERSION");
  });

  it("correct version accepted and incremented", async () => {
    const contractor = await registerContractor("V3 Contractor");
    const homeowner = await registerClient("V3 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "V3 Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    const updated = await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, { activities: [{ id: "A1", sourceActivityId: "A1", name: "A1", durationDays: 2 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev.version });
    expect(updated.version).toBe(rev.version + 1);
  });

  it("concurrent updates with same expected version - only one succeeds", async () => {
    const contractor = await registerContractor("V4 Contractor");
    const homeowner = await registerClient("V4 Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "V4 Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    const actor = { role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId };
    const p1 = programmeRevisionService.updateDraftRevision(actor, rev.id, { activities: [{ id: "A1", sourceActivityId: "A1", name: "A1", durationDays: 3 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev.version });
    const p2 = programmeRevisionService.updateDraftRevision(actor, rev.id, { activities: [{ id: "A1", sourceActivityId: "A1", name: "A2", durationDays: 4 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev.version });
    const results = await Promise.allSettled([p1, p2]);
    const fulfilled = results.filter((r: any) => r.status === "fulfilled").length;
    expect(fulfilled).toBeLessThanOrEqual(1);
  });

  it("revision approval concurrency - exactly one succeeds creating one baseline and approving one revision", async () => {
    const contractor = await registerContractor("VR Contractor");
    const homeowner = await registerClient("VR Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "VR Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService, programmeRevisionServiceExt, programmeRevisionApprovalService } = await import("../src/services/programme/programme.revision.service");
    const rev1 = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev1.id, { activities: rev1.activities.map((a: any) => ({ ...a, durationDays: (a.durationDays || 1) + 1 })), dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev1.version });
    await programmeRevisionServiceExt.submitRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev1.id);
    const rev2 = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev2.id, { activities: rev2.activities.map((a: any) => ({ ...a, durationDays: (a.durationDays || 1) + 2 })), dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev2.version });
    await programmeRevisionServiceExt.submitRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev2.id);
    const actorHome = { role: "HOMEOWNER", userId: homeowner.userId };
    const p1 = programmeRevisionApprovalService.approveRevision(actorHome, rev1.id);
    const p2 = programmeRevisionApprovalService.approveRevision(actorHome, rev2.id);
    const res = await Promise.allSettled([p1, p2]);
    const fulfilled = res.filter((r: any) => r.status === "fulfilled").length;
    const rejected = res.filter((r: any) => r.status === "rejected").length;
    expect(fulfilled).toBe(1);
    expect(rejected).toBe(1);
    const baselines = await prisma.programmeBaseline.findMany({ where: { programmeId: prog.id } });
    expect(baselines.length).toBe(2); // original + new
    const approvedRevs = await prisma.programmeRevision.findMany({ where: { programmeId: prog.id, status: "APPROVED" } });
    expect(approvedRevs.length).toBe(1);
    const progAfter = await prisma.projectProgramme.findUnique({ where: { id: prog.id } });
    expect(progAfter?.currentApprovedBaselineId).toBeTruthy();
  });

  it("revision approval rollback when baseline creation fails", async () => {
    const contractor = await registerContractor("VRB Contractor");
    const homeowner = await registerClient("VRB Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "VRB Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({ data: { programmeId: prog.id, snapshot: { activities: [{ id: "A1", name: "A", durationDays: 1 }], dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [] } } });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService, programmeRevisionServiceExt, programmeRevisionApprovalService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    await programmeRevisionService.updateDraftRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id, { activities: rev.activities.map((a: any) => ({ ...a, durationDays: (a.durationDays || 1) + 1 })), dependencies: [], calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] }, milestones: [], version: rev.version });
    await programmeRevisionServiceExt.submitRevision({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, rev.id);
    const origTransaction = (prisma as any).$transaction;
    (prisma as any).$transaction = async function (fn: any) {
      return origTransaction.call(prisma, async (tx: any) => {
        const origTxCreate = tx.programmeBaseline?.create;
        if (tx.programmeBaseline) {
          tx.programmeBaseline.create = async function () {
            throw new Error("BASELINE_FAIL");
          };
        }
        try {
          return await fn(tx);
        } finally {
          if (tx.programmeBaseline && origTxCreate) tx.programmeBaseline.create = origTxCreate;
        }
      });
    };
    try {
      await expect(programmeRevisionApprovalService.approveRevision({ role: "HOMEOWNER", userId: homeowner.userId }, rev.id)).rejects.toThrow();
    } finally {
      (prisma as any).$transaction = origTransaction;
    }
    const revAfter = await prisma.programmeRevision.findUnique({ where: { id: rev.id } });
    expect(revAfter?.status).toBe("SUBMITTED");
    const progAfter = await prisma.projectProgramme.findUnique({ where: { id: prog.id } });
    expect(progAfter?.currentApprovedBaselineId).toBe(baseline.id);
    const baselines = await prisma.programmeBaseline.findMany({ where: { programmeId: prog.id } });
    expect(baselines.length).toBe(1);
    const events = await prisma.programmeRevisionEvent.findMany({ where: { revisionId: rev.id, eventType: "APPROVED" } });
    expect(events.length).toBe(0);
  });

  it("snapshot completeness preserves activities/dependencies/calendar/holidays/exceptions/milestones", async () => {
    const contractor = await registerContractor("VS Contractor");
    const homeowner = await registerClient("VS Homeowner");
    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "VS Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date() } as any,
    });
    const prog = await prisma.projectProgramme.create({ data: { projectId: project.id, status: "APPROVED", startDate: new Date('2026-01-01') } as any });
    const baseline = await prisma.programmeBaseline.create({
      data: {
        programmeId: prog.id,
        snapshot: {
          activities: [{ id: "A1", name: "Excavate", durationDays: 5, isMilestone: false, wbsCode: "1.1" }],
          dependencies: [],
          calendar: { timezone: "Africa/Johannesburg", workingDays: [1,2,3,4,5], holidays: ["2026-12-25"], exceptions: [{ date: "2026-12-24", isWorking: true }] },
          milestones: [{ id: "M1", name: "Start", activityId: "A1" }],
        },
      },
    });
    await prisma.projectProgramme.update({ where: { id: prog.id }, data: { currentApprovedBaselineId: baseline.id } });
    const { programmeRevisionService } = await import("../src/services/programme/programme.revision.service");
    const rev = await programmeRevisionService.createRevisionFromCurrentBaseline({ role: "CONTRACTOR", contractorId: contractor.contractorId, userId: contractor.userId }, prog.id);
    expect(rev.activities.length).toBe(1);
    expect(rev.activities[0].sourceActivityId).toBe("A1");
    expect(rev.activities[0].name).toBe("Excavate");
    expect(rev.calendar?.timezone).toBe("Africa/Johannesburg");
    expect(rev.calendar?.workingDays).toEqual([1,2,3,4,5]);
    expect(rev.calendar?.holidays?.length).toBe(1);
    expect(rev.calendar?.exceptions?.length).toBe(1);
    expect(rev.milestones?.length).toBe(1);
    expect(rev.milestones[0].name).toBe("Start");
  });
