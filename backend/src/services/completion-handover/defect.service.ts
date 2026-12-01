import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canCreateCompletion, canDecideCompletion, clean, required, requireReason, verifyProjectEvidence } from "./access";
import { projectNotificationService } from "../project-notification.service";

const STATUSES = ["OPEN","ACKNOWLEDGED","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","VERIFIED_CLOSED","REOPENED","DISPUTED","REJECTED"];
const SEVS = ["LOW","MEDIUM","HIGH","CRITICAL"];
const include = { EvidenceLinks:true, History:{ orderBy:{ createdAt:"asc" } }, ResponsibleUser:{ select:{id:true,fullName:true} }, ReportedBy:{ select:{id:true,fullName:true} }, LinkedSiteIssue:{ select:{id:true,title:true,status:true,visibility:true} }, LiabilityPeriod:{ select:{id:true,status:true,startDate:true,endDate:true,requiresConfirmation:true} }, HandoverItem:{ select:{id:true,title:true,category:true} }, WarrantyItem:{ select:{id:true,assetOrItem:true,warrantyProvider:true,status:true,expiryDate:true} } } as any;
async function nextRef(tx:any, projectId:string){ const n=await tx.projectDefect.count({where:{projectId}}); return `DEF-${String(n+1).padStart(4,"0")}`; }
async function load(id:string){ const row=await (prisma as any).projectDefect.findUnique({where:{id},include}); if(!row) throw new ApiError(404,"NOT_FOUND","defect not found"); return row; }

