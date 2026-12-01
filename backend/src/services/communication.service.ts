import crypto from "crypto";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import { assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";

type Status = "DRAFT"|"SUBMITTED"|"AWAITING_RESPONSE"|"RESPONDED"|"ACKNOWLEDGED"|"CLOSED"|"REOPENED";

async function getProject(projectId: string) {
  const p = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: true } as any });
  if (!p) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return p as any;
}
function isAssignedContractor(actor: PublicUser, project: any) {
  return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id;
}
function isClient(actor: PublicUser, project: any) {
  return actor.role === "CLIENT" && project?.clientId === actor.id;
}
function internal(actor: PublicUser, project: any) {
  return actor.role === "ADMIN" || isAssignedContractor(actor, project);
}
function canManageDraft(actor: PublicUser, project: any, row: any) {
  if (actor.role === "ADMIN") return true;
  return row.raisedById === actor.id && (isAssignedContractor(actor, project) || isClient(actor, project));
}
function canRespond(actor: PublicUser, project: any, row: any) {
  if (actor.role === "ADMIN") return true;
  if (row.visibility === "INTERNAL" && !internal(actor, project)) return false;
  // If addressed to a specific user, only that user (or admin/internal as allowed) may respond/ack.
  if (row.addressedToUserId) return row.addressedToUserId === actor.id;
  if (isAssignedContractor(actor, project)) return true;
  if (isClient(actor, project)) return true;
  return false;
}
function canAcknowledge(actor: PublicUser, project: any, row: any) {
  if (actor.role === "ADMIN") return true;
  if (row.visibility === "INTERNAL" && !internal(actor, project)) return false;
  if (row.addressedToUserId) return row.addressedToUserId === actor.id;
  // instruction acknowledgement defaults to addressed party; if absent, project client/contractor participant may acknowledge.
  if (isAssignedContractor(actor, project)) return true;
  if (isClient(actor, project)) return true;
  return false;
}
function clean(v:any){ return typeof v==="string"? v.trim() : v==null? null : String(v).trim(); }
function reqStr(v:any,f:string){ const s=clean(v); if(!s) throw new ApiError(400,"VALIDATION_ERROR",`${f} is required`); return s; }
async function verifyEvidence(projectId: string, links: any[] = []) {
  for (const l of links) {
    if (l.evidenceId) {
      const ev = await prisma.evidence.findUnique({ where: { id: String(l.evidenceId) }, include: { Milestone: true } as any });
      if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
    }
  }
}
async function nextRef(projectId: string, category: string) {
  const prefix = ({RFI:"RFI",CLARIFICATION:"CLR",INSTRUCTION:"INS",GENERAL:"COM",DECISION:"DEC"} as any)[category] || "COM";
  const n = await (prisma as any).projectCommunication.count({ where: { projectId } });
  return `${prefix}-${String(n + 1).padStart(4,"0")}`;
}
const includeAll = { messages: { orderBy: { createdAt: "asc" } }, history: { orderBy: { createdAt: "asc" } }, evidence: true, raisedBy: { select: { id:true, fullName:true, role:true } }, addressedToUser: { select: { id:true, fullName:true, role:true } } } as any;

