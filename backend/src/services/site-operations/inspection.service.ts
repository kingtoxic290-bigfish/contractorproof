import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject, assertCanWriteSiteOperations, cleanStr, getProjectOr404, isAssignedContractor, requireDate, requireStr } from "./site-access";
import { asVisibility } from "./site-visibility";

export const siteInspectionService = {
  async create(actor: PublicUser, projectId: string, input: any) {
    await assertCanWriteSiteOperations(actor, projectId);
    return prisma.$transaction(async (tx) => {
      const row = await (tx as any).siteInspection.create({ data: {
        projectId, programmeId: cleanStr(input.programmeId), stableActivityId: cleanStr(input.stableActivityId),
        inspectionDate: requireDate(input.inspectionDate, "inspectionDate"), inspectionType: requireStr(input.inspectionType, "inspectionType"),
        location: cleanStr(input.location), checklist: cleanStr(input.checklist), observations: cleanStr(input.observations),
        outcome: ["PASS","FAIL","CONDITIONAL","PENDING"].includes(input.outcome) ? input.outcome : "PENDING",
        visibility: asVisibility(input.visibility,"INTERNAL"), createdById: actor.id,
      }});
      for (const a of input.correctiveActions || []) {
        if (!cleanStr(a.description)) continue;
        await (tx as any).siteCorrectiveAction.create({ data: { inspectionId: row.id, projectId, description: requireStr(a.description,'description'), responsibleUserId: cleanStr(a.responsibleUserId), responsibleWorkerId: cleanStr(a.responsibleWorkerId), targetDate: a.targetDate?new Date(a.targetDate):null, status: ["OPEN","IN_PROGRESS","RESOLVED","VERIFIED","CLOSED"].includes(a.status)?a.status:"OPEN", resolutionNotes: cleanStr(a.resolutionNotes), createdById: actor.id } });
      }
      for (const e of input.evidenceLinks || []) {
        if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
        await (tx as any).siteInspectionEvidence.create({ data: { inspectionId: row.id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
      }
      return (tx as any).siteInspection.findUnique({ where: { id: row.id }, include: { CorrectiveActions: true, EvidenceLinks: true, CreatedBy: { select: { id: true, fullName: true } } } });
    }).then(async (out:any)=>{ try { if (out && (out.outcome==='FAIL'||out.outcome==='CONDITIONAL'||out.outcome==='PENDING'||(out.CorrectiveActions||[]).length)) { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifyInspection(out,'ACTION_REQUIRED',actor.id); } } catch(e){ console.error('inspection create notification failed',e);} return out; });
  },
  async list(actor: PublicUser, projectId: string, q: any = {}) {
    const project = await assertCanReadSiteProject(actor, projectId);
    const internal = actor.role === "ADMIN" || isAssignedContractor(actor, project);
    const where: any = { projectId };
    if (!internal) where.visibility = "SHARED_WITH_CLIENT";
    if (q.outcome) where.outcome = q.outcome;
    return (prisma as any).siteInspection.findMany({ where, orderBy: [{ inspectionDate: "desc" }, { createdAt: "desc" }], include: { CorrectiveActions: true, EvidenceLinks: true }, take: Math.min(Number(q.limit)||50, 200) });
  },
  async get(actor: PublicUser, id: string) {
    const row = await (prisma as any).siteInspection.findUnique({ where: { id }, include: { CorrectiveActions: true, EvidenceLinks: true } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "inspection not found");
    const project = await assertCanReadSiteProject(actor, row.projectId);
    if (!(actor.role === "ADMIN" || isAssignedContractor(actor, project)) && row.visibility !== "SHARED_WITH_CLIENT") throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    return row;
  },
  async update(actor: PublicUser, id: string, input: any) {
    const row = await (prisma as any).siteInspection.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "inspection not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    const data: any = {};
    if (input.inspectionDate) data.inspectionDate = requireDate(input.inspectionDate, "inspectionDate");
    for (const k of ["inspectionType","location","checklist","observations"]) if (input[k] !== undefined) data[k] = cleanStr(input[k]);
    if (input.outcome && ["PENDING","PASS","FAIL","CONDITIONAL"].includes(input.outcome)) data.outcome = input.outcome;
    if (input.visibility) data.visibility = asVisibility(input.visibility);
    return (prisma as any).siteInspection.update({ where: { id }, data, include: { CorrectiveActions: true, EvidenceLinks: true } });
  },
  async addCorrectiveAction(actor: PublicUser, inspectionId: string, input: any) {
    const insp = await (prisma as any).siteInspection.findUnique({ where: { id: inspectionId } });
    if (!insp) throw new ApiError(404, "NOT_FOUND", "inspection not found");
    await assertCanWriteSiteOperations(actor, insp.projectId);
    const out = await (prisma as any).siteCorrectiveAction.create({ data: { inspectionId, projectId: insp.projectId, description: requireStr(input.description,'description'), responsibleUserId: cleanStr(input.responsibleUserId), responsibleWorkerId: cleanStr(input.responsibleWorkerId), targetDate: input.targetDate?new Date(input.targetDate):null, status: "OPEN", createdById: actor.id } });
    try { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifyCorrectiveAction(out, 'ASSIGNED', actor.id); } catch(e){ console.error('corrective assign notification failed',e);} 
    return out;
  },
  async updateCorrectiveAction(actor: PublicUser, id: string, input: any) {
    const row = await (prisma as any).siteCorrectiveAction.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "corrective action not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    const data: any = {};
    for (const k of ["description","resolutionNotes"]) if (input[k] !== undefined) data[k] = cleanStr(input[k]);
    if (input.status && ["OPEN","IN_PROGRESS","RESOLVED","VERIFIED","CLOSED"].includes(input.status)) data.status = input.status;
    if (input.targetDate !== undefined) data.targetDate = input.targetDate ? new Date(input.targetDate) : null;
    if (input.responsibleUserId !== undefined) data.responsibleUserId = cleanStr(input.responsibleUserId);
    if (input.responsibleWorkerId !== undefined) data.responsibleWorkerId = cleanStr(input.responsibleWorkerId);
    const out = await (prisma as any).siteCorrectiveAction.update({ where: { id }, data });
    try { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifyCorrectiveAction(out, 'UPDATED', actor.id); } catch(e){ console.error('corrective update notification failed',e);} 
    return out;
  },

  async addEvidence(actor: PublicUser, id: string, links: any[] = []) {
    const row = await (prisma as any).siteInspection.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "inspection not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    for (const e of links) {
      if (e.evidenceId) {
        const ev = await (prisma as any).evidence.findUnique({ where: { id: String(e.evidenceId) }, include: { Milestone: true } });
        if (!ev || (ev as any).Milestone?.projectId !== row.projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
      }
    }
    for (const e of links) {
      if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
      await (prisma as any).siteInspectionEvidence.create({ data: { inspectionId: id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
    }
    return this.get(actor, id);
  },

};
