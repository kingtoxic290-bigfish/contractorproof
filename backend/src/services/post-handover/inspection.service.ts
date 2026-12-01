import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canManagePostHandover, canDecidePostHandover, clean, required, verifyProjectEvidence } from "./access";

const STATUSES = ["SCHEDULED","COMPLETED","VERIFIED","CANCELLED"];
const include = { EvidenceLinks:true } as any;

export const postHandoverInspectionService = {
  async list(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).postHandoverInspection.findMany({ where:{ projectId }, include, orderBy:[{requiredDate:"asc"},{createdAt:"desc"}] }); },
  async create(actor:PublicUser, projectId:string, input:any){
    const project = await assertProjectRead(actor,projectId); if(!canManagePostHandover(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const row = await tx.postHandoverInspection.create({ data:{ projectId, title: required(input.title,"title"), description: clean(input.description), contractualBasis: clean(input.contractualBasis), isContractualObligation: !!input.isContractualObligation && !!clean(input.contractualBasis), requiredDate: input.requiredDate?new Date(input.requiredDate):null, intervalDays: Number.isInteger(Number(input.intervalDays))?Number(input.intervalDays):null, responsibleParty: clean(input.responsibleParty), responsibleUserId: clean(input.responsibleUserId), status: "SCHEDULED", metadata: input.metadata??null, createdById: actor.id } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.postHandoverInspectionEvidence.create({ data:{ inspectionId: row.id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      return tx.postHandoverInspection.findUnique({ where:{id:row.id}, include });
    });
  },
  async update(actor:PublicUser, id:string, input:any){
    const row = await (prisma as any).postHandoverInspection.findUnique({ where:{id}, include }); if(!row) throw new ApiError(404,"NOT_FOUND","inspection not found");
    const project = await assertProjectRead(actor,row.projectId); if(!canManagePostHandover(actor,project) && !canDecidePostHandover(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const data:any={};
    for (const k of ["title","description","contractualBasis","responsibleParty","responsibleUserId","findings","verificationNotes","resultingDefectId","resultingWarrantyClaimId"]) if (input[k]!==undefined) data[k]=clean(input[k]);
    if (input.isContractualObligation!==undefined) data.isContractualObligation = !!input.isContractualObligation && !!(input.contractualBasis ?? row.contractualBasis);
    if (input.requiredDate!==undefined) data.requiredDate=input.requiredDate?new Date(input.requiredDate):null;
    if (input.status && STATUSES.includes(input.status)) {
      if (input.status==="VERIFIED" && !canDecidePostHandover(actor,project)) throw new ApiError(403,"FORBIDDEN","client/admin verification required");
      data.status=input.status;
      if (input.status==="COMPLETED") data.completedAt=new Date();
      if (input.status==="VERIFIED") { data.verifiedAt=new Date(); data.verifiedById=actor.id; }
    }
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const updated = await tx.postHandoverInspection.update({ where:{id}, data });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.postHandoverInspectionEvidence.create({ data:{ inspectionId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      return tx.postHandoverInspection.findUnique({ where:{id:updated.id}, include });
    });
  },
};
