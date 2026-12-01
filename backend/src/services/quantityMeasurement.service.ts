import { Prisma } from "@prisma/client";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import { assertCanReadProject, assertCanWriteProject } from "./access.service";
import { auditService } from "./audit.service";
import type { PublicUser } from "../types";

const SUBMIT_ROLES = new Set(["CONTRACTOR"]);
const REVIEW_ROLES = new Set(["CONSULTANT_ENGINEER", "CLIENT"]);
const CERTIFY_ROLES = new Set(["CONSULTANT_ENGINEER"]);

function toPositiveDecimal(v: any, field = "measuredQuantity"): Prisma.Decimal {
  const d = new Prisma.Decimal(v);
  if (d.lessThanOrEqualTo(0)) throw new ApiError(400, "INVALID_QUANTITY", `${field} must be > 0`);
  return d;
}

function isSubmitter(actor: PublicUser): boolean {
  return SUBMIT_ROLES.has(actor.role);
}

function isReviewer(actor: PublicUser): boolean {
  return REVIEW_ROLES.has(actor.role) || actor.role === "ADMIN" || actor.role === "AUDITOR";
}

function isCertifier(actor: PublicUser): boolean {
  return CERTIFY_ROLES.has(actor.role) || actor.role === "ADMIN";
}

function buildCertifiedWhere(projectId: string, filters: { stableActivityId?: string; boqItemId?: string; asOf?: Date | string } = {}): any {
  const where: any = { projectId, status: "CERTIFIED" };
  if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
  if (filters.boqItemId) where.boqItemId = filters.boqItemId;
  if (filters.asOf) {
    const asOfDate = new Date(filters.asOf);
    where.certifiedAt = { lte: asOfDate };
  }
  return where;
}

async function getSupersedingCertifiedIds(prismaClient: any, projectId: string, asOf: Date, filters: { stableActivityId?: string; boqItemId?: string } = {}): Promise<Set<string>> {
  const where: any = {
    projectId,
    status: "CERTIFIED",
    certifiedAt: { lte: asOf },
    supersedesId: { not: null },
  };
  if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
  if (filters.boqItemId) where.boqItemId = filters.boqItemId;

  const superseding = await prismaClient.quantityMeasurement.findMany({
    where,
    select: { supersedesId: true },
  });
  const ids = new Set<string>();
  for (const m of superseding) {
    if (m.supersedesId) ids.add(m.supersedesId);
  }
  return ids;
}

