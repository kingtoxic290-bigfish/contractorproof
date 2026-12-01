import { describe, expect, it, vi, beforeEach } from "vitest";
import { quantityMeasurementService } from "../src/services/quantityMeasurement.service";
import { ApiError } from "../src/http/errors";
import { prisma } from "../src/repositories/prisma";
import { assertCanWriteProject, assertCanReadProject } from "../src/services/access.service";
import { auditService } from "../src/services/audit.service";

vi.mock("../src/repositories/prisma", () => {
  const m: any = {
    project: { findUnique: vi.fn() },
    projectProgramme: { findUnique: vi.fn() },
    boqItem: { findUnique: vi.fn() },
    boqActivityLink: { findUnique: vi.fn() },
    evidence: { findUnique: vi.fn() },
    quantityMeasurement: {
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
    },
  };
  return { prisma: m };
});

vi.mock("../src/services/access.service", () => {
  const m: any = {
    assertCanWriteProject: vi.fn(async () => {}),
    assertCanReadProject: vi.fn(async () => {}),
  };
  return m;
});

vi.mock("../src/services/audit.service", () => {
  const m: any = {
    auditService: { record: vi.fn(async () => {}) },
  };
  return m;
});

const contractor = { id: "user-1", role: "CONTRACTOR", contractorId: "c-1" } as any;
const qs = { id: "user-2", role: "CONSULTANT_ENGINEER" } as any;
const client = { id: "user-3", role: "CLIENT" } as any;

function reset() {
  vi.resetAllMocks();
}

beforeEach(() => {
  reset();
});

function baseCtx() {
  return {
    projectId: "proj-1",
    programmeId: "prog-1",
    stableActivityId: "act-1",
    boqItemId: "item-1",
    project: { id: "proj-1" },
    programme: { id: "prog-1", projectId: "proj-1" },
    boqItem: { id: "item-1", boqId: "boq-1", projectId: "proj-1", unit: "m3", Boq: { projectId: "proj-1" } },
  };
}

function okCtx(ctx: any) {
  prisma.project.findUnique.mockResolvedValue(ctx.project);
  prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
  prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
  prisma.quantityMeasurement.create.mockResolvedValue({ id: "m-1", status: "DRAFT" });
  prisma.quantityMeasurement.update.mockResolvedValue({ id: "m-1", status: "DRAFT" });
}

