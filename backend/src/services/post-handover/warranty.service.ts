import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canDecidePostHandover, canManagePostHandover, clean, reqReason, required, verifyProjectEvidence, assertLinkedHandoverItem } from "./access";

const ITEM_STATUSES = ["ACTIVE","EXPIRING","EXPIRED","CLAIMED","RESOLVED"];
const CLAIM_STATUSES = ["SUBMITTED","ACKNOWLEDGED","IN_PROGRESS","RESOLVED","REJECTED","CLOSED"];
const itemInclude = { EvidenceLinks:true, Claims:{ orderBy:{ createdAt:"desc" }, take: 20 }, HandoverItem:{ select:{ id:true,title:true,category:true,status:true } } } as any;
const claimInclude = { EvidenceLinks:true, History:{ orderBy:{ createdAt:"asc" } }, WarrantyItem:{ select:{ id:true,assetOrItem:true,supplier:true,warrantyProvider:true,expiryDate:true } } } as any;
async function nextClaimRef(tx:any, projectId:string){ const n=await tx.warrantyClaim.count({where:{projectId}}); return `WCL-${String(n+1).padStart(4,"0")}`; }

export const warrantyService = {
  async listItems(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).warrantyItem.findMany({ where:{ projectId }, include: itemInclude, orderBy:[{expiryDate:"asc"},{updatedAt:"desc"}] }); },
  async getItem(actor:PublicUser, id:string){ const row=await (prisma as any).warrantyItem.findUnique({where:{id},include:itemInclude}); if(!row) throw new ApiError(404,"NOT_FOUND","warranty item not found"); await assertProjectRead(actor,row.projectId); return row; },
  async createItem(actor:PublicUser, projectId:string, input:any){
    const project=await assertProjectRead(actor,projectId); if(!canManagePostHandover(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    await assertLinkedHandoverItem(projectId, input.linkedHandoverItemId);
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const row = await tx.warrantyItem.create({ data:{ projectId, assetOrItem: required(input.assetOrItem,"assetOrItem"), description: clean(input.description), manufacturer: clean(input.manufacturer), supplier: clean(input.supplier), warrantyProvider: clean(input.warrantyProvider), warrantyType: clean(input.warrantyType), coverageDescription: clean(input.coverageDescription), startDate: input.startDate?new Date(input.startDate):null, expiryDate: input.expiryDate?new Date(input.expiryDate):null, certificateReference: clean(input.certificateReference), conditions: clean(input.conditions), exclusions: clean(input.exclusions), maintenanceRequirements: clean(input.maintenanceRequirements), claimContact: clean(input.claimContact), claimReference: clean(input.claimReference), linkedHandoverItemId: clean(input.linkedHandoverItemId), linkedProcurementRef: clean(input.linkedProcurementRef), status: ITEM_STATUSES.includes(input.status)?input.status:"ACTIVE", metadata: input.metadata??null, createdById: actor.id } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.warrantyItemEvidence.create({ data:{ warrantyItemId: row.id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      return tx.warrantyItem.findUnique({ where:{id:row.id}, include:itemInclude });
    });
  },
  async updateItem(actor:PublicUser, id:string, input:any){
    const row=await this.getItem(actor,id); const project=await assertProjectRead(actor,row.projectId); if(!canManagePostHandover(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    if (input.linkedHandoverItemId !== undefined) await assertLinkedHandoverItem(row.projectId, input.linkedHandoverItemId);
    if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const data:any={};
      for (const k of ["assetOrItem","description","manufacturer","supplier","warrantyProvider","warrantyType","coverageDescription","certificateReference","conditions","exclusions","maintenanceRequirements","claimContact","claimReference","linkedHandoverItemId","linkedProcurementRef"]) if (input[k]!==undefined) data[k]=clean(input[k]);
      if (input.startDate!==undefined) data.startDate=input.startDate?new Date(input.startDate):null;
      if (input.expiryDate!==undefined) data.expiryDate=input.expiryDate?new Date(input.expiryDate):null;
      if (input.status && ITEM_STATUSES.includes(input.status)) data.status=input.status;
      if (input.metadata!==undefined) data.metadata=input.metadata;
      const updated = await tx.warrantyItem.update({ where:{id}, data });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.warrantyItemEvidence.create({ data:{ warrantyItemId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      return tx.warrantyItem.findUnique({ where:{id:updated.id}, include:itemInclude });
    });
  },
  async createClaim(actor:PublicUser, warrantyItemId:string, input:any){
    const item=await this.getItem(actor,warrantyItemId); const project=await assertProjectRead(actor,item.projectId);
    if (!(actor.role==="CLIENT" || canManagePostHandover(actor,project))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    if (input.defectId) {
      const d = await (prisma as any).projectDefect.findUnique({ where:{ id:String(input.defectId) }, select:{ projectId:true } });
      if (!d || d.projectId !== item.projectId) throw new ApiError(400,"INVALID_LINK","defect must belong to the same project");
    }
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(item.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const reference = clean(input.reference) || await nextClaimRef(tx, item.projectId);
      const row = await tx.warrantyClaim.create({ data:{ warrantyItemId, projectId: item.projectId, defectId: clean(input.defectId), reference, status:"SUBMITTED", description: required(input.description,"description"), providerReference: clean(input.providerReference), createdById: actor.id, metadata: input.metadata??null } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.warrantyClaimEvidence.create({ data:{ warrantyClaimId: row.id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.warrantyClaimHistory.create({ data:{ warrantyClaimId: row.id, projectId: item.projectId, actorId: actor.id, action:"SUBMITTED", toStatus:"SUBMITTED", details:{ reference, warrantyItemId } } });
      if (item.status !== "CLAIMED" && item.status !== "RESOLVED") await tx.warrantyItem.update({ where:{ id:warrantyItemId }, data:{ status:"CLAIMED" } }).catch(()=>null);
      return tx.warrantyClaim.findUnique({ where:{id:row.id}, include: claimInclude });
    });
  },
  async updateClaim(actor:PublicUser, id:string, input:any){
    const row = await (prisma as any).warrantyClaim.findUnique({ where:{id}, include: claimInclude });
    if (!row) throw new ApiError(404,"NOT_FOUND","warranty claim not found");
    const project = await assertProjectRead(actor,row.projectId);
    if (!(canManagePostHandover(actor,project) || canDecidePostHandover(actor,project) || actor.id===row.createdById)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const status = input.status && CLAIM_STATUSES.includes(input.status) ? input.status : null;
    return prisma.$transaction(async (tx:any)=>{
      const data:any={};
      if (input.responseNotes !== undefined) data.responseNotes = clean(input.responseNotes);
      if (input.outcome !== undefined) data.outcome = clean(input.outcome);
      if (input.providerReference !== undefined) data.providerReference = clean(input.providerReference);
      if (status && status!==row.status) {
        if (["RESOLVED","REJECTED","CLOSED"].includes(status) && !(canManagePostHandover(actor,project) || canDecidePostHandover(actor,project))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
        data.status=status; data.decidedById = actor.id;
        if (status==="ACKNOWLEDGED") data.respondedAt=new Date();
        if (["RESOLVED","REJECTED","CLOSED"].includes(status)) data.resolvedAt=new Date();
      }
      const updated = await tx.warrantyClaim.update({ where:{id}, data });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.warrantyClaimEvidence.create({ data:{ warrantyClaimId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.warrantyClaimHistory.create({ data:{ warrantyClaimId:id, projectId: row.projectId, actorId: actor.id, action: status?`STATUS_${status}`:"UPDATED", fromStatus: row.status, toStatus: updated.status, reason: clean(input.reason), details:{ outcome: updated.outcome, providerReference: updated.providerReference } } });
      return tx.warrantyClaim.findUnique({ where:{id}, include: claimInclude });
    });
  },
};
