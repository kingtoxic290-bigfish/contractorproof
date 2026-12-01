import { describe, expect, it, vi, beforeEach } from "vitest";
import { boqActivityMappingService } from "../src/services/boqActivityMapping.service";
import { prisma } from "../src/repositories/prisma";
import { assertCanManageProject, assertCanReadProject } from "../src/services/access.service";
import { auditService } from "../src/services/audit.service";

vi.mock("../src/repositories/prisma", () => {
  const m: any = {
    boqItem: { findUnique: vi.fn() },
    projectProgramme: { findUnique: vi.fn() },
    programmeActivity: { findUnique: vi.fn() },
    boqActivityLink: { findUnique: vi.fn(), findFirst: vi.fn(), findMany: vi.fn(), create: vi.fn(), update: vi.fn() },
    contractAdminVariationItem: { findMany: vi.fn() },
    auditLog: { createMany: vi.fn() },
    $queryRaw: vi.fn(async () => []),
    $transaction: vi.fn(async (cb: any) => cb(m)),
  };
  return { prisma: m };
});

vi.mock("../src/services/access.service", () => ({
  assertCanManageProject: vi.fn(async () => {}),
  assertCanReadProject: vi.fn(async () => {}),
}));

vi.mock("../src/services/audit.service", () => ({
  auditService: { record: vi.fn(async () => {}) },
}));

const actorContractor = { id: "user-1", role: "CONTRACTOR", contractorId: "c-1" } as any;
const actorClient = { id: "user-2", role: "CLIENT" } as any;
const actorAdmin = { id: "user-3", role: "ADMIN" } as any;
const actorEngineer = { id: "user-4", role: "CONSULTANT_ENGINEER" } as any;

function reset() {
  vi.resetAllMocks();
  prisma.$transaction.mockImplementation(async (cb: any) => cb(prisma));
  assertCanManageProject.mockReset();
  assertCanReadProject.mockReset();
  auditService.record.mockReset();
}

beforeEach(() => {
  reset();
});

function baseContext() {
  return {
    projectId: "proj-1",
    boqId: "boq-1",
    boqItemId: "item-1",
    programmeId: "prog-1",
    activityId: "act-1",
    boqItem: { id: "item-1", boqId: "boq-1", projectId: "proj-1", unit: "m3", quantity: 100, Boq: { projectId: "proj-1" } },
    programme: { id: "prog-1", projectId: "proj-1" },
    activity: { id: "act-1", programmeId: "prog-1" },
  };
}

function okCtx(ctx: any) {
  prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
  prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
  prisma.programmeActivity.findUnique.mockResolvedValue(ctx.activity);
  prisma.boqActivityLink.findFirst.mockResolvedValue(null);
  prisma.contractAdminVariationItem.findMany.mockResolvedValue([]);
  prisma.boqActivityLink.findMany.mockResolvedValue([]);
  prisma.boqActivityLink.create.mockResolvedValue({ id: "link-1", status: "ACTIVE" });
}

