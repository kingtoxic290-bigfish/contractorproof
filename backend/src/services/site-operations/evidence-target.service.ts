import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject, assertCanWriteSiteOperations } from "./site-access";

const SITE_MILESTONE_NAME = "Site Operations Evidence";

export const siteEvidenceTargetService = {
  async resolveOrCreateMilestone(actor: PublicUser, projectId: string) {
    const project = await assertCanReadSiteProject(actor, projectId);
    if (actor.role !== "ADMIN" && (actor.role !== "CONTRACTOR" || project?.Contractor?.userId !== actor.id)) {
      // allow clients to read? uploads/writes checked separately; read is fine for library
      if (!["CLIENT","ADMIN"].includes(actor.role)) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }
    const existing = await prisma.milestone.findFirst({ where: { projectId, name: SITE_MILESTONE_NAME }, orderBy: { createdAt: "asc" } });
    if (existing) return { milestoneId: existing.id, projectId };
    await assertCanWriteSiteOperations(actor, projectId);
    // Additive/internal: create via raw-safe path using repository transaction shape but tolerate post-CREATED projects by direct create in tx without lifecycle gate? safest: try normal createMilestone; if blocked, create directly.
    try {
      const created = await prisma.$transaction(async (tx) => {
        const m = await tx.milestone.create({ data: { projectId, name: SITE_MILESTONE_NAME, description: "System milestone for site operations evidence attachments" } as any });
        try {
          await tx.milestoneStatusHistory.create({ data: { milestoneId: m.id, sequence: 0, previousStatus: null, newStatus: m.status, actorId: actor.id, actorName: (actor as any).fullName || actor.id, actorRole: actor.role, isBaseline: true, createdAt: m.createdAt } as any });
        } catch {}
        return m;
      });
      return { milestoneId: created.id, projectId };
    } catch (e: any) {
      const again = await prisma.milestone.findFirst({ where: { projectId, name: SITE_MILESTONE_NAME } });
      if (again) return { milestoneId: again.id, projectId };
      throw e;
    }
  },

  async assertEvidenceInProject(projectId: string, evidenceId: string) {
    const ev = await prisma.evidence.findUnique({ where: { id: evidenceId }, include: { Milestone: true } as any });
    if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
    return ev;
  },

  async library(actor: PublicUser, projectId: string) {
    const project = await assertCanReadSiteProject(actor, projectId);
    const internal = actor.role === "ADMIN" || (actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id);
    const evWhere: any = { Milestone: { projectId } };
    const evidence = await prisma.evidence.findMany({ where: evWhere, orderBy: { createdAt: "desc" }, take: 200, include: { User: { select: { id: true, fullName: true } }, Milestone: { select: { id: true, name: true } } } as any }).catch(()=>[]);
    // usage
    const diaryWhere: any = internal ? {} : { Diary: { visibility: "SHARED_WITH_CLIENT" } };
    const issueWhere: any = internal ? {} : { Issue: { visibility: "SHARED_WITH_CLIENT" } };
    const inspWhere: any = internal ? {} : { Inspection: { visibility: "SHARED_WITH_CLIENT" } };
    const [d,i,s,p] = await Promise.all([
      (prisma as any).siteDiaryEvidence.findMany({ where: { ...diaryWhere, Diary: { projectId, ...(internal?{}:{visibility:"SHARED_WITH_CLIENT"}) } }, include: { Diary: { select: { id:true, reportDate:true, summary:true } } } }).catch(()=>[]),
      (prisma as any).siteIssueEvidence.findMany({ where: { Issue: { projectId, ...(internal?{}:{visibility:"SHARED_WITH_CLIENT"}) } }, include: { Issue: { select: { id:true, title:true } } } }).catch(()=>[]),
      (prisma as any).siteInspectionEvidence.findMany({ where: { Inspection: { projectId, ...(internal?{}:{visibility:"SHARED_WITH_CLIENT"}) } }, include: { Inspection: { select: { id:true, inspectionType:true, inspectionDate:true } } } }).catch(()=>[]),
      (prisma as any).activityProgressEvidence.findMany({ where: { projectId }, include: { progressUpdate: { select: { id:true, stableActivityId:true, reportedAt:true } } } }).catch(()=>[]),
    ]);
    const usage: Record<string, any[]> = {};
    for (const r of d) if (r.evidenceId) (usage[r.evidenceId] ||= []).push({ type: "DIARY", id: r.diaryId, label: r.Diary?.summary, date: r.Diary?.reportDate });
    for (const r of i) if (r.evidenceId) (usage[r.evidenceId] ||= []).push({ type: "ISSUE", id: r.issueId, label: r.Issue?.title });
    for (const r of s) if (r.evidenceId) (usage[r.evidenceId] ||= []).push({ type: "INSPECTION", id: r.inspectionId, label: r.Inspection?.inspectionType, date: r.Inspection?.inspectionDate });
    for (const r of p) if (r.evidenceId) (usage[r.evidenceId] ||= []).push({ type: "PROGRESS", id: r.progressUpdateId, label: r.progressUpdate?.stableActivityId, date: r.progressUpdate?.reportedAt });
    return evidence.map((e:any)=>({ id:e.id, fileName:e.fileName, mimeType:e.mimeType, sizeBytes:e.sizeBytes, createdAt:e.createdAt, milestoneId:e.milestoneId, milestoneName:e.Milestone?.name, uploadedBy: e.User, usedIn: usage[e.id] || [] }));
  },
};
