import { Prisma } from "@prisma/client";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import { assertCanManageProject, assertCanReadProject } from "./access.service";
import { auditService } from "./audit.service";
import type { PublicUser } from "../types";

function toPositiveDecimal(v: any, field = "plannedQuantity"): Prisma.Decimal {
  const d = new Prisma.Decimal(v);
  if (d.lessThanOrEqualTo(0)) throw new ApiError(400, "INVALID_QUANTITY", `${field} must be > 0`);
  return d;
}

function decimalSum(values: Prisma.Decimal[]): Prisma.Decimal {
  return values.reduce((acc, v) => acc.plus(v), new Prisma.Decimal(0));
}

function amountFromRateAndQty(rateMinor: number, qty: Prisma.Decimal): number {
  return Math.round(rateMinor * qty.toNumber());
}

async function availableQuantityForBoqItem(tx: any, boqItemId: string): Promise<Prisma.Decimal> {
  const boqItem = await tx.boqItem.findUnique({ where: { id: boqItemId }, select: { quantity: true } });
  if (!boqItem) throw new ApiError(400, "INVALID_BOQ_LINK", "boqItem not found");
  const base = new Prisma.Decimal(boqItem.quantity);
  const approvedVariations = await tx.contractAdminVariationItem.findMany({
    where: { boqItemId },
    include: { Variation: true },
  });
  let variationDelta = new Prisma.Decimal(0);
  for (const vi of approvedVariations) {
    if (String((vi as any).Variation?.status || "").toUpperCase() === "APPROVED" && vi.quantity) {
      variationDelta = variationDelta.plus(new Prisma.Decimal(vi.quantity));
    }
  }
  return base.plus(variationDelta);
}

function hasCommercialAccess(actor: PublicUser): boolean {
  return actor.role === "CLIENT" || actor.role === "ADMIN" || actor.role === "CONSULTANT_ENGINEER";
}

const publicSelect = {
  id: true,
  boqItemId: true,
  boqItem: { select: { description: true, unit: true, code: true, itemNumber: true, quantity: true } },
  activityId: true,
  plannedQuantity: true,
};

const commercialSelect = {
  ...publicSelect,
  plannedRateMinor: true,
  plannedAmountMinor: true,
};

