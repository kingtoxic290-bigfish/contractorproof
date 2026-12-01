import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import { requireUuid } from "../evidence/validation";
import type { PublicUser } from "../../types";
import { assertProjectRead, canCreateContractAdmin, canDecideContractAdmin, canReviewContractAdmin, canSubmitContractAdmin, canWithdrawContractAdmin, clean, asPositiveInt, requireReason } from "./access";
import { projectNotificationService } from "../project-notification.service";

type Status = "DRAFT"|"SUBMITTED"|"UNDER_REVIEW"|"CLARIFICATION_REQUESTED"|"APPROVED"|"REJECTED"|"WITHDRAWN"|"SUPERSEDED";
const DECIDABLE: Status[] = ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"];
const SUBMITTABLE: Status[] = ["DRAFT","CLARIFICATION_REQUESTED"];

async function nextRef(tx: any, projectId: string) {
  const n = await tx.extensionOfTimeApplication.count({ where: { projectId } });
  return `EOT-${String(n + 1).padStart(4, "0")}`;
}

async function verifyLinks(projectId: string, input: any) {
  if (input.linkedVariationId) {
    requireUuid(input.linkedVariationId, "linkedVariationId");
    const v = await (prisma as any).contractAdminVariation.findUnique({ where: { id: input.linkedVariationId }, select: { projectId: true } });
    if (!v || v.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "linked variation must belong to the same project");
  }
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
  if (input.linkedBaselineId) {
    requireUuid(input.linkedBaselineId, "linkedBaselineId");
    const b = await prisma.programmeBaseline.findUnique({ where: { id: input.linkedBaselineId }, select: { programme: { select: { projectId: true } } } as any });
    if (!b || (b as any).programme?.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "linked baseline must belong to the same project");
  }
  if (input.linkedRevisionId) {
    requireUuid(input.linkedRevisionId, "linkedRevisionId");
    const r = await (prisma as any).programmeRevision.findUnique({ where: { id: input.linkedRevisionId }, select: { projectId: true } });
    if (!r || r.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "linked revision must belong to the same project");
  }
}
async function verifyEvidence(projectId: string, links: any[] = []) {
  for (const l of links) {
    if (l?.evidenceId) {
      const ev = await prisma.evidence.findUnique({ where: { id: String(l.evidenceId) }, include: { Milestone: true } as any });
      if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence must belong to the same project");
    }
  }
}

const include = {
  CreatedBy: { select: { id:true, fullName:true, role:true } },
  SubmittedBy: { select: { id:true, fullName:true, role:true } },
  ReviewedBy: { select: { id:true, fullName:true, role:true } },
  DecidedBy: { select: { id:true, fullName:true, role:true } },
  WithdrawnBy: { select: { id:true, fullName:true, role:true } },
  LinkedVariation: { select: { id:true, reference:true, status:true, title:true } },
  EvidenceLinks: { orderBy: { createdAt: "asc" } },
  History: { orderBy: { createdAt: "asc" } },
  ContractualImpacts: { orderBy: { createdAt: "desc" } },
  SupersededBy: { select: { id:true, reference:true, status:true } },
  Supersedes: { select: { id:true, reference:true, status:true } },
} as any;

async function load(id: string) {
  const row = await (prisma as any).extensionOfTimeApplication.findUnique({ where: { id }, include });
  if (!row) throw new ApiError(404, "NOT_FOUND", "EOT application not found");
  return row;
}