export const quantityMeasurementService = {
  async createDraft(actor: PublicUser, input: {
    projectId: string;
    programmeId: string;
    stableActivityId: string;
    boqItemId: string;
    boqActivityLinkId?: string | null;
    measurementDate: string | Date;
    measuredQuantity: number | string | Prisma.Decimal;
    unit: string;
    location?: string | null;
    notes?: string | null;
    evidenceId?: string | null;
    projectDocumentId?: string | null;
  }) {
    if (!isSubmitter(actor)) throw new ApiError(403, "FORBIDDEN", "only contractors may create measurements");
    const { projectId, programmeId, stableActivityId, boqItemId, boqActivityLinkId, measurementDate, measuredQuantity, unit, location, notes, evidenceId, projectDocumentId } = input;
    const qty = toPositiveDecimal(measuredQuantity);

    const [project, programme, boqItem] = await Promise.all([
      (prisma as any).project.findUnique({ where: { id: projectId } }),
      (prisma as any).projectProgramme.findUnique({ where: { id: programmeId } }),
      (prisma as any).boqItem.findUnique({ where: { id: boqItemId }, include: { Boq: true } }),
    ]);
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    if (!programme || programme.projectId !== projectId) throw new ApiError(400, "INVALID_PROGRAMME", "programme not in project");
    if (!boqItem || boqItem.Boq.projectId !== projectId) throw new ApiError(400, "INVALID_BOQ_LINK", "boqItem not in project");
    if (String(unit || "").trim() !== String(boqItem.unit || "").trim()) {
      throw new ApiError(400, "INCOMPATIBLE_UNIT", "measurement unit does not match boq item unit");
    }

    // Cross-project integrity: optional references must belong to the same project.
    if (boqActivityLinkId) {
      const link = await (prisma as any).boqActivityLink.findUnique({ where: { id: boqActivityLinkId } });
      if (!link || link.projectId !== projectId || link.boqItemId !== boqItemId || link.activityId !== stableActivityId) {
        throw new ApiError(400, "INVALID_MAPPING_LINK", "mapping link does not belong to this project/activity/boq item");
      }
    }
    if (evidenceId) {
      const evidence = await (prisma as any).evidence.findUnique({ where: { id: evidenceId }, include: { Milestone: true } });
      if (!evidence || !evidence.Milestone || evidence.Milestone.projectId !== projectId) {
        throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence does not belong to this project");
      }
    }
    if (projectDocumentId) {
      const doc = await (prisma as any).projectDocument.findUnique({ where: { id: projectDocumentId } });
      if (!doc || doc.projectId !== projectId) {
        throw new ApiError(400, "INVALID_DOCUMENT_LINK", "project document does not belong to this project");
      }
    }

    await assertCanWriteProject(actor, projectId);

    const measurement = await (prisma as any).quantityMeasurement.create({
      data: {
        projectId,
        programmeId,
        stableActivityId,
        boqItemId,
        boqActivityLinkId: boqActivityLinkId || null,
        measurementDate: new Date(measurementDate),
        measuredQuantity: qty,
        unit: String(unit).trim(),
        location: location || null,
        notes: notes || null,
        evidenceId: evidenceId || null,
        projectDocumentId: projectDocumentId || null,
        status: "DRAFT",
        submittedById: actor.id,
        submittedAt: new Date(),
      },
    });

    await auditService.record({
      userId: actor.id,
      action: "QUANTITY_MEASUREMENT_CREATED",
      entityType: "QuantityMeasurement",
      entityId: measurement.id,
      metadata: { projectId, boqItemId, stableActivityId, measuredQuantity: qty.toString(), status: "DRAFT" },
    } as any);

    return measurement;
  },

  async updateDraft(actor: PublicUser, measurementId: string, input: {
    measurementDate?: string | Date;
    measuredQuantity?: number | string | Prisma.Decimal;
    unit?: string;
    location?: string | null;
    notes?: string | null;
    evidenceId?: string | null;
    projectDocumentId?: string | null;
  }) {
    const measurement = await (prisma as any).quantityMeasurement.findUnique({ where: { id: measurementId } });
    if (!measurement) throw new ApiError(404, "MEASUREMENT_NOT_FOUND", "measurement not found");
    if (measurement.status !== "DRAFT") throw new ApiError(400, "MEASUREMENT_NOT_DRAFT", "only draft measurements can be edited");
    if (measurement.submittedById !== actor.id) throw new ApiError(403, "FORBIDDEN", "only the submitter may edit a draft");
    await assertCanWriteProject(actor, measurement.projectId);

    const data: any = {};
    if (input.measurementDate != null) data.measurementDate = new Date(input.measurementDate);
    if (input.measuredQuantity != null) data.measuredQuantity = toPositiveDecimal(input.measuredQuantity);
    if (input.unit != null) data.unit = String(input.unit).trim();
    if (input.location != null) data.location = input.location;
    if (input.notes != null) data.notes = input.notes;
    if (input.evidenceId != null) data.evidenceId = input.evidenceId;
    if (input.projectDocumentId != null) data.projectDocumentId = input.projectDocumentId;

    const updated = await (prisma as any).quantityMeasurement.update({ where: { id: measurementId }, data });

    await auditService.record({
      userId: actor.id,
      action: "QUANTITY_MEASUREMENT_UPDATED",
      entityType: "QuantityMeasurement",
      entityId: measurementId,
      metadata: { projectId: measurement.projectId, fields: Object.keys(data) },
    } as any);

    return updated;
  },

  async submit(actor: PublicUser, measurementId: string) {
    const measurement = await (prisma as any).quantityMeasurement.findUnique({ where: { id: measurementId } });
    if (!measurement) throw new ApiError(404, "MEASUREMENT_NOT_FOUND", "measurement not found");
    if (measurement.status !== "DRAFT") throw new ApiError(400, "INVALID_TRANSITION", "only draft measurements can be submitted");
    if (measurement.submittedById !== actor.id) throw new ApiError(403, "FORBIDDEN", "only the submitter may submit");
    await assertCanWriteProject(actor, measurement.projectId);

    const updated = await (prisma as any).quantityMeasurement.update({
      where: { id: measurementId },
      data: { status: "SUBMITTED", submittedById: actor.id, submittedAt: new Date() },
    });

    await auditService.record({
      userId: actor.id,
      action: "QUANTITY_MEASUREMENT_SUBMITTED",
      entityType: "QuantityMeasurement",
      entityId: measurementId,
      metadata: { projectId: measurement.projectId },
    } as any);

    return updated;
  },

  async review(actor: PublicUser, measurementId: string, input: { decision: "REVIEWED" | "REJECTED"; reviewNotes?: string | null }) {
    if (!isReviewer(actor)) throw new ApiError(403, "FORBIDDEN", "not authorised to review measurements");
    const { decision, reviewNotes } = input;
    const measurement = await (prisma as any).quantityMeasurement.findUnique({ where: { id: measurementId } });
    if (!measurement) throw new ApiError(404, "MEASUREMENT_NOT_FOUND", "measurement not found");
    if (measurement.status !== "SUBMITTED") throw new ApiError(400, "INVALID_TRANSITION", "only submitted measurements can be reviewed");
    await assertCanReadProject(actor, measurement.projectId);

    const data: any = {
      status: decision,
      reviewedById: actor.id,
      reviewedAt: new Date(),
      reviewNotes: reviewNotes || null,
    };
    if (decision === "REJECTED") data.rejectionReason = reviewNotes || "rejected";

    const updated = await (prisma as any).quantityMeasurement.update({ where: { id: measurementId }, data });

    await auditService.record({
      userId: actor.id,
      action: `QUANTITY_MEASUREMENT_${decision}`,
      entityType: "QuantityMeasurement",
      entityId: measurementId,
      metadata: { projectId: measurement.projectId, decision, reviewNotes },
    } as any);

    return updated;
  },

  async certify(actor: PublicUser, measurementId: string) {
    if (!isCertifier(actor)) throw new ApiError(403, "FORBIDDEN", "not authorised to certify measurements");
    const measurement = await (prisma as any).quantityMeasurement.findUnique({ where: { id: measurementId } });
    if (!measurement) throw new ApiError(404, "MEASUREMENT_NOT_FOUND", "measurement not found");
    if (measurement.status !== "REVIEWED") throw new ApiError(400, "INVALID_TRANSITION", "only reviewed measurements can be certified");
    if (measurement.submittedById === actor.id) throw new ApiError(403, "SELF_CERTIFICATION_FORBIDDEN", "submitter cannot certify their own measurement");
    await assertCanReadProject(actor, measurement.projectId);

    const updated = await (prisma as any).quantityMeasurement.update({
      where: { id: measurementId },
      data: { status: "CERTIFIED", certifiedById: actor.id, certifiedAt: new Date() },
    });

    await auditService.record({
      userId: actor.id,
      action: "QUANTITY_MEASUREMENT_CERTIFIED",
      entityType: "QuantityMeasurement",
      entityId: measurementId,
      metadata: { projectId: measurement.projectId },
    } as any);

    return updated;
  },

  async supersede(actor: PublicUser, measurementId: string, correctionReason: string) {
    if (!String(correctionReason || "").trim()) throw new ApiError(400, "CORRECTION_REASON_REQUIRED", "correctionReason required");
    const measurement = await (prisma as any).quantityMeasurement.findUnique({ where: { id: measurementId } });
    if (!measurement) throw new ApiError(404, "MEASUREMENT_NOT_FOUND", "measurement not found");
    if (measurement.status === "SUPERSEDED" || measurement.status === "REJECTED") {
      throw new ApiError(400, "INVALID_TRANSITION", "superseded or rejected measurements cannot be superseded again");
    }
    const isSub = measurement.submittedById === actor.id;
    if (isSub) {
      if (!isSubmitter(actor)) throw new ApiError(403, "FORBIDDEN", "only the submitter may supersede their own measurement");
      await assertCanWriteProject(actor, measurement.projectId);
    } else if (isReviewer(actor) || isCertifier(actor)) {
      await assertCanReadProject(actor, measurement.projectId);
    } else {
      throw new ApiError(403, "FORBIDDEN", "not authorised to supersede");
    }

    const updated = await (prisma as any).quantityMeasurement.update({
      where: { id: measurementId },
      data: { status: "SUPERSEDED", correctionReason: String(correctionReason).trim() },
    });

    await auditService.record({
      userId: actor.id,
      action: "QUANTITY_MEASUREMENT_SUPERSEDED",
      entityType: "QuantityMeasurement",
      entityId: measurementId,
      metadata: { projectId: measurement.projectId, correctionReason },
    } as any);

    return updated;
  },

  async listMeasurements(actor: PublicUser, projectId: string, filters: any = {}) {
    await assertCanReadProject(actor, projectId);
    const where: any = { projectId };
    if (filters.status) where.status = filters.status;
    if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
    if (filters.boqItemId) where.boqItemId = filters.boqItemId;
    if (filters.boqActivityLinkId) where.boqActivityLinkId = filters.boqActivityLinkId;
    if (filters.from || filters.to) {
      where.measurementDate = {};
      if (filters.from) where.measurementDate.gte = new Date(String(filters.from));
      if (filters.to) where.measurementDate.lte = new Date(String(filters.to));
    }
    // Exclude superseded from default totals-aware listing unless explicitly requested.
    if (filters.includeSuperseded !== "true") where.status = { not: "SUPERSEDED" };
    return (prisma as any).quantityMeasurement.findMany({
      where,
      orderBy: { measurementDate: "desc" },
    });
  },

  async certifiedTotal(actor: PublicUser, projectId: string, filters: { stableActivityId?: string; boqItemId?: string; asOf?: Date | string } = {}): Promise<Prisma.Decimal> {
    await assertCanReadProject(actor, projectId);

    // If no asOf filter, use the simple query (current behavior for backwards compatibility)
    if (!filters.asOf) {
      const where: any = { projectId, status: "CERTIFIED" };
      if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
      if (filters.boqItemId) where.boqItemId = filters.boqItemId;
      const rows = await (prisma as any).quantityMeasurement.findMany({ where, select: { measuredQuantity: true } });
      return decimalSum(rows.map((r: any) => new Prisma.Decimal(r.measuredQuantity)));
    }

    // Historical query: find all certified measurements as of asOf, exclude those superseded by another certified measurement as of asOf
    const asOfDate = new Date(filters.asOf);
    const where = buildCertifiedWhere(projectId, filters);

    const certifiedRows = await (prisma as any).quantityMeasurement.findMany({
      where,
      select: { id: true, measuredQuantity: true, supersedesId: true },
    });

    // Find IDs of measurements that are superseded by another certified measurement as of asOf
    const supersededIds = await getSupersedingCertifiedIds(prisma, projectId, asOfDate, filters);

    // Sum only those not superseded
    const validRows = certifiedRows.filter((r: any) => !supersededIds.has(r.id));
    return decimalSum(validRows.map((r: any) => new Prisma.Decimal(r.measuredQuantity)));
  },

  async certifiedQuantitiesByActivityAndBoqItem(actor: PublicUser, projectId: string, filters: { stableActivityId?: string; boqItemId?: string; asOf?: Date | string } = {}): Promise<Array<{ stableActivityId: string; boqItemId: string; quantity: Prisma.Decimal }>> {
    await assertCanReadProject(actor, projectId);

    if (!filters.asOf) {
      const where: any = { projectId, status: "CERTIFIED" };
      if (filters.stableActivityId) where.stableActivityId = filters.stableActivityId;
      if (filters.boqItemId) where.boqItemId = filters.boqItemId;
      const rows = await (prisma as any).quantityMeasurement.findMany({
        where,
        select: { stableActivityId: true, boqItemId: true, measuredQuantity: true },
      });
      const grouped = new Map<string, Prisma.Decimal>();
      for (const r of rows) {
        const key = `${r.stableActivityId}|${r.boqItemId}`;
        const existing = grouped.get(key) || new Prisma.Decimal(0);
        grouped.set(key, existing.plus(new Prisma.Decimal(r.measuredQuantity)));
      }
      return Array.from(grouped.entries()).map(([key, quantity]) => {
        const [stableActivityId, boqItemId] = key.split("|");
        return { stableActivityId, boqItemId, quantity };
      });
    }

    const asOfDate = new Date(filters.asOf);
    const where = buildCertifiedWhere(projectId, filters);

    const certifiedRows = await (prisma as any).quantityMeasurement.findMany({
      where,
      select: { id: true, stableActivityId: true, boqItemId: true, measuredQuantity: true, supersedesId: true },
    });

    const supersededIds = await getSupersedingCertifiedIds(prisma, projectId, asOfDate, filters);

    const validRows = certifiedRows.filter((r: any) => !supersededIds.has(r.id));

    const grouped = new Map<string, Prisma.Decimal>();
    for (const r of validRows) {
      const key = `${r.stableActivityId}|${r.boqItemId}`;
      const existing = grouped.get(key) || new Prisma.Decimal(0);
      grouped.set(key, existing.plus(new Prisma.Decimal(r.measuredQuantity)));
    }
    return Array.from(grouped.entries()).map(([key, quantity]) => {
      const [stableActivityId, boqItemId] = key.split("|");
      return { stableActivityId, boqItemId, quantity };
    });
  },
};

function decimalSum(values: Prisma.Decimal[]): Prisma.Decimal {
  return values.reduce((acc, v) => acc.plus(v), new Prisma.Decimal(0));
}
