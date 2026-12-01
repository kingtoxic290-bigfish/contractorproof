import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject, assertCanWriteSiteOperations, cleanStr, isAssignedContractor, requireStr } from "./site-access";
import { asVisibility } from "./site-visibility";

export const siteIssueService = {
  async create(actor: PublicUser, projectId: string, input: any) {
    await assertCanWriteSiteOperations(actor, projectId);
    return prisma.$transaction(async (tx) => {
      const row = await (tx as any).siteIssue.create({ data: {
        projectId, programmeId: cleanStr(input.programmeId), stableActivityId: cleanStr(input.stableActivityId),
        title: requireStr(input.title,'title'), description: requireStr(input.description,'description'), category: requireStr(input.category||'GENERAL','category'),
        priority: ["LOW","MEDIUM","HIGH","CRITICAL"].includes(input.priority)?input.priority:"MEDIUM",
        status: "OPEN", visibility: asVisibility(input.visibility,"INTERNAL"),
        dateRaised: input.dateRaised ? new Date(input.dateRaised) : new Date(), targetResolutionDate: input.targetResolutionDate?new Date(input.targetResolutionDate):null,
        impactNotes: cleanStr(input.impactNotes), delayNotes: cleanStr(input.delayNotes), responsibleUserId: cleanStr(input.responsibleUserId), responsibleWorkerId: cleanStr(input.responsibleWorkerId), createdById: actor.id,
      }});
      await (tx as any).siteIssueHistory.create({ data: { issueId: row.id, projectId, actorId: actor.id, action: "CREATED", toStatus: "OPEN", notes: cleanStr(input.description) } });
      for (const e of input.evidenceLinks || []) {
        if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
        await (tx as any).siteIssueEvidence.create({ data: { issueId: row.id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
      }
      return (tx as any).siteIssue.findUnique({ where: { id: row.id }, include: { History: { orderBy: { createdAt: 'asc' } }, EvidenceLinks: true } });
    }).then(async (out:any)=>{ try { if (out?.visibility === 'SHARED_WITH_CLIENT') { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifySiteIssue(out, 'SHARED', actor.id); } } catch(e){ console.error('issue create notification failed',e);} return out; });
  },
  async list(actor: PublicUser, projectId: string, q: any = {}) {
    const project = await assertCanReadSiteProject(actor, projectId);
    const internal = actor.role === "ADMIN" || isAssignedContractor(actor, project);
    const where: any = { projectId };
    if (!internal) where.visibility = "SHARED_WITH_CLIENT";
    if (q.status) where.status = q.status;
    if (q.category) where.category = q.category;
    if (q.priority) where.priority = q.priority;
    return (prisma as any).siteIssue.findMany({ where, orderBy: [{ dateRaised: "desc" }], include: { History: { orderBy: { createdAt: 'desc' }, take: 5 }, EvidenceLinks: true }, take: Math.min(Number(q.limit)||100, 300) });
  },
  async get(actor: PublicUser, id: string) {
    const row = await (prisma as any).siteIssue.findUnique({ where: { id }, include: { History: { orderBy: { createdAt: 'asc' } }, EvidenceLinks: true } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "issue not found");
    const project = await assertCanReadSiteProject(actor, row.projectId);
    if (!(actor.role === "ADMIN" || isAssignedContractor(actor, project)) && row.visibility !== "SHARED_WITH_CLIENT") throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    return row;
  },
  async update(actor: PublicUser, id: string, input: any) {
    const row = await (prisma as any).siteIssue.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "issue not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    return prisma.$transaction(async (tx) => {
      const data: any = {};
      for (const k of ["title","description","category","impactNotes","delayNotes","resolutionNotes"]) if (input[k] !== undefined) data[k] = cleanStr(input[k]);
      for (const k of ["responsibleUserId","responsibleWorkerId","stableActivityId","programmeId"]) if (input[k] !== undefined) data[k] = cleanStr(input[k]);
      if (input.priority && ["LOW","MEDIUM","HIGH","CRITICAL"].includes(input.priority)) data.priority = input.priority;
      if (input.targetResolutionDate !== undefined) data.targetResolutionDate = input.targetResolutionDate ? new Date(input.targetResolutionDate) : null;
      if (input.visibility) data.visibility = asVisibility(input.visibility);
      const statusChange = input.status && ["OPEN","IN_PROGRESS","BLOCKED","RESOLVED","CLOSED"].includes(input.status) && input.status !== row.status;
      if (statusChange) data.status = input.status;
      const updated = await (tx as any).siteIssue.update({ where: { id }, data });
      await (tx as any).siteIssueHistory.create({ data: { issueId: id, projectId: row.projectId, actorId: actor.id, action: statusChange ? "STATUS_CHANGED" : "UPDATED", fromStatus: row.status, toStatus: updated.status, notes: cleanStr(input.historyNote || input.resolutionNotes) } });
      return (tx as any).siteIssue.findUnique({ where: { id }, include: { History: { orderBy: { createdAt: 'asc' } }, EvidenceLinks: true } });
    }).then(async (out:any)=>{ try { if (out?.visibility === 'SHARED_WITH_CLIENT') { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifySiteIssue(out, 'UPDATED', actor.id); } } catch(e){ console.error('issue update notification failed',e);} return out; });
  },

  async addEvidence(actor: PublicUser, id: string, links: any[] = []) {
    const row = await (prisma as any).siteIssue.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "issue not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    for (const e of links) {
      if (e.evidenceId) {
        const ev = await (prisma as any).evidence.findUnique({ where: { id: String(e.evidenceId) }, include: { Milestone: true } });
        if (!ev || (ev as any).Milestone?.projectId !== row.projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
      }
    }
    return prisma.$transaction(async (tx) => {
      for (const e of links) {
        if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
        await (tx as any).siteIssueEvidence.create({ data: { issueId: id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
      }
      await (tx as any).siteIssueHistory.create({ data: { issueId: id, projectId: row.projectId, actorId: actor.id, action: "EVIDENCE_ATTACHED", notes: `Attached ${(links||[]).length} evidence item(s)` } });
      return (tx as any).siteIssue.findUnique({ where: { id }, include: { History: { orderBy: { createdAt: 'asc' } }, EvidenceLinks: true } });
    }).then(async (out:any)=>{ try { if (out?.visibility === 'SHARED_WITH_CLIENT') { const { projectNotificationService } = await import('../project-notification.service'); await projectNotificationService.notifySiteIssue(out, 'UPDATED', actor.id); } } catch(e){ console.error('issue update notification failed',e);} return out; });
  },

};