export const communicationService = {
  async list(actor: PublicUser, projectId: string, q: any = {}) {
    await assertCanReadProject(actor, projectId);
    const project = await getProject(projectId);
    const where: any = { projectId };
    if (!internal(actor, project)) where.visibility = "SHARED";
    for (const k of ["status","category","priority"]) if (q[k]) where[k] = q[k];
    if (q.responsibleParty) where.responsibleParty = { contains: String(q.responsibleParty), mode:"insensitive" };
    if (q.overdue === "true") where.dueDate = { lt: new Date() , not: null as any };
    return (prisma as any).projectCommunication.findMany({ where, orderBy: [{ updatedAt:"desc" }], include: { raisedBy: { select:{id:true,fullName:true,role:true} }, addressedToUser: { select:{id:true,fullName:true,role:true} }, _count:{ select:{ messages: true, evidence: true } } } as any, take: Math.min(Number(q.limit)||100, 300) });
  },

  async get(actor: PublicUser, id: string) {
    const row = await (prisma as any).projectCommunication.findUnique({ where: { id }, include: includeAll });
    if (!row) throw new ApiError(404, "NOT_FOUND", "communication not found");
    await assertCanReadProject(actor, row.projectId);
    const project = await getProject(row.projectId);
    if (row.visibility === "INTERNAL" && !internal(actor, project)) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    return row;
  },

  async create(actor: PublicUser, projectId: string, input: any) {
    await assertCanReadProject(actor, projectId);
    const project = await getProject(projectId);
    if (!(actor.role === "ADMIN" || isAssignedContractor(actor, project) || isClient(actor, project))) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    const subject = reqStr(input.subject,"subject"); const description = reqStr(input.description,"description");
    const category = ["RFI","CLARIFICATION","INSTRUCTION","GENERAL","DECISION"].includes(input.category) ? input.category : "GENERAL";
    await verifyEvidence(projectId, input.evidenceLinks||[]);
    const reference = clean(input.reference) || await nextRef(projectId, category);
    return prisma.$transaction(async (tx:any) => {
      const row = await tx.projectCommunication.create({ data: {
        projectId, reference, subject, description, category,
        priority: ["LOW","MEDIUM","HIGH","CRITICAL"].includes(input.priority)?input.priority:"MEDIUM",
        status: "DRAFT", visibility: input.visibility === "INTERNAL" ? "INTERNAL" : "SHARED",
        raisedById: actor.id, addressedToUserId: clean(input.addressedToUserId), responsibleParty: clean(input.responsibleParty),
        dueDate: input.dueDate ? new Date(input.dueDate) : null,
        programmeId: clean(input.programmeId), stableActivityId: clean(input.stableActivityId),
        siteIssueId: clean(input.siteIssueId), siteDiaryId: clean(input.siteDiaryId),
        possibleVariation: !!input.possibleVariation, possibleDelay: !!input.possibleDelay,
        requiresAcknowledgement: category === "INSTRUCTION" ? true : !!input.requiresAcknowledgement,
        updatedAt: new Date(),
      }});
      await tx.projectCommunicationHistory.create({ data: { communicationId: row.id, projectId, actorId: actor.id, action: "CREATED", toStatus: "DRAFT", details: "Draft created" } });
      await tx.projectCommunicationMessage.create({ data: { communicationId: row.id, projectId, authorId: actor.id, messageType: "INITIAL", body: description, statusAfter: "DRAFT" } });
      for (const e of input.evidenceLinks||[]) if (e.evidenceId||e.fileName) await tx.projectCommunicationEvidence.create({ data: { communicationId: row.id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: clean(e.fileName), caption: clean(e.caption), createdById: actor.id } });
      return tx.projectCommunication.findUnique({ where:{id:row.id}, include: includeAll });
    });
  },

  async updateDraft(actor: PublicUser, id: string, input: any) {
    const row = await this.get(actor, id);
    const project = await getProject(row.projectId);
    if (!canManageDraft(actor, project, row) || row.status !== "DRAFT") throw new ApiError(403,"FORBIDDEN","only draft can be edited by its author/admin");
    const data:any = {};
    for (const k of ["subject","description","responsibleParty","programmeId","stableActivityId","siteIssueId","siteDiaryId"]) if (input[k]!==undefined) data[k]=clean(input[k]);
    if (input.addressedToUserId!==undefined) data.addressedToUserId = clean(input.addressedToUserId) || null;
    for (const k of ["category","priority","visibility"]) if (input[k]!==undefined) data[k]=input[k];
    if (input.dueDate!==undefined) data.dueDate = input.dueDate ? new Date(input.dueDate): null;
    for (const k of ["possibleVariation","possibleDelay","requiresAcknowledgement"]) if (input[k]!==undefined) data[k]=!!input[k];
    if (data.category === "INSTRUCTION") data.requiresAcknowledgement = true;
    await verifyEvidence(row.projectId, input.evidenceLinks||[]);
    return prisma.$transaction(async (tx:any)=>{
      const u = await tx.projectCommunication.update({ where:{id}, data });
      if ((input.evidenceLinks||[]).length) for (const e of input.evidenceLinks) if (e.evidenceId||e.fileName) await tx.projectCommunicationEvidence.create({ data:{ communicationId:id, evidenceId:e.evidenceId||null, projectDocumentId:e.projectDocumentId||null, fileName:clean(e.fileName), caption:clean(e.caption), createdById:actor.id } });
      await tx.projectCommunicationHistory.create({ data:{ communicationId:id, projectId:row.projectId, actorId:actor.id, action:"DRAFT_UPDATED", fromStatus:"DRAFT", toStatus:"DRAFT" } });
      return tx.projectCommunication.findUnique({ where:{id:u.id}, include: includeAll });
    });
  },

  async transition(actor: PublicUser, id: string, action: string, bodyOrReason: any = "") {
    const row = await this.get(actor, id);
    const project = await getProject(row.projectId);
    const bodyObj = (bodyOrReason && typeof bodyOrReason === "object") ? bodyOrReason : {};
    const reason = clean(bodyObj.reason) || (typeof bodyOrReason === "string" ? clean(arguments[3]) : null);
    const text = typeof bodyOrReason === "string" ? clean(bodyOrReason) : (clean(bodyObj.body) || clean(bodyObj.message) || "");
    const from = row.status as Status;
    let to: Status | null = null; let msgType = action;
    if (action === "SUBMIT") {
      if (!canManageDraft(actor, project, row) || from!=="DRAFT") throw new ApiError(403,"INVALID_TRANSITION","cannot submit");
      to = "AWAITING_RESPONSE";
    } else if (action === "RESPOND") {
      if (!canRespond(actor, project, row) || !["SUBMITTED","AWAITING_RESPONSE","REOPENED","RESPONDED"].includes(from)) throw new ApiError(403,"INVALID_TRANSITION","cannot respond");
      to = "RESPONDED";
    } else if (action === "ACKNOWLEDGE") {
      if (!canAcknowledge(actor, project, row) || !row.requiresAcknowledgement) throw new ApiError(403,"INVALID_TRANSITION","acknowledgement not applicable");
      if (!["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"].includes(from)) throw new ApiError(403,"INVALID_TRANSITION","cannot acknowledge");
      to = "ACKNOWLEDGED";
    } else if (action === "CLOSE") {
      if (!(actor.role==="ADMIN" || row.raisedById===actor.id || isAssignedContractor(actor,project) || isClient(actor,project))) throw new ApiError(403,"INVALID_TRANSITION","cannot close");
      if (["CLOSED"].includes(from)) throw new ApiError(409,"INVALID_TRANSITION","already closed");
      to = "CLOSED";
    } else if (action === "REOPEN") {
      if (!(actor.role==="ADMIN" || row.raisedById===actor.id || isAssignedContractor(actor,project) || isClient(actor,project))) throw new ApiError(403,"INVALID_TRANSITION","cannot reopen");
      if (from!=="CLOSED") throw new ApiError(409,"INVALID_TRANSITION","only closed records can be reopened");
      const rr = reason || clean(bodyObj.reason); if (!rr) throw new ApiError(400,"VALIDATION_ERROR","reopen reason required");
      to = "REOPENED";
    } else throw new ApiError(400,"INVALID_ACTION","unsupported action");
    await verifyEvidence(row.projectId, bodyObj.evidenceLinks||[]);
    return prisma.$transaction(async (tx:any)=>{
      const u = await tx.projectCommunication.update({ where:{id}, data:{ status: to!, closedAt: to==="CLOSED" ? new Date() : (to==="REOPENED"? null : row.closedAt) } });
      await tx.projectCommunicationHistory.create({ data:{ communicationId:id, projectId:row.projectId, actorId:actor.id, action, fromStatus:from, toStatus:to, reason: to==="REOPENED"? (reason||clean(bodyObj.reason)) : clean(bodyObj.reason), details: text||null } });
      if (text || ["RESPOND","ACKNOWLEDGE","SUBMIT","REOPEN"].includes(action)) {
        const msg = await tx.projectCommunicationMessage.create({ data:{ communicationId:id, projectId:row.projectId, authorId:actor.id, messageType:msgType, body: text || `[${action}]`, statusAfter: to } });
        for (const e of bodyObj.evidenceLinks||[]) if (e.evidenceId||e.fileName) await tx.projectCommunicationEvidence.create({ data:{ communicationId:id, messageId: msg.id, evidenceId:e.evidenceId||null, projectDocumentId:e.projectDocumentId||null, fileName:clean(e.fileName), caption:clean(e.caption), createdById:actor.id } });
      }
      return tx.projectCommunication.findUnique({ where:{id:u.id}, include: includeAll });
    }).then(async (out:any)=>{
      try {
        const { projectNotificationService } = await import("./project-notification.service");
        const ev = action === "SUBMIT" ? (out?.requiresAcknowledgement && out?.category === "INSTRUCTION" ? "ACK_REQUIRED" : "ADDRESS")
          : action === "RESPOND" ? "RESPONSE"
          : action === "ACKNOWLEDGE" ? "ACKNOWLEDGED"
          : action === "REOPEN" ? "REOPENED"
          : "CLOSED";
        await projectNotificationService.notifyCommunicationEvent(out, ev, actor.id);
      } catch (e) { console.error("communication notification failed", e); }
      return out;
    });
  },

  async addEvidence(actor: PublicUser, id: string, links:any[]=[]) {
    const row = await this.get(actor,id); const project = await getProject(row.projectId);
    if (!canRespond(actor,project,row) && !(actor.role==="ADMIN")) throw new ApiError(403,"FORBIDDEN","insufficient permission");
    await verifyEvidence(row.projectId, links);
    for (const e of links) if (e.evidenceId||e.fileName) await (prisma as any).projectCommunicationEvidence.create({ data:{ communicationId:id, evidenceId:e.evidenceId||null, projectDocumentId:e.projectDocumentId||null, fileName:clean(e.fileName), caption:clean(e.caption), createdById:actor.id } });
    await (prisma as any).projectCommunicationHistory.create({ data:{ communicationId:id, projectId:row.projectId, actorId:actor.id, action:"EVIDENCE_ATTACHED", details:`${links.length} evidence item(s)` } });
    return this.get(actor,id);
  },
};
