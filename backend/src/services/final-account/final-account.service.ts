import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canDecideFinalAccount, canPrepareFinalAccount, clean, required, requireReason, verifyProjectEvidence, asMoneyMinor } from "./access";
import { finalAccountReconciliationService } from "./reconciliation.service";
import { projectNotificationService } from "../project-notification.service";

const include = { Items:true, EvidenceLinks:true, History:{ orderBy:{ createdAt:"asc" } }, CreatedBy:{ select:{ id:true, fullName:true } }, DecidedBy:{ select:{ id:true, fullName:true } } } as any;
const EDITABLE = ["DRAFT","CLARIFICATION_REQUESTED","CORRECTION_REQUESTED"];
const DECIDABLE = ["SUBMITTED","RESUBMITTED"];

async function nextRef(tx:any, projectId:string){ const n=await tx.finalAccount.count({ where:{ projectId } }); return `FA-${String(n+1).padStart(4,"0")}`; }
async function load(id:string){ const row = await (prisma as any).finalAccount.findUnique({ where:{ id }, include }); if(!row) throw new ApiError(404,"NOT_FOUND","final account not found"); return row; }

function normalizeItems(items:any[]=[], createdById:string, finalAccountId?:string){
  return (items||[]).map((it:any)=>{
    const title = clean(it?.title); if(!title) throw new ApiError(400,"VALIDATION_ERROR","item title is required");
    const type = ["ADJUSTMENT","DEDUCTION_CLAIM","RETENTION_NOTE","DISPUTED_ITEM","UNRESOLVED_MATTER","NOTE"].includes(it?.type)?it.type:"NOTE";
    return { finalAccountId, type, title, description: clean(it?.description), contractualBasis: clean(it?.contractualBasis), amountMinor: asMoneyMinor(it?.amountMinor,"amountMinor"), disputedAmountMinor: asMoneyMinor(it?.disputedAmountMinor,"disputedAmountMinor"), status: ["PROPOSED","ACCEPTED","DISPUTED","WITHDRAWN","NOTED"].includes(it?.status)?it.status:"PROPOSED", sourceType: clean(it?.sourceType), sourceId: clean(it?.sourceId), createdById };
  });
}