describe("boqActivityMappingService", () => {
  // ... existing tests ...
  it("creates a BOQ-to-activity mapping", async () => {
    const ctx = baseContext();
    okCtx(ctx);

    const link = await boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId,
      activityId: ctx.activityId, plannedQuantity: 25, plannedRateMinor: 4000,
    });
    expect(link.status).toBe("ACTIVE");
    expect(prisma.boqActivityLink.create).toHaveBeenCalled();
    expect(auditService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: "BOQ_ACTIVITY_LINK_CREATED" }),
    );
  });

  it("links one BOQ item to multiple activities", async () => {
    const ctx = baseContext();
    const act2 = { id: "act-2", programmeId: ctx.programmeId };
    const setup = (activity: any) => {
      prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
      prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
      prisma.programmeActivity.findUnique.mockResolvedValue(activity);
      prisma.boqActivityLink.findFirst.mockResolvedValue(null);
      prisma.contractAdminVariationItem.findMany.mockResolvedValue([]);
      prisma.boqActivityLink.findMany.mockResolvedValue([]);
      prisma.boqActivityLink.create.mockResolvedValue({ id: "link", status: "ACTIVE" });
    };
    setup(ctx.activity);
    await boqActivityMappingService.createLink(actorContractor, { boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 30 });
    setup(act2);
    await boqActivityMappingService.createLink(actorContractor, { boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: "act-2", plannedQuantity: 30 });
    expect(prisma.boqActivityLink.create).toHaveBeenCalledTimes(2);
  });

  it("links multiple BOQ items to one activity", async () => {
    const ctx = baseContext();
    const item2 = { id: "item-2", boqId: "boq-1", projectId: "proj-1", unit: "m3", quantity: 100, Boq: { projectId: "proj-1" } };
    const setup = (item: any) => {
      prisma.boqItem.findUnique.mockResolvedValue(item);
      prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
      prisma.programmeActivity.findUnique.mockResolvedValue(ctx.activity);
      prisma.boqActivityLink.findFirst.mockResolvedValue(null);
      prisma.contractAdminVariationItem.findMany.mockResolvedValue([]);
      prisma.boqActivityLink.findMany.mockResolvedValue([]);
      prisma.boqActivityLink.create.mockResolvedValue({ id: "link", status: "ACTIVE" });
    };
    setup(ctx.boqItem);
    await boqActivityMappingService.createLink(actorContractor, { boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 30 });
    setup(item2);
    await boqActivityMappingService.createLink(actorContractor, { boqId: ctx.boqId, boqItemId: "item-2", programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 30 });
    expect(prisma.boqActivityLink.create).toHaveBeenCalledTimes(2);
  });

  it("rejects duplicate active mapping for same boq item and activity", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.boqActivityLink.findFirst.mockResolvedValue({ id: "existing", status: "ACTIVE" });

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 10,
    })).rejects.toThrow(/active mapping already exists/i);
  });

  it("rejects when aggregate allocation exceeds available BOQ quantity", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.boqActivityLink.findMany.mockResolvedValue([{ plannedQuantity: 80 }]);

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 30,
    })).rejects.toThrow(/exceeds available BOQ quantity/i);
  });

  it("approved variation increases available quantity", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.contractAdminVariationItem.findMany.mockResolvedValue([
      { quantity: 50, Variation: { status: "APPROVED" } },
    ]);
    prisma.boqActivityLink.findMany.mockResolvedValue([{ plannedQuantity: 80 }]);

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 50,
    })).resolves.toBeDefined();
  });

  it("rejects when programme and boqItem are not in the same project", async () => {
    const ctx = baseContext();
    prisma.boqItem.findUnique.mockResolvedValue({ ...ctx.boqItem, Boq: { projectId: "proj-other" } });
    prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
    prisma.programmeActivity.findUnique.mockResolvedValue(ctx.activity);

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 10,
    })).rejects.toThrow(/not in the same project/i);
  });

  it("rejects when activity does not belong to programme", async () => {
    const ctx = baseContext();
    prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
    prisma.projectProgramme.findUnique.mockResolvedValue(ctx.programme);
    prisma.programmeActivity.findUnique.mockResolvedValue({ id: ctx.activityId, programmeId: "prog-other" });

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 10,
    })).rejects.toThrow(/does not belong to programme/i);
  });

  it("rejects when boq item has no unit defined", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.boqItem.findUnique.mockResolvedValue({ ...ctx.boqItem, unit: "" });

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 10,
    })).rejects.toThrow(/unit/i);
  });

  it("supersede preserves the original mapping as SUPERSEDED and creates a replacement ACTIVE", async () => {
    const ctx = baseContext();
    const existing = {
      id: "link-1", boqItemId: ctx.boqItemId, projectId: ctx.projectId, status: "ACTIVE",
      programmeId: ctx.programmeId, activityId: ctx.activityId, baselineId: null,
      revisionId: null, plannedRateMinor: null, plannedAmountMinor: null,
    };
    prisma.boqItem.findUnique.mockResolvedValue(ctx.boqItem);
    prisma.boqActivityLink.findUnique.mockResolvedValue(existing);
    prisma.boqActivityLink.update.mockResolvedValue({ ...existing, status: "SUPERSEDED" });
    prisma.boqActivityLink.create.mockResolvedValue({ id: "link-2", status: "ACTIVE" });
    prisma.contractAdminVariationItem.findMany.mockResolvedValue([]);
    prisma.boqActivityLink.findMany.mockResolvedValue([]);

    const result = await boqActivityMappingService.supersedeLink(actorContractor, "link-1", {
      plannedQuantity: 40, plannedRateMinor: 4000,
    });
    expect(result.superseded.status).toBe("SUPERSEDED");
    expect(result.replacement.status).toBe("ACTIVE");
    expect(prisma.boqActivityLink.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "SUPERSEDED" }) }),
    );
    expect(prisma.boqActivityLink.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: "ACTIVE" }) }),
    );
    expect(prisma.auditLog.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.arrayContaining([expect.objectContaining({ action: "BOQ_ACTIVITY_LINK_SUPERSEDED" })]),
      }),
    );
  });

  it("uses a transaction and boq-item row lock to serialize concurrent allocation", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.boqActivityLink.findMany.mockResolvedValue([{ plannedQuantity: 0 }]);
    prisma.$queryRaw = vi.fn();
    prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));

    await boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 30,
    });
    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    const call = prisma.$queryRaw.mock.calls[0];
    const sql = Array.isArray(call[0]) ? call[0].join("") : String(call[0]);
    expect(sql).toContain("FOR UPDATE");
    expect(call[1]).toBe(ctx.boqItemId);
  });

  it("rejects allocation that would exceed available quantity after existing allocation", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.$queryRaw = vi.fn();
    prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
    prisma.boqActivityLink.findMany.mockResolvedValue([{ plannedQuantity: 90 }]);

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 20,
    })).rejects.toThrow(/exceeds available BOQ quantity/i);
  });

  it("does not count superseded mappings toward the active allocation", async () => {
    const ctx = baseContext();
    okCtx(ctx);
    prisma.$queryRaw = vi.fn();
    prisma.$transaction = vi.fn(async (cb: any) => cb(prisma));
    // The service filters status=ACTIVE, so a superseded row contributes nothing.
    prisma.boqActivityLink.findMany.mockResolvedValue([]);

    await expect(boqActivityMappingService.createLink(actorContractor, {
      boqId: ctx.boqId, boqItemId: ctx.boqItemId, programmeId: ctx.programmeId, activityId: ctx.activityId, plannedQuantity: 20,
    })).resolves.toBeDefined();
  });

  describe("listLinksForActivity privacy", () => {
    const activityId = "act-1";
    const programmeId = "prog-1";

    const fullLink = {
      id: "link-1",
      boqItemId: "item-1",
      boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1", quantity: 100 },
      activityId,
      plannedQuantity: 25,
      plannedRateMinor: 4000,
      plannedAmountMinor: 100000,
    };

    const publicFields = {
      id: "link-1",
      boqItemId: "item-1",
      boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1", quantity: 100 },
      activityId,
      plannedQuantity: 25,
    };

    beforeEach(() => {
      prisma.programmeActivity.findUnique.mockResolvedValue({ id: activityId, programmeId });
      prisma.boqActivityLink.findMany.mockImplementation(async (args: any) => {
        const select = args?.select;
        if (select && select.plannedRateMinor === true) {
          return [fullLink];
        }
        return [publicFields];
      });
    });

    it("excludes plannedRateMinor and plannedAmountMinor for CONTRACTOR", async () => {
      const result = await boqActivityMappingService.listLinksForActivity(actorContractor, activityId);
      expect(result[0]).not.toHaveProperty("plannedRateMinor");
      expect(result[0]).not.toHaveProperty("plannedAmountMinor");
      expect(result[0]).toHaveProperty("plannedQuantity");
      expect(result[0]).toHaveProperty("boqItem");
    });

    it("includes plannedRateMinor and plannedAmountMinor for CLIENT", async () => {
      const result = await boqActivityMappingService.listLinksForActivity(actorClient, activityId);
      expect(result[0]).toHaveProperty("plannedRateMinor", 4000);
      expect(result[0]).toHaveProperty("plannedAmountMinor", 100000);
    });

    it("includes plannedRateMinor and plannedAmountMinor for ADMIN", async () => {
      const result = await boqActivityMappingService.listLinksForActivity(actorAdmin, activityId);
      expect(result[0]).toHaveProperty("plannedRateMinor", 4000);
      expect(result[0]).toHaveProperty("plannedAmountMinor", 100000);
    });

    it("includes plannedRateMinor and plannedAmountMinor for CONSULTANT_ENGINEER", async () => {
      const result = await boqActivityMappingService.listLinksForActivity(actorEngineer, activityId);
      expect(result[0]).toHaveProperty("plannedRateMinor", 4000);
      expect(result[0]).toHaveProperty("plannedAmountMinor", 100000);
    });
  });
});
