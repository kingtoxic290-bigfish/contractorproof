import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canCreateCompletion, canDecideCompletion, clean, required, requireReason, verifyProjectEvidence } from "./access";
import { projectNotificationService } from "../project-notification.service";

const include = { EvidenceLinks: true, History: { orderBy: { createdAt: "asc" } }, CreatedBy: { select: { id:true, fullName:true } }, DecidedBy: { select: { id:true, fullName:true } } } as any;
async function nextRef(tx: any, projectId: string, type: string) { const n = await tx.completionApplication.count({ where: { projectId, type } }); return `${type === "FINAL_COMPLETION" ? "FC" : "PC"}-${String(n+1).padStart(4,"0")}`; }
async function load(id: string) { const row = await (prisma as any).completionApplication.findUnique({ where: { id }, include }); if (!row) throw new ApiError(404,"NOT_FOUND","completion application not found"); return row; }

export const completionApplicationService = {
  async list(actor: PublicUser, projectId: string) { await assertProjectRead(actor, projectId); return (prisma as any).completionApplication.findMany({ where: { projectId }, include, orderBy: [{ updatedAt:"desc" }] }); },
  async get(actor: PublicUser, id: string) { const row = await load(id); await assertProjectRead(actor, row.projectId); return row; },
  async create(actor: PublicUser, projectId: string, input: any) {
    const project = await assertProjectRead(actor, projectId);
    if (!canCreateCompletion(actor, project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const type = input.type === "FINAL_COMPLETION" ? "FINAL_COMPLETION" : "PRACTICAL_COMPLETION";
    const proposedCompletionDate = input.proposedCompletionDate ? new Date(input.proposedCompletionDate) : null;
    if (!proposedCompletionDate || Number.isNaN(proposedCompletionDate.getTime())) throw new ApiError(400,"VALIDATION_ERROR","proposedCompletionDate is required");
    const completionStatement = required(input.completionStatement, "completionStatement");
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    const idem = clean(input.idempotencyKey);
    if (idem) { const ex = await (prisma as any).completionApplication.findFirst({ where: { projectId, createdById: actor.id, idempotencyKey: idem }, include }); if (ex) return ex; }
    return prisma.$transaction(async (tx: any) => {
      const reference = clean(input.reference) || await nextRef(tx, projectId, type);
      const row = await tx.completionApplication.create({ data: { projectId, reference, type, status: "DRAFT", version: 1, proposedCompletionDate, completionStatement, outstandingWorkSummary: clean(input.outstandingWorkSummary), contractorNotes: clean(input.contractorNotes), createdById: actor.id, linkedPaymentMilestoneRef: clean(input.linkedPaymentMilestoneRef), metadata: input.metadata ?? null, idempotencyKey: idem } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.completionApplicationEvidence.create({ data: { applicationId: row.id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.completionApplicationHistory.create({ data: { applicationId: row.id, projectId, actorId: actor.id, action: "CREATED", toStatus: "DRAFT", version: 1, details: { type, reference } } });
      return tx.completionApplication.findUnique({ where: { id: row.id }, include });
    });
  },
  async updateDraft(actor: PublicUser, id: string, input: any) {
    const row = await load(id); const project = await assertProjectRead(actor, row.projectId);
    if (!["DRAFT","CORRECTION_REQUESTED"].includes(row.status)) throw new ApiError(409,"INVALID_STATE","only draft or correction-requested applications can be edited");
    if (!(actor.role==="ADMIN" || (canCreateCompletion(actor, project) && row.createdById === actor.id))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    if (Number(input.expectedVersion ?? row.version) !== row.version) throw new ApiError(409,"STALE_VERSION","application was updated by another action");
    if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.completionApplication.findUnique({ where: { id } });
      if (!cur || cur.version !== row.version) throw new ApiError(409,"CONFLICT","application state changed");
      const data: any = { version: { increment: 1 } };
      if (input.proposedCompletionDate) data.proposedCompletionDate = new Date(input.proposedCompletionDate);
      for (const k of ["completionStatement","outstandingWorkSummary","contractorNotes","linkedPaymentMilestoneRef"]) if (input[k] !== undefined) data[k] = clean(input[k]);
      await tx.completionApplication.update({ where: { id, version: cur.version }, data });
      if (input.evidenceLinks) {
        await tx.completionApplicationEvidence.deleteMany({ where: { applicationId: id } });
        for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.completionApplicationEvidence.create({ data: { applicationId: id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      }
      await tx.completionApplicationHistory.create({ data: { applicationId: id, projectId: row.projectId, actorId: actor.id, action: "UPDATED", fromStatus: cur.status, toStatus: cur.status, version: cur.version+1 } });
      return tx.completionApplication.findUnique({ where: { id }, include });
    });
  },
  async transition(actor: PublicUser, id: string, action: string, input: any = {}) {
    const row = await load(id); const project = await assertProjectRead(actor, row.projectId);
    const expectedVersion = Number(input.expectedVersion ?? row.version);
    return prisma.$transaction(async (tx: any) => {
      const cur = await tx.completionApplication.findUnique({ where: { id }, include }); if (!cur) throw new ApiError(404,"NOT_FOUND","not found");
      if (cur.version !== expectedVersion) throw new ApiError(409,"STALE_VERSION","application was updated by another action");
      const w = { id, version: cur.version }; let updated: any;
      if (action === "SUBMIT") {
        if (!["DRAFT","CORRECTION_REQUESTED"].includes(cur.status) || !(actor.role==="ADMIN" || (canCreateCompletion(actor,project) && cur.createdById===actor.id))) throw new ApiError(403,"FORBIDDEN","cannot submit");
        updated = await tx.completionApplication.update({ where: w, data: { status:"SUBMITTED", submittedAt: cur.submittedAt || new Date(), submittedById: actor.id, correctionRequest: null, decisionReason: null, version:{increment:1} } });
      } else if (action === "REQUEST_CORRECTION") {
        if (!canDecideCompletion(actor,project) || cur.status!=="SUBMITTED") throw new ApiError(403,"FORBIDDEN","cannot request correction");
        updated = await tx.completionApplication.update({ where: w, data: { status:"CORRECTION_REQUESTED", reviewedAt:new Date(), reviewedById:actor.id, correctionRequest: requireReason(input.reason,"correction request"), version:{increment:1} } });
      } else if (action === "ACCEPT") {
        if (!canDecideCompletion(actor,project) || cur.status!=="SUBMITTED") throw new ApiError(403,"FORBIDDEN","cannot accept");
        // Explicit authorized decision. Never releases escrow, never approves payment requests, never changes payment milestones, never closes defects.
        updated = await tx.completionApplication.update({ where: w, data: { status:"ACCEPTED", decidedAt:new Date(), decidedById:actor.id, acceptedAt:new Date(), decisionReason: requireReason(input.reason,"acceptance reason"), linkedPaymentMilestoneRef: clean(input.linkedPaymentMilestoneRef) ?? cur.linkedPaymentMilestoneRef, metadata: { ...(cur.metadata||{}), completionDecision:{ type: cur.type, acceptedById: actor.id, note:"Acceptance does not release escrow, approve payments, change milestones, or close defects." } }, version:{increment:1} } });
      } else if (action === "REJECT") {
        if (!canDecideCompletion(actor,project) || cur.status!=="SUBMITTED") throw new ApiError(403,"FORBIDDEN","cannot reject");
        updated = await tx.completionApplication.update({ where: w, data: { status:"REJECTED", decidedAt:new Date(), decidedById:actor.id, rejectedAt:new Date(), decisionReason: requireReason(input.reason,"rejection reason"), version:{increment:1} } });
      } else if (action === "WITHDRAW") {
        if (!(actor.role==="ADMIN" || (canCreateCompletion(actor,project) && cur.createdById===actor.id)) || !["DRAFT","SUBMITTED","CORRECTION_REQUESTED"].includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot withdraw");
        updated = await tx.completionApplication.update({ where: w, data: { status:"WITHDRAWN", withdrawnAt:new Date(), version:{increment:1} } });
      } else throw new ApiError(400,"VALIDATION_ERROR","unsupported action");
      await tx.completionApplicationHistory.create({ data: { applicationId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus: cur.status, toStatus: updated.status, reason: clean(input.reason), version: updated.version, details: { linkedPaymentMilestoneRef: updated.linkedPaymentMilestoneRef } } });
      return tx.completionApplication.findUnique({ where: { id }, include });
    }).then(async (res:any)=>{ try { await projectNotificationService.notifyCompletionApplication(res, action, actor.id); } catch {} return res; });
  },
};