export const finalAccountService = {
  async list(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).finalAccount.findMany({ where:{ projectId }, include, orderBy:[{ updatedAt:"desc" }] }); },
  async get(actor:PublicUser, id:string){ const row=await load(id); await assertProjectRead(actor,row.projectId); return row; },
  async compute(actor:PublicUser, projectId:string){ return finalAccountReconciliationService.compute(actor, projectId); },

  async create(actor:PublicUser, projectId:string, input:any){
    const project = await assertProjectRead(actor, projectId);
    if (!canPrepareFinalAccount(actor, project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    const computation = await finalAccountReconciliationService.compute(actor, projectId);
    return prisma.$transaction(async (tx:any)=>{
      const reference = clean(input.reference) || await nextRef(tx, projectId);
      const row = await tx.finalAccount.create({ data:{
        projectId, reference, status:"DRAFT", version:1, currency: computation.currency || "TZS",
        proposedFinalAmountMinor: asMoneyMinor(input.proposedFinalAmountMinor ?? computation.figures?.revisedContractValueMinor?.value, "proposedFinalAmountMinor"),
        reconciliationDifferenceMinor: asMoneyMinor(input.reconciliationDifferenceMinor, "reconciliationDifferenceMinor"),
        contractorNarrative: clean(input.contractorNarrative),
        currentComputation: computation, sourceSummary: computation.authoritativeSources,
        createdById: actor.id,
      }});
      const items = normalizeItems(input.items||[], actor.id, row.id);
      if (items.length) await tx.finalAccountItem.createMany({ data: items });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.finalAccountEvidence.create({ data:{ finalAccountId: row.id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.finalAccountHistory.create({ data:{ finalAccountId: row.id, projectId, actorId: actor.id, action:"CREATED", toStatus:"DRAFT", version:1, details:{ reference } } });
      return tx.finalAccount.findUnique({ where:{ id: row.id }, include });
    });
  },

  async updateDraft(actor:PublicUser, id:string, input:any){
    const row = await load(id); const project = await assertProjectRead(actor, row.projectId);
    if (!EDITABLE.includes(row.status)) throw new ApiError(409,"INVALID_STATE","only draft/clarification/correction-requested final accounts can be edited");
    if (!(actor.role==="ADMIN" || (canPrepareFinalAccount(actor,project) && row.createdById===actor.id))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    if (Number(input.expectedVersion ?? row.version) !== row.version) throw new ApiError(409,"STALE_VERSION","final account was updated by another action");
    if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    const computation = input.refreshComputation ? await finalAccountReconciliationService.compute(actor, row.projectId) : null;
    return prisma.$transaction(async (tx:any)=>{
      const cur = await tx.finalAccount.findUnique({ where:{ id } });
      if (!cur || cur.version !== row.version || !EDITABLE.includes(cur.status)) throw new ApiError(409,"CONFLICT","final account state changed");
      const data:any = { version:{ increment:1 } };
      if (input.proposedFinalAmountMinor !== undefined) data.proposedFinalAmountMinor = asMoneyMinor(input.proposedFinalAmountMinor,"proposedFinalAmountMinor");
      if (input.reconciliationDifferenceMinor !== undefined) data.reconciliationDifferenceMinor = asMoneyMinor(input.reconciliationDifferenceMinor,"reconciliationDifferenceMinor");
      if (input.contractorNarrative !== undefined) data.contractorNarrative = clean(input.contractorNarrative);
      if (computation) { data.currentComputation = computation; data.sourceSummary = computation.authoritativeSources; data.currency = computation.currency || cur.currency; }
      await tx.finalAccount.update({ where:{ id, version: cur.version }, data });
      if (input.items) {
        await tx.finalAccountItem.deleteMany({ where:{ finalAccountId:id } });
        const items = normalizeItems(input.items, actor.id, id);
        if (items.length) await tx.finalAccountItem.createMany({ data: items });
      }
      if (input.evidenceLinks) {
        await tx.finalAccountEvidence.deleteMany({ where:{ finalAccountId:id } });
        for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.finalAccountEvidence.create({ data:{ finalAccountId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      }
      await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action:"UPDATED", fromStatus:cur.status, toStatus:cur.status, version:cur.version+1, details:{ refreshed: !!computation } } });
      return tx.finalAccount.findUnique({ where:{ id }, include });
    });
  },

  async transition(actor:PublicUser, id:string, action:string, input:any={}){
    const row = await load(id); const project = await assertProjectRead(actor, row.projectId);
    const expectedVersion = Number(input.expectedVersion ?? row.version);
    return prisma.$transaction(async (tx:any)=>{
      const cur = await tx.finalAccount.findUnique({ where:{ id }, include }); if(!cur) throw new ApiError(404,"NOT_FOUND","not found");
      if (cur.version !== expectedVersion) throw new ApiError(409,"STALE_VERSION","final account was updated by another action");
      const w = { id, version: cur.version };
      let updated:any;
      if (action === "SUBMIT" || action === "RESUBMIT") {
        if (!EDITABLE.includes(cur.status) || !(actor.role==="ADMIN" || (canPrepareFinalAccount(actor,project) && cur.createdById===actor.id))) throw new ApiError(403,"FORBIDDEN","cannot submit final account");
        const computation = await finalAccountReconciliationService.compute(actor, row.projectId);
        // Immutable snapshot at submission/resubmission: figures + source references + linked records/items used.
        const snapshot = {
          submittedAt: new Date().toISOString(), submittedById: actor.id, action,
          projectId: cur.projectId, reference: cur.reference, currency: computation.currency,
          proposedFinalAmountMinor: cur.proposedFinalAmountMinor, reconciliationDifferenceMinor: cur.reconciliationDifferenceMinor,
          items: (cur.Items||[]).map((it:any)=>({ id:it.id, type:it.type, title:it.title, amountMinor:it.amountMinor, disputedAmountMinor:it.disputedAmountMinor, status:it.status, sourceType:it.sourceType, sourceId:it.sourceId, contractualBasis:it.contractualBasis })),
          computation,
        };
        const nextStatus = action === "RESUBMIT" ? "RESUBMITTED" : "SUBMITTED";
        updated = await tx.finalAccount.update({ where:w, data:{ status: nextStatus, submittedAt: new Date(), submittedById: actor.id, clarificationRequest:null, clientDecisionReason:null, currentComputation: computation, sourceSummary: computation.authoritativeSources, submittedSnapshot: snapshot, version:{ increment:1 } } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: clean(input.reason), version:updated.version, snapshot, details:{ note:"Snapshot preserved; later changes do not rewrite this submission." } } });
      } else if (action === "REQUEST_CLARIFICATION" || action === "REQUEST_CORRECTION") {
        if (!canDecideFinalAccount(actor,project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot request clarification/correction");
        const toStatus = action === "REQUEST_CORRECTION" ? "CORRECTION_REQUESTED" : "CLARIFICATION_REQUESTED";
        updated = await tx.finalAccount.update({ where:w, data:{ status: toStatus, clarificationRequest: requireReason(input.reason, "reason"), decidedAt:new Date(), decidedById: actor.id, version:{ increment:1 } } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: input.reason, version:updated.version, snapshot: cur.submittedSnapshot } });
      } else if (action === "DISPUTE") {
        if (!canDecideFinalAccount(actor,project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot dispute final account");
        // Final-account dispute is distinct from payment dispute/defect. Record only; no execution.
        const disputedAmountMinor = asMoneyMinor(input.disputedAmountMinor ?? input.disputedTotalMinor, "disputedAmountMinor");
        updated = await tx.finalAccount.update({ where:w, data:{ status:"DISPUTED", disputedAt:new Date(), decidedAt:new Date(), decidedById: actor.id, disputedAmountMinor, clientDecisionReason: requireReason(input.reason, "dispute reason"), version:{ increment:1 } } });
        if (Array.isArray(input.items)) {
          for (const it of input.items) {
            if (it?.id) await tx.finalAccountItem.updateMany({ where:{ id:String(it.id), finalAccountId:id }, data:{ status: "DISPUTED", disputedAmountMinor: asMoneyMinor(it.disputedAmountMinor, "disputedAmountMinor"), description: clean(it.description) ?? undefined } });
          }
        }
        if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.finalAccountEvidence.create({ data:{ finalAccountId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: input.reason, version:updated.version, snapshot: cur.submittedSnapshot, details:{ disputedAmountMinor, note:"Final-account dispute recorded only; distinct from payment dispute/defect. No escrow/payment/contract mutation." } } });
      } else if (action === "AGREE") {
        if (!canDecideFinalAccount(actor,project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot agree final account");
        // Agreement records reconciliation only. NEVER releases escrow, executes payment, creates approvals/instructions, mutates milestones/agreement values/variations/contract terms.
        const agreedFinalAmountMinor = asMoneyMinor(input.agreedFinalAmountMinor ?? cur.proposedFinalAmountMinor, "agreedFinalAmountMinor");
        updated = await tx.finalAccount.update({ where:w, data:{ status:"AGREED", agreedAt:new Date(), decidedAt:new Date(), decidedById: actor.id, agreedFinalAmountMinor, clientDecisionReason: requireReason(input.reason, "agreement reason"), version:{ increment:1 } } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: input.reason, version:updated.version, snapshot: cur.submittedSnapshot, details:{ agreedFinalAmountMinor, safeguards:{ noEscrowRelease:true, noPaymentApproval:true, noPaymentExecution:true, noMilestoneMutation:true, noAgreementValueMutation:true, noVariationMutation:true, noContractTermMutation:true, noAutoDeductions:true } } } });
      } else if (action === "REJECT") {
        if (!canDecideFinalAccount(actor,project) || !DECIDABLE.includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot reject final account");
        updated = await tx.finalAccount.update({ where:w, data:{ status:"REJECTED", rejectedAt:new Date(), decidedAt:new Date(), decidedById: actor.id, clientDecisionReason: requireReason(input.reason, "rejection reason"), version:{ increment:1 } } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: input.reason, version:updated.version, snapshot: cur.submittedSnapshot } });
      } else if (action === "WITHDRAW") {
        if (!(actor.role==="ADMIN" || (canPrepareFinalAccount(actor,project) && cur.createdById===actor.id)) || !EDITABLE.concat(DECIDABLE).includes(cur.status)) throw new ApiError(403,"FORBIDDEN","cannot withdraw final account");
        updated = await tx.finalAccount.update({ where:w, data:{ status:"WITHDRAWN", withdrawnAt:new Date(), version:{ increment:1 } } });
        await tx.finalAccountHistory.create({ data:{ finalAccountId:id, projectId: row.projectId, actorId: actor.id, action, fromStatus:cur.status, toStatus:updated.status, reason: clean(input.reason), version:updated.version } });
      } else throw new ApiError(400,"VALIDATION_ERROR","unsupported action");
      return tx.finalAccount.findUnique({ where:{ id }, include });
    }).then(async (res:any)=>{ try { await projectNotificationService.notifyFinalAccount(res, action, actor.id); } catch {} return res; });
  },
};