describe("quantityMeasurementService", () => {
  it("creates a draft measurement", async () => {
    const ctx = baseCtx();
    okCtx(ctx);

    const m = await quantityMeasurementService.createDraft(contractor, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, measurementDate: "2026-01-10", measuredQuantity: 40, unit: "m3",
    });
    expect(m.status).toBe("DRAFT");
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_CREATED" }),
    );
  });

  it("rejects measurement creation by non-contractor", async () => {
    const ctx = baseCtx();
    okCtx(ctx);
    await expect(quantityMeasurementService.createDraft(qs, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, measurementDate: "2026-01-10", measuredQuantity: 40, unit: "m3",
    })).rejects.toThrow(/only contractors/i);
  });

  it("rejects incompatible unit", async () => {
    const ctx = baseCtx();
    okCtx(ctx);
    prisma.boqItem.findUnique.mockResolvedValue({ ...ctx.boqItem, unit: "kg" });
    await expect(quantityMeasurementService.createDraft(contractor, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, measurementDate: "2026-01-10", measuredQuantity: 40, unit: "m3",
    })).rejects.toThrow(/does not match/i);
  });

  it("updates a draft measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "DRAFT", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockResolvedValue({ ...existing, measuredQuantity: 50 });

    const m = await quantityMeasurementService.updateDraft(contractor, "m-1", { measuredQuantity: 50 });
    expect(m.measuredQuantity).toBe(50);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_UPDATED" }),
    );
  });

  it("rejects editing a non-draft measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "SUBMITTED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    await expect(quantityMeasurementService.updateDraft(contractor, "m-1", { measuredQuantity: 50 }))
      .rejects.toThrow(/only draft/i);
  });

  it("rejects edit by non-submitter", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "DRAFT", submittedById: "other-user", projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    await expect(quantityMeasurementService.updateDraft(contractor, "m-1", { measuredQuantity: 50 }))
      .rejects.toThrow(/only the submitter/i);
  });

  it("submits a draft measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "DRAFT", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockResolvedValue({ ...existing, status: "SUBMITTED" });

    const m = await quantityMeasurementService.submit(contractor, "m-1");
    expect(m.status).toBe("SUBMITTED");
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_SUBMITTED" }),
    );
  });

  it("reviews and rejects a submitted measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "SUBMITTED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockImplementation(async ({ data }: any) => ({ ...existing, ...data }));

    const m = await quantityMeasurementService.review(qs, "m-1", { decision: "REJECTED", reviewNotes: "poor quality" });
    expect(m.status).toBe("REJECTED");
    expect(m.rejectionReason).toBe("poor quality");
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_REJECTED" }),
    );
  });

  it("reviews and certifies a submitted measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "SUBMITTED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockResolvedValue({ ...existing, status: "REVIEWED" });

    const reviewed = await quantityMeasurementService.review(qs, "m-1", { decision: "REVIEWED", reviewNotes: "ok" });
    expect(reviewed.status).toBe("REVIEWED");

    prisma.quantityMeasurement.findUnique.mockResolvedValue({ ...reviewed, status: "REVIEWED", submittedById: contractor.id });
    prisma.quantityMeasurement.update.mockResolvedValue({ ...reviewed, status: "CERTIFIED", certifiedById: qs.id, certifiedAt: new Date() });
    const certified = await quantityMeasurementService.certify(qs, "m-1");
    expect(certified.status).toBe("CERTIFIED");
    expect(certified.certifiedById).toBe(qs.id);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_CERTIFIED" }),
    );
  });

  it("prevents submitter from self-certifying", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "REVIEWED", submittedById: qs.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    await expect(quantityMeasurementService.certify(qs, "m-1"))
      .rejects.toThrow(/own measurement/i);
  });

  it("rejects invalid lifecycle transition (certify draft directly)", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "DRAFT", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    await expect(quantityMeasurementService.certify(qs, "m-1"))
      .rejects.toThrow(/reviewed measurements can be certified/i);
  });

  it("requires correction reason to supersede", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "CERTIFIED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockImplementation(async ({ data }: any) => ({ ...existing, ...data }));

    await expect(quantityMeasurementService.supersede(contractor, "m-1", ""))
      .rejects.toThrow(/correctionReason required/i);

    const m = await quantityMeasurementService.supersede(contractor, "m-1", "wrong quantity");
    expect(m.status).toBe("SUPERSEDED");
    expect(m.correctionReason).toBe("wrong quantity");
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_SUPERSEDED" }),
    );
  });

  it("excludes superseded measurements from certified totals", async () => {
    const ctx = baseCtx();
    prisma.project.findUnique.mockResolvedValue(ctx.project);
    prisma.quantityMeasurement.findMany.mockResolvedValue([
      { measuredQuantity: 40 },
      { measuredQuantity: 60 },
    ]);

    const total = await quantityMeasurementService.certifiedTotal(contractor, ctx.projectId);
    expect(total.toNumber()).toBe(100);
    expect(prisma.quantityMeasurement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: expect.objectContaining({ status: "CERTIFIED" }) }),
    );
  });

  it("validates project ownership on create", async () => {
    const ctx = baseCtx();
    assertCanWriteProject.mockRejectedValue(new ApiError(403, "FORBIDDEN", "no access"));
    prisma.project.findUnique.mockResolvedValue(ctx.project);
    prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
    prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
    await expect(quantityMeasurementService.createDraft(contractor, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, measurementDate: "2026-01-10", measuredQuantity: 40, unit: "m3",
    })).rejects.toThrow(/access/i);
  });

  it("rejects CLIENT certification (client may not certify merely via project access)", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "REVIEWED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    await expect(quantityMeasurementService.certify(client, "m-1"))
      .rejects.toThrow(/not authorised to certify/i);
  });

  it("allows a consultant engineer to certify a reviewed measurement", async () => {
    const ctx = baseCtx();
    const existing = { id: "m-1", status: "REVIEWED", submittedById: contractor.id, projectId: ctx.projectId };
    prisma.quantityMeasurement.findUnique.mockResolvedValue(existing);
    prisma.quantityMeasurement.update.mockResolvedValue({ ...existing, status: "CERTIFIED", certifiedById: qs.id, certifiedAt: new Date() });

    const certified = await quantityMeasurementService.certify(qs, "m-1");
    expect(certified.status).toBe("CERTIFIED");
    expect(certified.certifiedById).toBe(qs.id);
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "QUANTITY_MEASUREMENT_CERTIFIED" }),
    );
  });

  it("excludes rejected and superseded measurements from certified totals", async () => {
    const ctx = baseCtx();
    prisma.project.findUnique.mockResolvedValue(ctx.project);
    const allRows = [
      { measuredQuantity: 40, status: "CERTIFIED" },
      { measuredQuantity: 999, status: "REJECTED" },
      { measuredQuantity: 888, status: "SUPERSEDED" },
    ];
    prisma.quantityMeasurement.findMany.mockImplementation(({ where }: any) => {
      if (where?.status === "CERTIFIED") return allRows.filter((r) => r.status === "CERTIFIED");
      return allRows;
    });

    const total = await quantityMeasurementService.certifiedTotal(contractor, ctx.projectId);
    expect(total.toNumber()).toBe(40);
  });

  it("rejects a measurement whose mapping link belongs to another project/activity/item", async () => {
    const ctx = baseCtx();
    okCtx(ctx);
    prisma.quantityMeasurement.findUnique.mockResolvedValue(null);
    prisma.quantityMeasurement.create.mockResolvedValue({ id: "m-1", status: "DRAFT" });
    // link exists but points to a different boq item/activity/project
    prisma.boqActivityLink.findUnique.mockResolvedValue({
      id: "link-other", projectId: "proj-other", boqItemId: "item-other", activityId: "act-other",
    });

    await expect(quantityMeasurementService.createDraft(contractor, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, boqActivityLinkId: "link-other", measurementDate: "2026-01-10",
      measuredQuantity: 40, unit: "m3",
    })).rejects.toThrow(/does not belong to this project/i);
  });

  it("rejects evidence that does not belong to the project", async () => {
    const ctx = baseCtx();
    okCtx(ctx);
    prisma.quantityMeasurement.findUnique.mockResolvedValue(null);
    prisma.quantityMeasurement.create.mockResolvedValue({ id: "m-1", status: "DRAFT" });
    // evidence milestone is in a different project
    prisma.evidence.findUnique.mockResolvedValue({ id: "ev-other", Milestone: { projectId: "proj-other" } });

    await expect(quantityMeasurementService.createDraft(contractor, {
      projectId: ctx.projectId, programmeId: ctx.programmeId, stableActivityId: ctx.stableActivityId,
      boqItemId: ctx.boqItemId, evidenceId: "ev-other", measurementDate: "2026-01-10",
      measuredQuantity: 40, unit: "m3",
    })).rejects.toThrow(/does not belong to this project/i);
  });
});
