import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import { requireUuid } from "../evidence/validation";
import type { PublicUser } from "../../types";
import { assertProjectRead, canCreateContractAdmin, canDecideContractAdmin, canReviewContractAdmin, canSubmitContractAdmin, canWithdrawContractAdmin, clean, asIntMoney, requireReason } from "./access";
import { projectNotificationService } from "../project-notification.service";

type Status = "DRAFT"|"SUBMITTED"|"UNDER_REVIEW"|"CLARIFICATION_REQUESTED"|"APPROVED"|"REJECTED"|"WITHDRAWN"|"SUPERSEDED";
const DECIDABLE: Status[] = ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"];
const SUBMITTABLE: Status[] = ["DRAFT","CLARIFICATION_REQUESTED"];

async function nextRef(tx: any, projectId: string) {
  const n = await tx.contractAdminVariation.count({ where: { projectId } });
  return `VAR-${String(n + 1).padStart(4, "0")}`;
}

async function verifyEvidence(projectId: string, links: any[] = []) {
  for (const l of links) {
    if (l?.evidenceId) {
      const ev = await prisma.evidence.findUnique({ where: { id: String(l.evidenceId) }, include: { Milestone: true } as any });
      if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence must belong to the same project");
    }
  }
}
async function verifyBoqItems(projectId: string, items: any[] = []) {
  for (const it of items) {
    if (it?.boqItemId) {
      const row = await prisma.boqItem.findUnique({ where: { id: String(it.boqItemId) }, include: { Boq: { select: { projectId: true } } } as any });
      if (!row || (row as any).Boq?.projectId !== projectId) throw new ApiError(400, "INVALID_BOQ_ITEM", "BOQ item must belong to the same project");
    }
  }
}
async function verifyLinks(projectId: string, input: any) {
  if (input.linkedCommunicationId) {
    requireUuid(input.linkedCommunicationId, "linkedCommunicationId");
    const c = await (prisma as any).projectCommunication.findUnique({ where: { id: input.linkedCommunicationId }, select: { projectId: true } });
    if (!c || c.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "linked communication must belong to the same project");
  }
  if (input.linkedProgrammeId) {
    requireUuid(input.linkedProgrammeId, "linkedProgrammeId");
    const p = await prisma.projectProgramme.findUnique({ where: { id: input.linkedProgrammeId }, select: { projectId: true } });
    if (!p || p.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "linked programme must belong to the same project");
  }
}

function normalizeItems(items: any[] = []) {
  return items.map((it: any, idx: number) => {
    const itemType = ["ADDITION","OMISSION","ADJUSTMENT","PROVISIONAL"].includes(it?.itemType) ? it.itemType : "ADDITION";
    const description = clean(it?.description);
    if (!description) throw new ApiError(400, "VALIDATION_ERROR", "variation item description is required");
    const amountMinor = Number.isFinite(Number(it?.amountMinor)) && Number.isInteger(Number(it?.amountMinor)) ? Number(it.amountMinor) : 0;
    const rateMinor = it?.rateMinor == null || it?.rateMinor === "" ? null : asIntMoney(it.rateMinor, "rateMinor");
    return {
      itemType, description, unit: clean(it?.unit), boqItemId: it?.boqItemId ? String(it.boqItemId) : null,
      quantity: it?.quantity == null || it?.quantity === "" ? null : String(it.quantity), rateMinor, amountMinor, sortOrder: idx,
    };
  });
}

const include = {
  CreatedBy: { select: { id:true, fullName:true, role:true } },
  SubmittedBy: { select: { id:true, fullName:true, role:true } },
  ReviewedBy: { select: { id:true, fullName:true, role:true } },
  DecidedBy: { select: { id:true, fullName:true, role:true } },
  WithdrawnBy: { select: { id:true, fullName:true, role:true } },
  Items: { orderBy: { sortOrder: "asc" } },
  EvidenceLinks: { orderBy: { createdAt: "asc" } },
  History: { orderBy: { createdAt: "asc" } },
  ContractualImpacts: { orderBy: { createdAt: "desc" } },
  SupersededBy: { select: { id:true, reference:true, status:true } },
  Supersedes: { select: { id:true, reference:true, status:true } },
} as any;

async function load(id: string) {
  const row = await (prisma as any).contractAdminVariation.findUnique({ where: { id }, include });
  if (!row) throw new ApiError(404, "NOT_FOUND", "contract variation not found");
  return row;
}

