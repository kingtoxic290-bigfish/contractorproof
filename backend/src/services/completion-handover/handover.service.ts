import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canCreateCompletion, canDecideCompletion, clean, required, verifyProjectEvidence } from "./access";
import { projectNotificationService } from "../project-notification.service";

const CATS = ["AS_BUILT_DRAWINGS","O_AND_M_MANUALS","WARRANTIES_CERTIFICATES","EQUIPMENT_ASSET_SCHEDULE","KEYS_ACCESS_DEVICES","TRAINING_DEMONSTRATION","OUTSTANDING_WORK","OTHER"];
const STATUSES = ["REQUIRED","SUBMITTED","ACCEPTED","REJECTED","NOT_APPLICABLE"];
const include = { EvidenceLinks:true, History:{ orderBy:{ createdAt:"asc" } }, ResponsibleUser:{ select:{id:true,fullName:true} } } as any;
async function load(id:string){ const row = await (prisma as any).handoverItem.findUnique({where:{id},include}); if(!row) throw new ApiError(404,"NOT_FOUND","handover item not found"); return row; }

export const handoverService = {
  async list(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).handoverItem.findMany({ where:{ projectId }, include, orderBy:[{category:"asc"},{createdAt:"asc"}] }); },
  async get(actor:PublicUser, id:string){ const row=await load(id); await assertProjectRead(actor,row.projectId); return row; },
  async create(actor:PublicUser, projectId:string, input:any){
    const project=await assertProjectRead(actor,projectId); if(!canCreateCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const category = CATS.includes(input.category)?input.category:"OTHER";
    const title = required(input.title,"title");
    for (const e of input.evidenceLinks||[]) if (e?.evidenceId) await verifyProjectEvidence(projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const row = await tx.handoverItem.create({ data:{ projectId, category, title, description: clean(input.description), status:"REQUIRED", required: input.required !== false, responsibleUserId: clean(input.responsibleUserId), responsibleLabel: clean(input.responsibleLabel), dueDate: input.dueDate?new Date(input.dueDate):null, completionApplicationId: clean(input.completionApplicationId), visibility: ["INTERNAL","SHARED_WITH_CLIENT"].includes(input.visibility)?input.visibility:"INTERNAL", metadata: input.metadata??null, createdById: actor.id } });
      for (const e of input.evidenceLinks||[]) if (e?.evidenceId || e?.fileName) await tx.handoverItemEvidence.create({ data:{ itemId: row.id, evidenceId: e.evidenceId?String(e.evidenceId):null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      await tx.handoverItemHistory.create({ data:{ itemId: row.id, projectId, actorId: actor.id, action:"CREATED", toStatus:"REQUIRED", details:{ category, title } } });
      return tx.handoverItem.findUnique({ where:{id:row.id}, include });
    });
  },
  async update(actor:PublicUser, id:string, input:any){
    const row=await load(id); const project=await assertProjectRead(actor,row.projectId); if(!canCreateCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId) await verifyProjectEvidence(row.projectId, String(e.evidenceId));
    return prisma.$transaction(async (tx:any)=>{
      const data:any={};
      if (input.category && CATS.includes(input.category)) data.category=input.category;
      for (const k of ["title","description","responsibleLabel","completionApplicationId"]) if (input[k]!==undefined) data[k]=clean(input[k]);
      if (input.responsibleUserId!==undefined) data.responsibleUserId=clean(input.responsibleUserId);
      if (input.required!==undefined) data.required=!!input.required;
      if (input.dueDate!==undefined) data.dueDate=input.dueDate?new Date(input.dueDate):null;
      if (input.visibility && ["INTERNAL","SHARED_WITH_CLIENT"].includes(input.visibility)) data.visibility=input.visibility;
      const status = input.status && STATUSES.includes(input.status) ? input.status : null;
      if (status && status!==row.status) {
        if (["ACCEPTED","REJECTED"].includes(status) && !canDecideCompletion(actor,project)) throw new ApiError(403,"FORBIDDEN","client/admin decision required");
        data.status=status;
        if (status==="SUBMITTED") { data.submittedAt=new Date(); data.submittedById=actor.id; }
        if (status==="ACCEPTED") { data.acceptedAt=new Date(); data.acceptedById=actor.id; data.decisionReason=clean(input.reason); }
        if (status==="REJECTED") { data.rejectedAt=new Date(); data.rejectedById=actor.id; data.decisionReason=required(input.reason,"reason"); }
      }
      const updated = await tx.handoverItem.update({ where:{id}, data });
      if (input.evidenceLinks) for (const e of input.evidenceLinks) if (e?.evidenceId || e?.fileName) await tx.handoverItemEvidence.create({ data:{ itemId:id, evidenceId:e.evidenceId?String(e.evidenceId):null, fileName:clean(e.fileName), caption:clean(e.caption), createdById: actor.id } });
      await tx.handoverItemHistory.create({ data:{ itemId:id, projectId: row.projectId, actorId: actor.id, action: status?"STATUS_CHANGED":"UPDATED", fromStatus: row.status, toStatus: updated.status, reason: clean(input.reason), details:{ title: updated.title } } });
      return tx.handoverItem.findUnique({ where:{id}, include });
    }).then(async (res:any)=>{ try { await projectNotificationService.notifyHandoverItem(res, input.status?"STATUS_CHANGED":"UPDATED", actor.id); } catch {} return res; });
  },
};