export const defectService = {
  async list(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).projectDefect.findMany({ where:{ projectId }, include, orderBy:[{updatedAt:"desc"}] }); },
  async get(actor:PublicUser, id:string){ const row=await load(id); await assertProjectRead(actor,row.projectId); return row; },
  async create(actor:PublicUser, projectId:string, input:any){
    const project=await assertProjectRead(actor,projectId); if(!canCreateCompletion(actor,project) && actor.role!=="CLIENT") throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const description = required(input.description,"description");
    if (input.linkedSiteIssueId) {
      const issue = await (prisma as any).siteIssue.findUnique({ where:{ id:String(input.linkedSiteIssueId) }, select:{ id:true, projectId:true } });
      if (!issue || issue.projectId !== projectId) throw new ApiError(400,"INVALID_LINK","linked site issue must belong to the same project");
      const dup = await (prisma as any).projectDefect.findFirst({ where:{ projectId, linkedSiteIssueId: issue.id } });
      if (dup) throw new ApiError(409,"DUPLICATE_DEFECT","a formal defect already exists for this site issue; avoid duplicate records");
    }
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    for (const [field,model,label] of [["liabilityPeriodId","defectsLiabilityPeriod","liability period"],["handoverItemId","handoverItem","handover item"],["warrantyItemId","warrantyItem","warranty item"]] as any[]) {
      if (input[field]) { const x = await (prisma as any)[model].findUnique({ where:{ id:String(input[field]) }, select:{ projectId:true } }); if (!x || x.projectId !== projectId) throw new ApiError(400,"INVALID_LINK",`${label} must belong to the same project`); }
    }
    return prisma.$transaction(async (tx:any)=>{
      const reference = clean(input.reference) || await nextRef(tx, projectId);
      const row = await tx.projectDefect.create({ data:{ projectId, reference, description, location: clean(input.location), category: clean(input.category), severity: SEVS.includes(input.severity)?input.severity:"MEDIUM", status:"OPEN", responsibleUserId: clean(input.responsibleUserId), responsibleLabel: clean(input.responsibleLabel), reportedAt: input.reportedAt?new Date(input.reportedAt):new Date(), agreedRectificationDate: input.agreedRectificationDate?new Date(input.agreedRectificationDate):null, reportedById: actor.id, completionApplicationId: clean(input.completionApplicationId), linkedSiteIssueId: clean(input.linkedSiteIssueId), visibility: ["INTERNAL","SHARED_WITH_CLIENT"].includes(input.visibility)?input.visibility:"INTERNAL", metadata: input.metadata??null,
        liabilityPeriodId: clean(input.liabilityPeriodId), handoverItemId: clean(input.handoverItemId), warrantyItemId: clean(input.warrantyItemId),
        claimType: ["CONTRACTOR_LIABILITY_CLAIM","MANUFACTURER_SUPPLIER_WARRANTY","ROUTINE_MAINTENANCE","OUTSIDE_CONTRACTUAL_LIABILITY","UNDETERMINED"].includes(input.claimType)?input.claimType:"CONTRACTOR_LIABILITY_CLAIM",
        liabilityDecision: ["PENDING_DECISION","CONTRACTOR_LIABLE","WARRANTY_PROVIDER_LIABLE","ROUTINE_MAINTENANCE","OUTSIDE_LIABILITY","DISPUTED"].includes(input.liabilityDecision)?input.liabilityDecision:"PENDING_DECISION",
        agreedResponseDate: input.agreedResponseDate?new Date(input.agreedResponseDate):null,
      } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.projectDefectEvidence.create({ data:{ defectId: row.id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), kind: clean(e.kind)||"REPORTED", createdById: actor.id } });
      await tx.projectDefectHistory.create({ data:{ defectId: row.id, projectId, actorId: actor.id, action:"REPORTED", toStatus:"OPEN", details:{ reference, linkedSiteIssueId: row.linkedSiteIssueId } } });
      return tx.projectDefect.findUnique({ where:{id:row.id}, include });
    }).then(async (res:any)=>{ try { await projectNotificationService.notifyDefect(res,"REPORTED",actor.id); } catch {} return res; });
  },
  async update(actor:PublicUser, id:string, input:any){
    const row=await load(id); const project=await assertProjectRead(actor,row.projectId);
    if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const cur = await tx.projectDefect.findUnique({ where:{id}, include }); if(!cur) throw new ApiError(404,"NOT_FOUND","not found");
      const data:any={};
      for (const k of ["description","location","category","responsibleLabel","rectificationNotes","completionApplicationId","inspectionFindings","proposedRemedy","liabilityDecisionReason","disputeReason","liabilityPeriodId","handoverItemId","warrantyItemId"]) if (input[k]!==undefined) data[k]=clean(input[k]);
      if (input.responsibleUserId!==undefined) data.responsibleUserId=clean(input.responsibleUserId);
      if (input.severity && SEVS.includes(input.severity)) data.severity=input.severity;
      if (input.agreedRectificationDate!==undefined) data.agreedRectificationDate=input.agreedRectificationDate?new Date(input.agreedRectificationDate):null;
      if (input.agreedResponseDate!==undefined) data.agreedResponseDate=input.agreedResponseDate?new Date(input.agreedResponseDate):null;
      if (input.claimType && ["CONTRACTOR_LIABILITY_CLAIM","MANUFACTURER_SUPPLIER_WARRANTY","ROUTINE_MAINTENANCE","OUTSIDE_CONTRACTUAL_LIABILITY","UNDETERMINED"].includes(input.claimType)) data.claimType=input.claimType;
      if (input.liabilityDecision && ["PENDING_DECISION","CONTRACTOR_LIABLE","WARRANTY_PROVIDER_LIABLE","ROUTINE_MAINTENANCE","OUTSIDE_LIABILITY","DISPUTED"].includes(input.liabilityDecision)) { data.liabilityDecision=input.liabilityDecision; data.liabilityDecisionReason=clean(input.liabilityDecisionReason ?? input.reason); data.liabilityDecidedAt=new Date(); data.liabilityDecidedById=actor.id; }
      if (input.visibility && ["INTERNAL","SHARED_WITH_CLIENT"].includes(input.visibility)) data.visibility=input.visibility;
      const status = input.status && STATUSES.includes(input.status) ? input.status : null;
      if (status && status!==cur.status) {
        // Append-only history; explicit decisions; defects never alter contract/payment/escrow/milestones.
        if (status==="ACKNOWLEDGED") {
          if (!(canCreateCompletion(actor,project) || actor.role==="ADMIN")) throw new ApiError(403,"FORBIDDEN","contractor/admin acknowledgment required");
          data.status="ACKNOWLEDGED"; data.acknowledgedAt=new Date(); data.acknowledgedById=actor.id;
        } else if (status==="INSPECTED") {
          if (!(canCreateCompletion(actor,project) || actor.role==="ADMIN")) throw new ApiError(403,"FORBIDDEN","insufficient permission");
          data.status="INSPECTED"; data.inspectedAt=new Date(); data.inspectionFindings=clean(input.inspectionFindings) ?? cur.inspectionFindings; data.proposedRemedy=clean(input.proposedRemedy) ?? cur.proposedRemedy;
        } else if (status==="UNDER_RECTIFICATION") {
          if (!(canCreateCompletion(actor,project) || actor.role==="ADMIN")) throw new ApiError(403,"FORBIDDEN","insufficient permission");
          data.status="UNDER_RECTIFICATION";
        } else if (status==="DISPUTED") {
          data.status="DISPUTED"; data.disputeReason=requireReason(input.reason,"dispute reason");
          if (data.liabilityDecision === undefined) data.liabilityDecision="DISPUTED";
        } else if (status==="RECTIFIED") {
          if (!(canCreateCompletion(actor,project) || actor.role==="CLIENT" || actor.role==="ADMIN")) throw new ApiError(403,"FORBIDDEN","insufficient permission");
          data.status="RECTIFIED"; data.rectifiedAt=new Date(); data.rectificationNotes=clean(input.rectificationNotes) ?? cur.rectificationNotes;
        } else if (status==="VERIFIED_CLOSED") {
          if (!canDecideCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","client/admin verification required");
          data.status="VERIFIED_CLOSED"; data.verifiedAt=new Date(); data.verifiedById=actor.id; data.closedAt=new Date(); data.rejectionReason=null; data.reopenReason=null;
        } else if (status==="REOPENED") {
          if (!canDecideCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","client/admin decision required");
          data.status="REOPENED"; data.reopenReason=requireReason(input.reason,"reopen reason"); data.closedAt=null;
        } else if (status==="REJECTED") {
          if (!canDecideCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","client/admin decision required");
          data.status="REJECTED"; data.rejectionReason=requireReason(input.reason,"rejection reason"); data.closedAt=new Date();
        } else if (status==="OPEN") {
          if (!(actor.role==="ADMIN" || canCreateCompletion(actor,project))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
          data.status="OPEN";
        }
      }
      const updated = await tx.projectDefect.update({ where:{id}, data });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.projectDefectEvidence.create({ data:{ defectId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName:clean(e.fileName), caption:clean(e.caption), kind: clean(e.kind)||(status==="RECTIFIED"?"RECTIFICATION":"OTHER"), createdById: actor.id } });
      await tx.projectDefectHistory.create({ data:{ defectId:id, projectId: row.projectId, actorId: actor.id, action: status?`STATUS_${status}`:"UPDATED", fromStatus: cur.status, toStatus: updated.status, reason: clean(input.reason), details:{ rectificationNotes: updated.rectificationNotes, inspectionFindings: updated.inspectionFindings, proposedRemedy: updated.proposedRemedy, claimType: updated.claimType, liabilityDecision: updated.liabilityDecision, liabilityDecisionReason: updated.liabilityDecisionReason } } });
      return tx.projectDefect.findUnique({ where:{id}, include });
    }).then(async (res:any)=>{ try { if (input.status && STATUSES.includes(input.status)) await projectNotificationService.notifyDefect(res, input.status, actor.id); } catch {} return res; });
  },
  async fromSiteIssue(actor:PublicUser, siteIssueId:string, input:any={}){
    const issue = await (prisma as any).siteIssue.findUnique({ where:{ id:String(siteIssueId) }, include:{ EvidenceLinks:true } });
    if (!issue) throw new ApiError(404,"NOT_FOUND","site issue not found");
    const existing = await (prisma as any).projectDefect.findFirst({ where:{ projectId: issue.projectId, linkedSiteIssueId: issue.id }, include });
    if (existing) return existing; // safe no-duplicate link
    return this.create(actor, issue.projectId, {
      description: input.description || `${issue.title}${issue.description?`: ${issue.description}`:""}`,
      location: clean(input.location), category: clean(input.category) || issue.category, severity: input.severity || (issue.priority==="CRITICAL"?"CRITICAL":issue.priority==="HIGH"?"HIGH":"MEDIUM"),
      responsibleUserId: input.responsibleUserId || issue.responsibleUserId, responsibleLabel: input.responsibleLabel,
      agreedRectificationDate: input.agreedRectificationDate || issue.targetResolutionDate, linkedSiteIssueId: issue.id,
      visibility: issue.visibility || "INTERNAL", completionApplicationId: input.completionApplicationId,
      evidenceLinks: (issue.EvidenceLinks||[]).filter((e:any)=>e.evidenceId).map((e:any)=>({ evidenceId:e.evidenceId, fileName:e.fileName, caption:e.caption, kind:"REPORTED" })),
      metadata: { convertedFromSiteIssue: issue.id, originalSiteIssueStatus: issue.status },
    });
  },
};
