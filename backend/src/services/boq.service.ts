import { ApiError } from "../http/errors";
import { boqRepository } from "../repositories/boq.repository";
import { projectRepository } from "../repositories/project.repository";
import { assertCanManageProject, assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";
import { boqCalculationService } from "./boqCalculation.service";

export const boqService = {
  async listByProject(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    return boqRepository.findByProjectId(projectId);
  },

  async getById(actor: PublicUser, boqId: string) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanReadProject(actor, boq.projectId);
    return boq;
  },

  async create(actor: PublicUser, input: any) {
    const projectId = input.projectId;
    if (!projectId) throw new ApiError(400, "VALIDATION_ERROR", "projectId required");
    await assertCanManageProject(actor, projectId);
    const items = Array.isArray(input.items) ? input.items : [];
    const adjustments = Array.isArray(input.adjustments) ? input.adjustments : [];
    const calc = boqCalculationService.calculate(items, adjustments);
    const boq = await boqRepository.create({
      projectId,
      reference: input.reference?.trim() || null,
      title: input.title?.trim() || "BOQ",
      description: input.description?.trim() || null,
      preparedBy: input.preparedBy?.trim() || null,
      assumptions: input.assumptions?.trim() || null,
      exclusions: input.exclusions?.trim() || null,
      notes: input.notes?.trim() || null,
      status: "DRAFT",
      version: 1,
      currency: input.currency || "TZS",
      subtotalMinor: calc.subtotalMinor,
      preliminariesMinor: calc.preliminariesMinor,
      provisionalSumsMinor: calc.provisionalSumsMinor,
      primeCostMinor: calc.primeCostMinor,
      contingencyMinor: calc.contingencyMinor,
      adjustmentsMinor: calc.adjustmentsMinor,
      totalMinor: calc.totalMinor,
      vatMinor: calc.vatMinor,
      templateId: input.templateId || null,
      createdById: actor.id,
    } as any);
    if (calc.items.length > 0 && items.length > 0) {
      await boqRepository.createItems(items.map((item: any, idx: number) => {
        const c = calc.items[idx];
        const qty = Number(c.quantity.toString());
        return {
          boqId: boq.id,
          code: item.code?.trim() || null,
          itemNumber: item.itemNumber?.trim() || null,
          section: item.section?.trim() || null,
          sectionId: item.sectionId || null,
          description: item.description?.trim() || "",
          unit: item.unit?.trim() || "",
          quantity: qty,
          rateMinor: c.rateMinor,
          amountMinor: c.amountMinor,
          itemType: item.itemType || "MEASURED",
          costComponent: item.costComponent?.trim() || null,
          notes: item.notes?.trim() || null,
          sortOrder: item.sortOrder ?? idx,
        };
      }));
    }
    try {
      if (adjustments.length > 0 && (boqRepository as any).createAdjustments) {
        await (boqRepository as any).createAdjustments(adjustments.map((a: any, idx: number) => ({
          boqId: boq.id,
          type: a.type || "OTHER",
          description: a.description?.trim() || "Adjustment",
          amountMinor: a.isPercentage ? 0 : Math.round(Number(a.amountMinor || 0)),
          isPercentage: !!a.isPercentage,
          percentage: a.percentage !== undefined && a.percentage !== null ? Number(a.percentage) : null,
          sortOrder: a.sortOrder ?? idx,
        })));
      }
    } catch {}
    await boqRepository.createRevision({
      boqId: boq.id,
      revisionNo: 1,
      type: "INITIAL",
      reason: "Initial BOQ created",
      snapshot: { boq, items },
      changedById: actor.id,
    } as any);
    return boqRepository.findById(boq.id);
  },
  async createFromTemplate(actor: PublicUser, input: any) {
    const projectId = input.projectId;
    if (!projectId) throw new ApiError(400, "VALIDATION_ERROR", "projectId required");
    await assertCanManageProject(actor, projectId);
    const template = input.templateId ? await boqRepository.findTemplateById(input.templateId) : null;
    const items: any[] = template?.BoqTemplateItem?.map((t: any, idx: number) => ({
      code: t.code,
      section: t.section,
      description: t.description,
      unit: t.unit,
      quantity: Number(t.quantity ?? 0),
      rateMinor: t.rateMinor ?? 0,
      amountMinor: Math.round(Number(t.quantity ?? 0) * (t.rateMinor ?? 0)),
      costComponent: t.costComponent,
      notes: t.notes,
      sortOrder: t.sortOrder ?? idx,
    })) || [];
    const calc = boqCalculationService.calculate(items);
    const boq = await boqRepository.create({
      projectId,
      title: input.title?.trim() || template?.name || "BOQ from template",
      description: input.description?.trim() || template?.description || null,
      status: "DRAFT",
      version: 1,
      currency: input.currency || "TZS",
      subtotalMinor: calc.subtotalMinor,
      preliminariesMinor: calc.preliminariesMinor,
      provisionalSumsMinor: calc.provisionalSumsMinor,
      primeCostMinor: calc.primeCostMinor,
      contingencyMinor: calc.contingencyMinor,
      adjustmentsMinor: calc.adjustmentsMinor,
      totalMinor: calc.totalMinor,
      vatMinor: calc.vatMinor,
      templateId: template?.id || null,
      createdById: actor.id,
    } as any);
    if (items.length > 0) {
      await boqRepository.createItems(items.map((i: any) => ({ ...i, boqId: boq.id })));
    }
    await boqRepository.createRevision({
      boqId: boq.id,
      revisionNo: 1,
      type: "INITIAL",
      reason: "BOQ created from template",
      snapshot: { boq, items },
      changedById: actor.id,
    } as any);
    return boqRepository.findById(boq.id);
  },

  async submitForApproval(actor: PublicUser, boqId: string) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if (boq.status !== "DRAFT" && boq.status !== "REJECTED") {
      throw new ApiError(409, "CONFLICT", "boq cannot be submitted for approval in current state");
    }
    await boqRepository.update(boqId, { status: "PENDING_APPROVAL" } as any);
    const project: any = await projectRepository.getProjectById(boq.projectId);
    if (project?.clientId) {
      try { await boqRepository.createApproval({ boqId, approverId: project.clientId, role: "CLIENT", status: "PENDING" } as any); } catch {}
    }
    if (project?.Contractor?.User?.id) {
      try { await boqRepository.createApproval({ boqId, approverId: project.Contractor.User.id, role: "CONTRACTOR", status: "PENDING" } as any); } catch {}
    }
    return boqRepository.findById(boqId);
  },

  async approve(actor: PublicUser, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanReadProject(actor, boq.projectId);
    const approval = await boqRepository.findApproval(boqId, actor.id);
    if (!approval) throw new ApiError(403, "FORBIDDEN", "not an approver for this boq");
    if (approval.status !== "PENDING") throw new ApiError(409, "CONFLICT", "approval already decided");
    const { prisma } = await import("../repositories/prisma");
    await prisma.$transaction(async (tx: any) => {
      await tx.boqApproval.update({ where: { id: approval.id }, data: { status: "APPROVED", comment: input.comment?.trim() || null, approvedAt: new Date() } });
      const fresh = await tx.boq.findUnique({ where: { id: boqId }, include: { BoqApproval: true } });
      if (!fresh) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
      const allApproved = (fresh.BoqApproval || []).every((a: any) => a.status === "APPROVED");
      if (allApproved) {
        await tx.boq.update({ where: { id: boqId }, data: { status: "APPROVED", isOfficial: true, approvedAt: new Date() } });
      }
    });
    return boqRepository.findById(boqId);
  },

  async reject(actor: PublicUser, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanReadProject(actor, boq.projectId);
    const approval = await boqRepository.findApproval(boqId, actor.id);
    if (!approval) throw new ApiError(403, "FORBIDDEN", "not an approver for this boq");
    await boqRepository.updateApproval(approval.id, { status: "REJECTED", comment: input.comment?.trim() || null, approvedAt: new Date() } as any);
    await boqRepository.update(boqId, { status: "REJECTED" } as any);
    return boqRepository.findById(boqId);
  },

  async createVariation(actor: PublicUser, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if (!boq.isOfficial && boq.status !== "APPROVED") {
      throw new ApiError(409, "CONFLICT", "variations require an official/approved BOQ");
    }
    const variationNo = input.variationNo?.trim() || `VAR-${Date.now()}`;
    const variation = await boqRepository.createVariation({
      boqId,
      projectId: boq.projectId,
      variationNo,
      reason: input.reason?.trim() || "Variation",
      description: input.description?.trim() || null,
      status: "OPEN",
      snapshotBefore: { boq, items: (boq as any).BoqItem },
      snapshotAfter: input.snapshotAfter || { boq, items: (boq as any).BoqItem },
      totalDeltaMinor: input.totalDeltaMinor || 0,
      requestedById: actor.id,
    } as any);
    return variation;
  },

  async listTemplates() {
    return boqRepository.listTemplates();
  },

  async createSection(actor: any, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const section = await (boqRepository as any).createSection({
      boqId,
      sectionNumber: input.sectionNumber?.trim() || null,
      title: input.title?.trim() || "Section",
      description: input.description?.trim() || null,
      sortOrder: input.sortOrder ?? 0,
    });
    await (this as any).recalculate(boqId);
    return section;
  },

  async updateSection(actor: any, sectionId: string, input: any) {
    const section: any = await (boqRepository as any).findSectionById(sectionId);
    if (!section) throw new ApiError(404, "BOQ_SECTION_NOT_FOUND", "boq section not found");
    const boq = await boqRepository.findById(section.boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const updated = await (boqRepository as any).updateSection(sectionId, {
      sectionNumber: input.sectionNumber?.trim() || null,
      title: input.title?.trim() || section.title,
      description: input.description?.trim() || null,
      sortOrder: input.sortOrder ?? section.sortOrder,
    });
    await (this as any).recalculate(section.boqId);
    return updated;
  },

  async deleteSection(actor: any, sectionId: string) {
    const section: any = await (boqRepository as any).findSectionById(sectionId);
    if (!section) throw new ApiError(404, "BOQ_SECTION_NOT_FOUND", "boq section not found");
    const boq = await boqRepository.findById(section.boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const res = await (boqRepository as any).deleteSection(sectionId);
    await (this as any).recalculate(section.boqId);
    return res;
  },

  async createItem(actor: any, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const items = [input];
    const calc = boqCalculationService.calculate(items);
    const c = calc.items[0];
    const qty = Number(c.quantity.toString());
    if (qty < 0 && input.itemType !== "ADJUSTMENT") throw new ApiError(400, "VALIDATION_ERROR", "negative quantity not allowed for this item type");
    if (c.rateMinor < 0 && input.itemType !== "ADJUSTMENT") throw new ApiError(400, "VALIDATION_ERROR", "negative rate not allowed for this item type");
    const item = await boqRepository.createItem({
      boqId,
      code: input.code?.trim() || null,
      itemNumber: input.itemNumber?.trim() || null,
      section: input.section?.trim() || null,
      sectionId: input.sectionId || null,
      description: input.description?.trim() || "",
      unit: input.unit?.trim() || "",
      quantity: qty,
      rateMinor: c.rateMinor,
      amountMinor: c.amountMinor,
      itemType: input.itemType || "MEASURED",
      costComponent: input.costComponent?.trim() || null,
      notes: input.notes?.trim() || null,
      sortOrder: input.sortOrder ?? 0,
    } as any);
    await (this as any).recalculate(boqId);
    return item;
  },

  async updateItem(actor: any, itemId: string, input: any) {
    const item: any = await boqRepository.findItemById(itemId);
    if (!item) throw new ApiError(404, "BOQ_ITEM_NOT_FOUND", "boq item not found");
    const boq = await boqRepository.findById(item.boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const merged = { ...item, ...input };
    const calc = boqCalculationService.calculate([merged]);
    const c = calc.items[0];
    const qty = Number(c.quantity.toString());
    const itype = merged.itemType || item.itemType || "MEASURED";
    if (qty < 0 && itype !== "ADJUSTMENT") throw new ApiError(400, "VALIDATION_ERROR", "negative quantity not allowed for this item type");
    if (c.rateMinor < 0 && itype !== "ADJUSTMENT") throw new ApiError(400, "VALIDATION_ERROR", "negative rate not allowed for this item type");
    const updated = await boqRepository.updateItem(itemId, {
      code: input.code?.trim() || null,
      itemNumber: input.itemNumber?.trim() || null,
      section: input.section?.trim() || null,
      sectionId: input.sectionId !== undefined ? input.sectionId : item.sectionId,
      description: input.description?.trim() || item.description,
      unit: input.unit?.trim() || item.unit,
      quantity: qty,
      rateMinor: c.rateMinor,
      amountMinor: c.amountMinor,
      itemType: itype,
      costComponent: input.costComponent?.trim() || null,
      notes: input.notes?.trim() || null,
      sortOrder: input.sortOrder ?? item.sortOrder,
    } as any);
    await (this as any).recalculate(item.boqId);
    return updated;
  },

  async deleteItem(actor: any, itemId: string) {
    const item: any = await boqRepository.findItemById(itemId);
    if (!item) throw new ApiError(404, "BOQ_ITEM_NOT_FOUND", "boq item not found");
    const boq = await boqRepository.findById(item.boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const res = await boqRepository.deleteItem(itemId);
    await (this as any).recalculate(item.boqId);
    return res;
  },

  async upsertAdjustments(actor: any, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const adjustments = Array.isArray(input.adjustments) ? input.adjustments : [];
    if ((boqRepository as any).deleteAdjustments) await (boqRepository as any).deleteAdjustments(boqId);
    if (adjustments.length > 0 && (boqRepository as any).createAdjustments) {
      await (boqRepository as any).createAdjustments(adjustments.map((a: any, idx: number) => ({
        boqId,
        type: a.type || "OTHER",
        description: a.description?.trim() || "Adjustment",
        amountMinor: a.isPercentage ? 0 : Math.round(Number(a.amountMinor || 0)),
        isPercentage: !!a.isPercentage,
        percentage: a.percentage !== undefined && a.percentage !== null ? Number(a.percentage) : null,
        sortOrder: a.sortOrder ?? idx,
      })));
    }
    await (this as any).recalculate(boqId);
    const full: any = await boqRepository.findById(boqId);
    return full?.BoqAdjustment || [];
  },

  async updateBoq(actor: any, boqId: string, input: any) {
    const boq = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    await assertCanManageProject(actor, boq.projectId);
    if ((boq as any).status === "APPROVED" && (boq as any).isOfficial) throw new ApiError(409, "CONFLICT", "approved official boq cannot be modified");
    const data: any = {};
    if (input.title !== undefined) data.title = input.title?.trim() || boq.title;
    if (input.description !== undefined) data.description = input.description?.trim() || null;
    if (input.reference !== undefined) data.reference = input.reference?.trim() || null;
    if (input.preparedBy !== undefined) data.preparedBy = input.preparedBy?.trim() || null;
    if (input.assumptions !== undefined) data.assumptions = input.assumptions?.trim() || null;
    if (input.exclusions !== undefined) data.exclusions = input.exclusions?.trim() || null;
    if (input.notes !== undefined) data.notes = input.notes?.trim() || null;
    if (input.currency !== undefined) data.currency = input.currency || boq.currency;
    await boqRepository.update(boqId, data);
    return boqRepository.findById(boqId);
  },

  async recalculate(boqId: string) {
    const boq: any = await boqRepository.findById(boqId);
    if (!boq) throw new ApiError(404, "BOQ_NOT_FOUND", "boq not found");
    const items = boq.BoqItem || [];
    const adjustments = boq.BoqAdjustment || [];
    const calc = boqCalculationService.calculate(items, adjustments);
    await boqRepository.update(boqId, {
      subtotalMinor: calc.subtotalMinor,
      preliminariesMinor: calc.preliminariesMinor,
      provisionalSumsMinor: calc.provisionalSumsMinor,
      primeCostMinor: calc.primeCostMinor,
      contingencyMinor: calc.contingencyMinor,
      adjustmentsMinor: calc.adjustmentsMinor,
      vatMinor: calc.vatMinor,
      totalMinor: calc.totalMinor,
    } as any);
  },
};