export const contractAdminVariationService = {
  async list(actor: PublicUser, projectId: string, q: any = {}) {
    const project = await assertProjectRead(actor, projectId);
    void project;
    const where: any = { projectId };
    if (q.status) where.status = q.status;
    return (prisma as any).contractAdminVariation.findMany({ where, include, orderBy: [{ updatedAt: "desc" }], take: Math.min(Number(q.limit)||200, 500) });
  },
  async get(actor: PublicUser, id: string) {
    const row = await load(id);
    await assertProjectRead(actor, row.projectId);
    return row;
  },
  async create(actor: PublicUser, projectId: string, input: any) {
    requireUuid(projectId, "projectId");
    const project = await assertProjectRead(actor, projectId);
    if (!canCreateContractAdmin(actor, project)) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    const title = clean(input.title); if (!title) throw new ApiError(400, "VALIDATION_ERROR", "title is required");
    const description = clean(input.description); if (!description) throw new ApiError(400, "VALIDATION_ERROR", "description is required");
    const items = normalizeItems(input.items || []);
    await verifyEvidence(projectId, input.evidenceLinks || []);
    await verifyBoqItems(projectId, items);
    await verifyLinks(projectId, input);
    const idempotencyKey = clean(input.idempotencyKey);
    if (idempotencyKey) {
      const existing = await (prisma as any).contractAdminVariation.findFirst({ where: { projectId, createdById: actor.id, idempotencyKey }, include });
      if (existing) return existing;
    }
    return prisma.$transaction(async (tx: any) => {
      const reference = clean(input.reference) || await nextRef(tx, projectId);
      const row = await tx.contractAdminVariation.create({ data: {
        projectId, reference, title, description, reason: clean(input.reason), status: "DRAFT", version: 1,
        createdById: actor.id, claimedCostMinor: asIntMoney(input.claimedCostMinor, "claimedCostMinor"),
        assessedCostMinor: null, approvedCostMinor: null, currency: clean(input.currency) || "TZS",
        boqImpactSummary: clean(input.boqImpactSummary), scheduleImpactSummary: clean(input.scheduleImpactSummary),
        linkedCommunicationId: clean(input.linkedCommunicationId), linkedProgrammeId: clean(input.linkedProgrammeId),
        stableActivityId: clean(input.stableActivityId), idempotencyKey,
      }});
      if (items.length) await tx.contractAdminVariationItem.createMany({ data: items.map(it => ({ variationId: row.id, ...it, boqItemId: it.boqItemId || null })) });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.contractAdminVariationEvidence.create({ data: { variationId: row.id, evidenceId: e.evidenceId ? String(e.evidenceId) : null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.contractAdminVariationHistory.create({ data: { variationId: row.id, projectId, actorId: actor.id, action: "CREATED", toStatus: "DRAFT", version: 1, details: { title, itemCount: items.length } } });
      return tx.contractAdminVariation.findUnique({ where: { id: row.id }, include });
    });
  },
  async updateDraft(actor: PublicUser, id: string, input: any) {
    const row = await load(id);
    const project = await assertProjectRead(actor, row.projectId);
    if (!["DRAFT","CLARIFICATION_REQUESTED"].includes(row.status)) throw new ApiError(409, "INVALID_STATE", "only draft or clarification-requested variations can be edited");
    if (!(actor.role === "ADMIN" || (canCreateContractAdmin(actor, project) && row.createdById === actor.id))) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    if (Number(input.expectedVersion ?? row.version) !== row.version) throw new ApiError(409, "STALE_VERSION", "variation was updated by another action");
    if (input.items) await verifyBoqItems(row.projectId, input.items);
    if (input.evidenceLinks) await verifyEvidence(row.projectId, input.evidenceLinks);
    await verifyLinks(row.projectId, input);
    const items = input.items ? normalizeItems(input.items) : null;
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.contractAdminVariation.findUnique({ where: { id } });
      if (!cur || cur.version !== row.version || !["DRAFT","CLARIFICATION_REQUESTED"].includes(cur.status)) throw new ApiError(409, "CONFLICT", "variation state changed");
      const data: any = { version: { increment: 1 } };
      for (const k of ["title","description","reason","boqImpactSummary","scheduleImpactSummary","stableActivityId"]) if (input[k] !== undefined) data[k] = clean(input[k]);
      for (const k of ["linkedCommunicationId","linkedProgrammeId"]) if (input[k] !== undefined) data[k] = clean(input[k]);
      if (input.claimedCostMinor !== undefined) data.claimedCostMinor = asIntMoney(input.claimedCostMinor, "claimedCostMinor");
      if (input.assessedCostMinor !== undefined) data.assessedCostMinor = asIntMoney(input.assessedCostMinor, "assessedCostMinor");
      if (input.currency !== undefined) data.currency = clean(input.currency) || cur.currency;
      await tx.contractAdminVariation.update({ where: { id, version: cur.version }, data });
      if (items) {
        await tx.contractAdminVariationItem.deleteMany({ where: { variationId: id } });
        if (items.length) await tx.contractAdminVariationItem.createMany({ data: items.map(it => ({ variationId: id, ...it, boqItemId: it.boqItemId || null })) });
      }
      if (input.evidenceLinks) {
        await tx.contractAdminVariationEvidence.deleteMany({ where: { variationId: id } });
        for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.contractAdminVariationEvidence.create({ data: { variationId: id, evidenceId: e.evidenceId ? String(e.evidenceId) : null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      }
      await tx.contractAdminVariationHistory.create({ data: { variationId: id, projectId: row.projectId, actorId: actor.id, action: "UPDATED", fromStatus: cur.status, toStatus: cur.status, version: cur.version + 1 } });
      return tx.contractAdminVariation.findUnique({ where: { id }, include });
    });
  },
  async transition(actor: PublicUser, id: string, action: string, input: any = {}) {
    const row = await load(id);
    const project = await assertProjectRead(actor, row.projectId);
    const reason = clean(input.reason);
    const expectedVersion = Number(input.expectedVersion ?? row.version);
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.contractAdminVariation.findUnique({ where: { id }, include });
      if (!cur) throw new ApiError(404, "NOT_FOUND", "contract variation not found");
      if (cur.version !== expectedVersion) throw new ApiError(409, "STALE_VERSION", "variation was updated by another action");
      const baseWhere = { id, version: cur.version };
      let updated: any = null;
      if (action === "SUBMIT") {
        if (!SUBMITTABLE.includes(cur.status) || !canSubmitContractAdmin(actor, project, cur)) throw new ApiError(403, "FORBIDDEN", "cannot submit variation in current state");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "SUBMITTED", submittedAt: cur.submittedAt || new Date(), submittedById: actor.id, clarificationRequest: null, version: { increment: 1 } } });
      } else if (action === "REVIEW") {
        if (!canReviewContractAdmin(actor, project) || cur.status !== "SUBMITTED") throw new ApiError(403, "FORBIDDEN", "cannot move variation to review");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "UNDER_REVIEW", reviewedAt: new Date(), reviewedById: actor.id, version: { increment: 1 } } });
      } else if (action === "REQUEST_CLARIFICATION") {
        if (!canReviewContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot request clarification");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "CLARIFICATION_REQUESTED", reviewedAt: new Date(), reviewedById: actor.id, clarificationRequest: requireReason(reason, "clarification"), version: { increment: 1 } } });
      } else if (action === "WITHDRAW") {
        if (!canWithdrawContractAdmin(actor, project, cur) || !["DRAFT","SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot withdraw variation");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawnById: actor.id, version: { increment: 1 } } });
      } else if (action === "REJECT") {
        if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot reject variation");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "REJECTED", decidedAt: new Date(), decidedById: actor.id, decisionReason: requireReason(reason, "decision reason"), assessedCostMinor: input.assessedCostMinor !== undefined ? asIntMoney(input.assessedCostMinor,"assessedCostMinor") : cur.assessedCostMinor, version: { increment: 1 } } });
      } else if (action === "SUPERSEDE") {
        if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot supersede variation");
        updated = await tx.contractAdminVariation.update({ where: baseWhere, data: { status: "SUPERSEDED", decidedAt: new Date(), decidedById: actor.id, decisionReason: requireReason(reason, "decision reason"), version: { increment: 1 } } });
      } else if (action === "APPROVE") {
        updated = await this._approve(tx, actor, project, cur, input, baseWhere);
      } else throw new ApiError(400, "VALIDATION_ERROR", "unsupported action");
      await tx.contractAdminVariationHistory.create({ data: { variationId: id, projectId: row.projectId, actorId: actor.id, action, fromStatus: cur.status, toStatus: updated.status, reason: reason || null, version: updated.version, details: { assessedCostMinor: updated.assessedCostMinor, approvedCostMinor: updated.approvedCostMinor } } });
      return tx.contractAdminVariation.findUnique({ where: { id }, include });
    }).then(async (res: any) => {
      const eventMap: any = { SUBMIT:"SUBMITTED", REVIEW:"REVIEW", REQUEST_CLARIFICATION:"CLARIFICATION", REJECT:"DECIDED", APPROVE:"DECIDED", WITHDRAW:"WITHDRAWN", SUPERSEDE:"DECIDED" };
      try { await projectNotificationService.notifyContractAdminVariation(res, eventMap[action]||"REVIEW", actor.id); } catch {}
      return res;
    });
  },
  async _approve(tx: any, actor: PublicUser, project: any, cur: any, input: any, baseWhere: any) {
    if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot approve variation");
    const approvedCostMinor = asIntMoney(input.approvedCostMinor ?? cur.assessedCostMinor ?? cur.claimedCostMinor, "approvedCostMinor");
    if (approvedCostMinor == null) throw new ApiError(400, "VALIDATION_ERROR", "approvedCostMinor (or assessed/claimed amount) is required for approval");
    const decisionReason = requireReason(input.reason, "decision reason");
    const idem = clean(input.approvalIdempotencyKey) || `variation:${cur.id}:approve:${cur.version}`;
    const existingAmend = await tx.contractualAmendment.findUnique({ where: { idempotencyKey: idem } }).catch(()=>null);
    if (existingAmend) return tx.contractAdminVariation.findUnique({ where: { id: cur.id } });
    const updated = await tx.contractAdminVariation.update({ where: baseWhere, data: {
      status: "APPROVED", decidedAt: new Date(), decidedById: actor.id, decisionReason,
      assessedCostMinor: input.assessedCostMinor !== undefined ? asIntMoney(input.assessedCostMinor,"assessedCostMinor") : cur.assessedCostMinor,
      approvedCostMinor, version: { increment: 1 },
    }});
    // Contractual value impact is applied only through payment-agreement version history when agreement exists.
    // Never alters escrow, never creates payment approvals, never mutates payment milestones.
    const agreement = await tx.paymentAgreement.findUnique({ where: { projectId: cur.projectId } });
    let paymentAgreementVersionBefore: number | null = null;
    let paymentAgreementVersionAfter: number | null = null;
    let beforeValue: number | null = agreement?.contractValueMinor ?? null;
    let afterValue: number | null = null;
    if (agreement && Number.isInteger(approvedCostMinor)) {
      paymentAgreementVersionBefore = agreement.version;
      afterValue = agreement.contractValueMinor + approvedCostMinor;
      const nextVersion = agreement.version + 1;
      const content = JSON.stringify({ type:"CONTRACT_ADMIN_VARIATION_APPROVAL", variationId: cur.id, reference: cur.reference, approvedCostMinor, beforeContractValueMinor: agreement.contractValueMinor, afterContractValueMinor: afterValue, approvedById: actor.id, decidedAt: new Date().toISOString() });
      const contentHash = Buffer.from(content).toString("hex");
      await tx.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: nextVersion, content, contentHash, createdById: actor.id } });
      await tx.paymentAgreement.update({ where: { id: agreement.id }, data: { contractValueMinor: afterValue, version: nextVersion } });
      paymentAgreementVersionAfter = nextVersion;
      await tx.auditLog.create({ data: { userId: actor.id, action: "PAYMENT_AGREEMENT_CONTRACT_ADMIN_VARIATION", entityType: "PaymentAgreement", entityId: agreement.id, metadata: { variationId: cur.id, reference: cur.reference, approvedCostMinor, paymentAgreementVersionBefore, paymentAgreementVersionAfter } } });
    }
    await tx.contractualAmendment.create({ data: {
      projectId: cur.projectId, impactType: "VARIATION", status: "APPLIED", variationId: cur.id,
      paymentAgreementId: agreement?.id || null, paymentAgreementVersionBefore, paymentAgreementVersionAfter,
      beforeContractValueMinor: beforeValue, afterContractValueMinor: afterValue, approvedCostDeltaMinor: approvedCostMinor,
      approvedById: actor.id, reason: decisionReason, idempotencyKey: idem,
      details: { reference: cur.reference, assessedCostMinor: updated.assessedCostMinor, approvedCostMinor, noEscrowRelease: true, noPaymentApproval: true, noPaymentMilestoneMutation: true },
    }});
    // BOQ traceability: create BoqVariation audit record when a target BOQ is explicitly provided (additive, no destructive line-item mutation).
    if (clean(input.boqId)) {
      const boq = await tx.boq.findUnique({ where: { id: String(input.boqId) }, select: { id:true, projectId:true, isOfficial:true, status:true } });
      if (boq && boq.projectId === cur.projectId) {
        try {
          await tx.boqVariation.create({ data: {
            boqId: boq.id, projectId: cur.projectId, variationNo: `CA-${cur.reference}`, reason: decisionReason,
            description: `Approved contract-admin variation ${cur.reference}: ${cur.title}`.slice(0,500), status: "APPROVED",
            snapshotBefore: { source: "contract-admin", variationId: cur.id }, snapshotAfter: { approvedCostMinor, assessedCostMinor: updated.assessedCostMinor, claimedCostMinor: cur.claimedCostMinor },
            totalDeltaMinor: approvedCostMinor, requestedById: cur.createdById, approvedById: actor.id, approvedAt: new Date(),
          }});
        } catch {}
      }
    }
    return updated;
  },
};
