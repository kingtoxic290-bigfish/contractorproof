import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertProjectRead, canAmendLiability, canManagePostHandover, clean, reqReason, required } from "./access";

const STATUSES = ["REQUIRES_CONFIRMATION","NOT_STARTED","ACTIVE","EXPIRED","SUSPENDED","COMPLETED"];
const EVENTS = ["PRACTICAL_COMPLETION_ACCEPTANCE","FINAL_COMPLETION_ACCEPTANCE","CONTRACTUAL_DATE","OTHER_AUTHORIZED"];
const include = { Amendments: { orderBy: { authorizedAt: "asc" } } } as any;
async function load(id:string){ const row=await (prisma as any).defectsLiabilityPeriod.findUnique({where:{id},include}); if(!row) throw new ApiError(404,"NOT_FOUND","defects liability period not found"); return row; }

function validateDates(input:any, status?:string){
  const start = input.startDate ? new Date(input.startDate) : null;
  const end = input.endDate ? new Date(input.endDate) : null;
  if (start && isNaN(start.getTime())) throw new ApiError(400,"VALIDATION_ERROR","startDate is invalid");
  if (end && isNaN(end.getTime())) throw new ApiError(400,"VALIDATION_ERROR","endDate is invalid");
  if (start && end && end < start) throw new ApiError(400,"VALIDATION_ERROR","endDate must be on or after startDate");
  // No universal DLP duration assumed; no inference from programme completion. Missing dates => requires confirmation.
  const needsConfirm = !start || !end;
  const resolvedStatus = status && STATUSES.includes(status) ? status : (needsConfirm ? "REQUIRES_CONFIRMATION" : "NOT_STARTED");
  return { start, end, needsConfirm, resolvedStatus };
}

export const liabilityPeriodService = {
  async list(actor:PublicUser, projectId:string){ await assertProjectRead(actor,projectId); return (prisma as any).defectsLiabilityPeriod.findMany({ where:{ projectId }, include, orderBy:[{updatedAt:"desc"}] }); },
  async get(actor:PublicUser, id:string){ const row=await load(id); await assertProjectRead(actor,row.projectId); return row; },
  async create(actor:PublicUser, projectId:string, input:any){
    const project = await assertProjectRead(actor, projectId);
    if (!(canManagePostHandover(actor,project) || canAmendLiability(actor,project))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const sourceEvent = EVENTS.includes(input.sourceEvent) ? input.sourceEvent : "PRACTICAL_COMPLETION_ACCEPTANCE";
    const { start, end, needsConfirm, resolvedStatus } = validateDates(input, input.status);
    if (input.completionApplicationId) {
      const app = await (prisma as any).completionApplication.findUnique({ where:{ id:String(input.completionApplicationId) }, select:{ projectId:true } });
      if (!app || app.projectId !== projectId) throw new ApiError(400,"INVALID_LINK","completion application must belong to the same project");
    }
    return prisma.$transaction(async (tx:any)=>{
      const row = await tx.defectsLiabilityPeriod.create({ data:{
        projectId, title: clean(input.title) || "Defects Liability Period", status: resolvedStatus, sourceEvent,
        startDate: start, endDate: end, durationDays: Number.isInteger(Number(input.durationDays)) ? Number(input.durationDays) : null,
        contractualSourceRef: clean(input.contractualSourceRef), contractualDocumentName: clean(input.contractualDocumentName),
        completionApplicationId: clean(input.completionApplicationId), responsibleContractorId: project?.Contractor?.id || clean(input.responsibleContractorId), clientUserId: project?.clientId || clean(input.clientUserId),
        requiresConfirmation: needsConfirm, confirmationNote: needsConfirm ? (clean(input.confirmationNote) || "Contractual DLP dates require confirmation; no duration/dates inferred.") : clean(input.confirmationNote),
        timezone: clean(input.timezone), metadata: input.metadata ?? null, createdById: actor.id,
      }});
      await tx.defectsLiabilityPeriodAmendment.create({ data:{ liabilityPeriodId: row.id, projectId, action:"CREATED", newStartDate:start, newEndDate:end, newStatus: row.status, reason: clean(input.reason), contractualBasis: clean(input.contractualSourceRef), authorizationRef: clean(input.authorizationRef), authorizedById: actor.id, details:{ requiresConfirmation: row.requiresConfirmation } } });
      return tx.defectsLiabilityPeriod.findUnique({ where:{ id: row.id }, include });
    });
  },
  async amend(actor:PublicUser, id:string, input:any){
    const row = await load(id); const project = await assertProjectRead(actor, row.projectId);
    if (!canAmendLiability(actor,project)) throw new ApiError(403,"FORBIDDEN","explicit authorized contractual decision required to amend liability dates/status");
    const { start, end, needsConfirm, resolvedStatus } = validateDates({ startDate: input.startDate ?? row.startDate, endDate: input.endDate ?? row.endDate }, input.status ?? row.status);
    const action = String(input.action||"AMENDED").toUpperCase();
    return prisma.$transaction(async (tx:any)=>{
      const cur = await tx.defectsLiabilityPeriod.findUnique({ where:{ id } });
      const updated = await tx.defectsLiabilityPeriod.update({ where:{ id }, data:{
        status: resolvedStatus, startDate: start, endDate: end,
        durationDays: input.durationDays !== undefined ? (Number.isInteger(Number(input.durationDays))?Number(input.durationDays):null) : cur.durationDays,
        contractualSourceRef: input.contractualSourceRef !== undefined ? clean(input.contractualSourceRef) : cur.contractualSourceRef,
        contractualDocumentName: input.contractualDocumentName !== undefined ? clean(input.contractualDocumentName) : cur.contractualDocumentName,
        requiresConfirmation: needsConfirm, confirmationNote: needsConfirm ? (clean(input.confirmationNote) || cur.confirmationNote || "Contractual DLP dates require confirmation; no duration/dates inferred.") : clean(input.confirmationNote),
        decidedById: actor.id, metadata: input.metadata ?? cur.metadata,
      }});
      await tx.defectsLiabilityPeriodAmendment.create({ data:{ liabilityPeriodId:id, projectId: row.projectId, action: ["CONFIRMED","AMENDED","SUSPENDED","RESUMED","COMPLETED"].includes(action)?action:"AMENDED", previousStartDate: cur.startDate, previousEndDate: cur.endDate, newStartDate:start, newEndDate:end, previousStatus: cur.status, newStatus: updated.status, reason: reqReason(input.reason,"reason"), contractualBasis: clean(input.contractualBasis || input.contractualSourceRef), authorizationRef: clean(input.authorizationRef), authorizedById: actor.id, details: input.details ?? null } });
      return tx.defectsLiabilityPeriod.findUnique({ where:{ id }, include });
    });
  },
  async effectiveStatus(row:any, now = new Date()){
    if (!row) return null;
    if (["SUSPENDED","COMPLETED","REQUIRES_CONFIRMATION"].includes(row.status)) return row.status;
    if (row.startDate && row.endDate) {
      const s = new Date(row.startDate), e = new Date(row.endDate);
      if (now < s) return "NOT_STARTED";
      if (now > e) return "EXPIRED";
      return "ACTIVE";
    }
    return row.status;
  },
};