export const boqActivityMappingService = {
  // ... existing methods
  async createLink(actor: PublicUser, input: {
    boqId: string;
    boqItemId: string;
    programmeId: string;
    activityId: string;
    baselineId?: string | null;
    revisionId?: string | null;
    plannedQuantity: number | string | Prisma.Decimal;
    plannedRateMinor?: number | null;
  }) {
    const { boqId, boqItemId, programmeId, activityId, baselineId, revisionId, plannedQuantity, plannedRateMinor } = input;
    const qty = toPositiveDecimal(plannedQuantity);

    const [boqItem, programme, activity] = await Promise.all([
      (prisma as any).boqItem.findUnique({ where: { id: boqItemId }, include: { Boq: true } }),
      (prisma as any).projectProgramme.findUnique({ where: { id: programmeId } }),
      (prisma as any).programmeActivity.findUnique({ where: { id: activityId } }),
    ]);
    if (!boqItem) throw new ApiError(400, "INVALID_BOQ_LINK", "boqItem not found");
    if (!programme) throw new ApiError(400, "INVALID_PROGRAMME", "programme not found");
    if (!activity) throw new ApiError(400, "INVALID_ACTIVITY", "activity not found");
    if (!boqItem.Boq) throw new ApiError(400, "INVALID_BOQ_LINK", "boqItem not attached to a boq");
    const projectId = programme.projectId;
    if (programme.projectId !== boqItem.Boq.projectId) throw new ApiError(400, "INVALID_PROJECT_LINK", "programme and boqItem are not in the same project");
    if (activity.programmeId !== programmeId) throw new ApiError(400, "INVALID_ACTIVITY", "activity does not belong to programme");

    requireProjectOwnership(actor, projectId);

    if (!String(boqItem.unit || "").trim()) throw new ApiError(400, "INVALID_UNIT", "boq item has no unit defined");

    const existingActive = await (prisma as any).boqActivityLink.findFirst({
      where: { boqItemId, activityId, status: "ACTIVE" },
    });
    if (existingActive) throw new ApiError(409, "DUPLICATE_MAPPING", "an active mapping already exists for this boq item and activity");

    const plannedAmountMinor = plannedRateMinor != null ? amountFromRateAndQty(plannedRateMinor, qty) : null;

    const link = await prisma.$transaction(async (tx) => {
      // Serialize concurrent allocation writers against this boq item so the
      // read-check-create cannot be interleaved by two concurrent requests.
      await tx.$queryRaw`SELECT id FROM "BoqItem" WHERE id = ${boqItemId} FOR UPDATE`;

      const availableQuantity = await availableQuantityForBoqItem(tx, boqItemId);
      const activeLinks = await (tx as any).boqActivityLink.findMany({
        where: { boqItemId, status: "ACTIVE" },
        select: { plannedQuantity: true },
      });
      const allocated = decimalSum(activeLinks.map((l: any) => new Prisma.Decimal(l.plannedQuantity)));
      if (allocated.plus(qty).greaterThan(availableQuantity)) {
        throw new ApiError(400, "QUANTITY_EXCEEDS_AVAILABLE", "planned quantity exceeds available BOQ quantity (including approved variations)");
      }

      return (tx as any).boqActivityLink.create({
        data: {
          projectId,
          boqId,
          boqItemId,
          programmeId,
          activityId,
          baselineId: baselineId || null,
          revisionId: revisionId || null,
          plannedQuantity: qty,
          plannedRateMinor: plannedRateMinor ?? null,
          plannedAmountMinor,
          status: "ACTIVE",
          createdById: actor.id,
        },
      });
    });

    await auditService.record({
      userId: actor.id,
      action: "BOQ_ACTIVITY_LINK_CREATED",
      entityType: "BoqActivityLink",
      entityId: link.id,
      metadata: { projectId, boqItemId, activityId, plannedQuantity: qty.toString(), plannedRateMinor },
    } as any);

    return link;
  },

  async listLinks(actor: PublicUser, projectId: string, filters: any = {}) {
    await assertCanReadProject(actor, projectId);
    const where: any = { projectId };
    if (filters.boqItemId) where.boqItemId = filters.boqItemId;
    if (filters.activityId) where.activityId = filters.activityId;
    if (filters.programmeId) where.programmeId = filters.programmeId;
    if (filters.status) where.status = filters.status;
    return (prisma as any).boqActivityLink.findMany({ where, orderBy: { createdAt: "desc" } });
  },

  async getLink(actor: PublicUser, linkId: string) {
    const link = await (prisma as any).boqActivityLink.findUnique({ where: { id: linkId } });
    if (!link) throw new ApiError(404, "MAPPING_NOT_FOUND", "mapping not found");
    await assertCanReadProject(actor, link.projectId);
    return link;
  },

  async listLinksForActivity(actor: PublicUser, activityId: string) {
    const activity = await (prisma as any).programmeActivity.findUnique({ where: { id: activityId } });
    if (!activity) throw new ApiError(404, "ACTIVITY_NOT_FOUND", "activity not found");
    await assertCanReadProject(actor, activity.programmeId);
    const select = hasCommercialAccess(actor) ? commercialSelect : publicSelect;
    return (prisma as any).boqActivityLink.findMany({
      where: { activityId, status: "ACTIVE" },
      orderBy: { createdAt: "desc" },
      select,
    });
  },

  async getPlannedQuantitiesByActivityAndBoqItem(actor: PublicUser, projectId: string, filters: { programmeId?: string; baselineId?: string; revisionId?: string } = {}): Promise<Array<{ activityId: string; boqItemId: string; plannedQuantity: Prisma.Decimal; plannedRateMinor: number | null; plannedAmountMinor: number | null }>> {
    await assertCanReadProject(actor, projectId);
    const where: any = { projectId, status: "ACTIVE" };
    if (filters.programmeId) where.programmeId = filters.programmeId;
    if (filters.baselineId) where.baselineId = filters.baselineId;
    if (filters.revisionId) where.revisionId = filters.revisionId;

    const links = await (prisma as any).boqActivityLink.findMany({
      where,
      select: { activityId: true, boqItemId: true, plannedQuantity: true, plannedRateMinor: true, plannedAmountMinor: true },
    });

    // For each (activityId, boqItemId), there should be at most one ACTIVE link
    // But in case of data issues, sum them
    const grouped = new Map<string, { plannedQuantity: Prisma.Decimal; plannedRateMinor: number | null; plannedAmountMinor: number | null }>();
    for (const l of links) {
      const key = `${l.activityId}|${l.boqItemId}`;
      const existing = grouped.get(key);
      const qty = new Prisma.Decimal(l.plannedQuantity);
      const rate = l.plannedRateMinor ?? null;
      const amount = l.plannedAmountMinor ?? null;
      if (existing) {
        grouped.set(key, {
          plannedQuantity: existing.plannedQuantity.plus(qty),
          // Rate/amount: prefer the latest (first in desc order), but for safety keep existing if already set
          plannedRateMinor: existing.plannedRateMinor ?? rate,
          plannedAmountMinor: existing.plannedAmountMinor ?? amount,
        });
      } else {
        grouped.set(key, { plannedQuantity: qty, plannedRateMinor: rate, plannedAmountMinor: amount });
      }
    }
    return Array.from(grouped.entries()).map(([key, value]) => {
      const [activityId, boqItemId] = key.split("|");
      return { activityId, boqItemId, ...value };
    });
  },

  async supersedeLink(actor: PublicUser, linkId: string, input: {
    plannedQuantity: number | string | Prisma.Decimal;
    plannedRateMinor?: number | null;
    baselineId?: string | null;
    revisionId?: string | null;
  }) {
    const existing = await (prisma as any).boqActivityLink.findUnique({ where: { id: linkId } });
    if (!existing) throw new ApiError(404, "MAPPING_NOT_FOUND", "mapping not found");
    if (existing.status !== "ACTIVE") throw new ApiError(400, "MAPPING_NOT_ACTIVE", "only active mappings can be superseded");
    requireProjectOwnership(actor, existing.projectId);

    const qty = toPositiveDecimal(input.plannedQuantity);

    const plannedAmountMinor = input.plannedRateMinor != null ? amountFromRateAndQty(input.plannedRateMinor, qty) : null;

    return prisma.$transaction(async (tx) => {
      // Serialize concurrent allocation writers against this boq item.
      await tx.$queryRaw`SELECT id FROM "BoqItem" WHERE id = ${existing.boqItemId} FOR UPDATE`;

      const availableQuantity = await availableQuantityForBoqItem(tx, existing.boqItemId);
      const activeLinks = await (tx as any).boqActivityLink.findMany({
        where: { boqItemId: existing.boqItemId, status: "ACTIVE", id: { not: linkId } },
        select: { plannedQuantity: true },
      });
      const allocated = decimalSum(activeLinks.map((l: any) => new Prisma.Decimal(l.plannedQuantity)));
      if (allocated.plus(qty).greaterThan(availableQuantity)) {
        throw new ApiError(400, "QUANTITY_EXCEEDS_AVAILABLE", "planned quantity exceeds available BOQ quantity (including approved variations)");
      }

      const superseded = await (tx as any).boqActivityLink.update({
        where: { id: linkId },
        data: { status: "SUPERSEDED", updatedAt: new Date() },
      });
      const replacement = await (tx as any).boqActivityLink.create({
        data: {
          projectId: existing.projectId,
          boqId: existing.boqId,
          boqItemId: existing.boqItemId,
          programmeId: existing.programmeId,
          activityId: existing.activityId,
          baselineId: input.baselineId ?? existing.baselineId,
          revisionId: input.revisionId ?? existing.revisionId,
          plannedQuantity: qty,
          plannedRateMinor: input.plannedRateMinor ?? existing.plannedRateMinor,
          plannedAmountMinor: plannedAmountMinor ?? existing.plannedAmountMinor,
          status: "ACTIVE",
          createdById: actor.id,
        },
      });
      await (tx as any).auditLog.createMany({
        data: [
          {
            userId: actor.id,
            action: "BOQ_ACTIVITY_LINK_SUPERSEDED",
            entityType: "BoqActivityLink",
            entityId: linkId,
            metadata: { projectId: existing.projectId, reason: "superseded by new mapping" },
          },
          {
            userId: actor.id,
            action: "BOQ_ACTIVITY_LINK_CREATED",
            entityType: "BoqActivityLink",
            entityId: replacement.id,
            metadata: { projectId: existing.projectId, supersedesId: linkId, plannedQuantity: qty.toString() },
          },
        ],
      });
      return { superseded, replacement };
    });
  },
};

function requireProjectOwnership(actor: PublicUser, projectId: string) {
  return assertCanManageProject(actor, projectId);
}