export const extensionOfTimeService = {
  async list(actor: PublicUser, projectId: string, q: any = {}) {
    await assertProjectRead(actor, projectId);
    const where: any = { projectId };
    if (q.status) where.status = q.status;
    return (prisma as any).extensionOfTimeApplication.findMany({ where, include, orderBy: [{ updatedAt: "desc" }], take: Math.min(Number(q.limit)||200, 500) });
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
    const delayEventDescription = clean(input.delayEventDescription); if (!delayEventDescription) throw new ApiError(400, "VALIDATION_ERROR", "delayEventDescription is required");
    await verifyLinks(projectId, input);
    await verifyEvidence(projectId, input.evidenceLinks || []);
    const idempotencyKey = clean(input.idempotencyKey);
    if (idempotencyKey) {
      const existing = await (prisma as any).extensionOfTimeApplication.findFirst({ where: { projectId, createdById: actor.id, idempotencyKey }, include });
      if (existing) return existing;
    }
    return prisma.$transaction(async (tx: any) => {
      const reference = clean(input.reference) || await nextRef(tx, projectId);
      const row = await tx.extensionOfTimeApplication.create({ data: {
        projectId, reference, title, delayEventDescription, contractualBasis: clean(input.contractualBasis),
        linkedVariationId: clean(input.linkedVariationId), status: "DRAFT", version: 1, createdById: actor.id,
        claimedDays: asPositiveInt(input.claimedDays, "claimedDays"), assessedDays: null, approvedDays: null,
        originalCompletionDate: input.originalCompletionDate ? new Date(input.originalCompletionDate) : (project.contractEndDate ? new Date(project.contractEndDate) : null),
        mitigationNotes: clean(input.mitigationNotes), programmeImpactSummary: clean(input.programmeImpactSummary),
        linkedProgrammeId: clean(input.linkedProgrammeId), linkedBaselineId: clean(input.linkedBaselineId),
        linkedRevisionId: clean(input.linkedRevisionId), linkedCommunicationId: clean(input.linkedCommunicationId),
        stableActivityId: clean(input.stableActivityId), idempotencyKey,
      }});
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.extensionOfTimeEvidence.create({ data: { eotId: row.id, evidenceId: e.evidenceId ? String(e.evidenceId) : null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.extensionOfTimeHistory.create({ data: { eotId: row.id, projectId, actorId: actor.id, action: "CREATED", toStatus: "DRAFT", version: 1, details: { title } } });
      return tx.extensionOfTimeApplication.findUnique({ where: { id: row.id }, include });
    });
  },
  async updateDraft(actor: PublicUser, id: string, input: any) {
    const row = await load(id);
    const project = await assertProjectRead(actor, row.projectId);
    if (!["DRAFT","CLARIFICATION_REQUESTED"].includes(row.status)) throw new ApiError(409, "INVALID_STATE", "only draft or clarification-requested EOT applications can be edited");
    if (!(actor.role === "ADMIN" || (canCreateContractAdmin(actor, project) && row.createdById === actor.id))) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    if (Number(input.expectedVersion ?? row.version) !== row.version) throw new ApiError(409, "STALE_VERSION", "application was updated by another action");
    await verifyLinks(row.projectId, input);
    if (input.evidenceLinks) await verifyEvidence(row.projectId, input.evidenceLinks);
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.extensionOfTimeApplication.findUnique({ where: { id } });
      if (!cur || cur.version !== row.version || !["DRAFT","CLARIFICATION_REQUESTED"].includes(cur.status)) throw new ApiError(409, "CONFLICT", "application state changed");
      const data: any = { version: { increment: 1 } };
      for (const k of ["title","delayEventDescription","contractualBasis","mitigationNotes","programmeImpactSummary","stableActivityId"]) if (input[k] !== undefined) data[k] = clean(input[k]);
      for (const k of ["linkedVariationId","linkedProgrammeId","linkedBaselineId","linkedRevisionId","linkedCommunicationId"]) if (input[k] !== undefined) data[k] = clean(input[k]);
      if (input.claimedDays !== undefined) data.claimedDays = asPositiveInt(input.claimedDays, "claimedDays");
      if (input.assessedDays !== undefined) data.assessedDays = asPositiveInt(input.assessedDays, "assessedDays");
      if (input.originalCompletionDate !== undefined) data.originalCompletionDate = input.originalCompletionDate ? new Date(input.originalCompletionDate) : null;
      await tx.extensionOfTimeApplication.update({ where: { id, version: cur.version }, data });
      if (input.evidenceLinks) {
        await tx.extensionOfTimeEvidence.deleteMany({ where: { eotId: id } });
        for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.extensionOfTimeEvidence.create({ data: { eotId: id, evidenceId: e.evidenceId ? String(e.evidenceId) : null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      }
      await tx.extensionOfTimeHistory.create({ data: { eotId: id, projectId: row.projectId, actorId: actor.id, action: "UPDATED", fromStatus: cur.status, toStatus: cur.status, version: cur.version + 1 } });
      return tx.extensionOfTimeApplication.findUnique({ where: { id }, include });
    });
  },
  async transition(actor: PublicUser, id: string, action: string, input: any = {}) {
    const row = await load(id);
    const project = await assertProjectRead(actor, row.projectId);
    const reason = clean(input.reason);
    const expectedVersion = Number(input.expectedVersion ?? row.version);
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.extensionOfTimeApplication.findUnique({ where: { id }, include });
      if (!cur) throw new ApiError(404, "NOT_FOUND", "EOT application not found");
      if (cur.version !== expectedVersion) throw new ApiError(409, "STALE_VERSION", "application was updated by another action");
      const baseWhere = { id, version: cur.version };
      let updated: any = null;
      if (action === "SUBMIT") {
        if (!SUBMITTABLE.includes(cur.status) || !canSubmitContractAdmin(actor, project, cur)) throw new ApiError(403, "FORBIDDEN", "cannot submit EOT application");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "SUBMITTED", submittedAt: cur.submittedAt || new Date(), submittedById: actor.id, clarificationRequest: null, version: { increment: 1 } } });
      } else if (action === "REVIEW") {
        if (!canReviewContractAdmin(actor, project) || cur.status !== "SUBMITTED") throw new ApiError(403, "FORBIDDEN", "cannot move EOT application to review");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "UNDER_REVIEW", reviewedAt: new Date(), reviewedById: actor.id, version: { increment: 1 } } });
      } else if (action === "REQUEST_CLARIFICATION") {
        if (!canReviewContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot request clarification");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "CLARIFICATION_REQUESTED", reviewedAt: new Date(), reviewedById: actor.id, clarificationRequest: requireReason(reason, "clarification"), version: { increment: 1 } } });
      } else if (action === "WITHDRAW") {
        if (!canWithdrawContractAdmin(actor, project, cur) || !["DRAFT","SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot withdraw EOT application");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "WITHDRAWN", withdrawnAt: new Date(), withdrawnById: actor.id, version: { increment: 1 } } });
      } else if (action === "REJECT") {
        if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot reject EOT application");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "REJECTED", decidedAt: new Date(), decidedById: actor.id, decisionReason: requireReason(reason, "decision reason"), assessedDays: input.assessedDays !== undefined ? asPositiveInt(input.assessedDays,"assessedDays") : cur.assessedDays, version: { increment: 1 } } });
      } else if (action === "SUPERSEDE") {
        if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot supersede EOT application");
        updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: { status: "SUPERSEDED", decidedAt: new Date(), decidedById: actor.id, decisionReason: requireReason(reason, "decision reason"), version: { increment: 1 } } });
      } else if (action === "APPROVE") {
        updated = await this._approve(tx, actor, project, cur, input, baseWhere);
      } else throw new ApiError(400, "VALIDATION_ERROR", "unsupported action");
      await tx.extensionOfTimeHistory.create({ data: { eotId: id, projectId: row.projectId, actorId: actor.id, action, fromStatus: cur.status, toStatus: updated.status, reason: reason || null, version: updated.version, details: { assessedDays: updated.assessedDays, approvedDays: updated.approvedDays, revisedCompletionDate: updated.revisedCompletionDate } } });
      return tx.extensionOfTimeApplication.findUnique({ where: { id }, include });
    }).then(async (res: any) => {
      const eventMap: any = { SUBMIT:"SUBMITTED", REVIEW:"REVIEW", REQUEST_CLARIFICATION:"CLARIFICATION", REJECT:"DECIDED", APPROVE:"DECIDED", WITHDRAW:"WITHDRAWN", SUPERSEDE:"DECIDED" };
      try { await projectNotificationService.notifyEotApplication(res, eventMap[action]||"REVIEW", actor.id); } catch {}
      return res;
    });
  },
  async _approve(tx: any, actor: PublicUser, project: any, cur: any, input: any, baseWhere: any) {
    if (!canDecideContractAdmin(actor, project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403, "FORBIDDEN", "cannot approve EOT application");
    const approvedDays = asPositiveInt(input.approvedDays ?? cur.assessedDays ?? cur.claimedDays, "approvedDays");
    if (approvedDays == null) throw new ApiError(400, "VALIDATION_ERROR", "approvedDays (or assessed/claimed days) is required for approval");
    const decisionReason = requireReason(input.reason, "decision reason");
    const idem = clean(input.approvalIdempotencyKey) || `eot:${cur.id}:approve:${cur.version}`;
    const existingAmend = await tx.contractualAmendment.findUnique({ where: { idempotencyKey: idem } }).catch(()=>null);
    if (existingAmend) return tx.extensionOfTimeApplication.findUnique({ where: { id: cur.id } });
    const original = cur.originalCompletionDate ? new Date(cur.originalCompletionDate) : (project.contractEndDate ? new Date(project.contractEndDate) : null);
    const revised = input.revisedCompletionDate ? new Date(input.revisedCompletionDate)
      : (original ? new Date(original.getTime() + approvedDays * 24 * 60 * 60 * 1000) : null);
    const updated = await tx.extensionOfTimeApplication.update({ where: baseWhere, data: {
      status: "APPROVED", decidedAt: new Date(), decidedById: actor.id, decisionReason,
      assessedDays: input.assessedDays !== undefined ? asPositiveInt(input.assessedDays,"assessedDays") : cur.assessedDays,
      approvedDays, originalCompletionDate: original, revisedCompletionDate: revised, version: { increment: 1 },
    }});
    // Contractual completion date impact only on authorized approval. Never mutates escrow/payments/milestones.
    let beforeEnd: Date | null = project.contractEndDate ? new Date(project.contractEndDate) : null;
    if (revised) {
      await tx.project.update({ where: { id: cur.projectId }, data: { contractEndDate: revised, updatedAt: new Date() } });
      await tx.auditLog.create({ data: { userId: actor.id, action: "PROJECT_CONTRACT_END_DATE_EOT", entityType: "Project", entityId: cur.projectId, metadata: { eotApplicationId: cur.id, reference: cur.reference, approvedDays, beforeContractEndDate: beforeEnd, afterContractEndDate: revised } } });
    }
    await tx.contractualAmendment.create({ data: {
      projectId: cur.projectId, impactType: "EXTENSION_OF_TIME", status: "APPLIED", eotApplicationId: cur.id,
      beforeContractEndDate: beforeEnd, afterContractEndDate: revised, approvedDaysDelta: approvedDays,
      approvedById: actor.id, reason: decisionReason, idempotencyKey: idem,
      details: { reference: cur.reference, assessedDays: updated.assessedDays, approvedDays, originalCompletionDate: original, revisedCompletionDate: revised, noEscrowRelease: true, noPaymentApproval: true, noPaymentMilestoneMutation: true },
    }});
    return updated;
  },
};
