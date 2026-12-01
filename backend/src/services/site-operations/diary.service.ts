import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject, assertCanWriteSiteOperations, cleanStr, getProjectOr404, isAssignedContractor, requireDate, requireStr } from "./site-access";
import { asVisibility } from "./site-visibility";

async function verifyEvidenceLinks(projectId: string, links: any[] = []) {
  for (const l of links) {
    if (l.evidenceId) {
      const ev = await (prisma as any).evidence.findUnique({ where: { id: String(l.evidenceId) }, include: { Milestone: true } });
      if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
    }
  }
}

export const siteDiaryService = {
  async create(actor: PublicUser, projectId: string, input: any) {
    await assertCanWriteSiteOperations(actor, projectId);
    const reportDate = requireDate(input.reportDate, "reportDate");
    const summary = requireStr(input.summary, "summary");
    await verifyEvidenceLinks(projectId, input.evidenceLinks || []);
    return prisma.$transaction(async (tx) => {
      const row = await (tx as any).siteDiary.create({
        data: {
          projectId, reportDate, summary,
          weather: cleanStr(input.weather), siteConditions: cleanStr(input.siteConditions), workCarriedOut: cleanStr(input.workCarriedOut),
          delays: cleanStr(input.delays), siteInstructions: cleanStr(input.siteInstructions), safetyObservations: cleanStr(input.safetyObservations),
          status: "DRAFT", visibility: asVisibility(input.visibility, "INTERNAL"), createdById: actor.id,
        },
      });
      for (const a of input.activities || []) {
        if (!cleanStr(a.activityName) && !cleanStr(a.stableActivityId)) continue;
        await (tx as any).siteDiaryActivity.create({ data: { diaryId: row.id, programmeId: cleanStr(a.programmeId), stableActivityId: cleanStr(a.stableActivityId), activityName: requireStr(a.activityName || a.stableActivityId || "Activity", "activityName"), notes: cleanStr(a.notes) } });
      }
      for (const e of input.evidenceLinks || []) {
        if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
        await (tx as any).siteDiaryEvidence.create({ data: { diaryId: row.id, evidenceId: e.evidenceId || null, projectDocumentId: e.projectDocumentId || null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
      }
      return (tx as any).siteDiary.findUnique({ where: { id: row.id }, include: { Activities: true, EvidenceLinks: true, CreatedBy: { select: { id: true, fullName: true } } } });
    });
  },

  async list(actor: PublicUser, projectId: string, q: any = {}) {
    const project = await assertCanReadSiteProject(actor, projectId);
    const internal = actor.role === "ADMIN" || isAssignedContractor(actor, project);
    const where: any = { projectId };
    if (!internal) where.visibility = "SHARED_WITH_CLIENT";
    if (q.date) { const d = requireDate(q.date, "date"); const next = new Date(d); next.setDate(next.getDate()+1); where.reportDate = { gte: d, lt: next }; }
    if (q.search) where.summary = { contains: String(q.search), mode: "insensitive" };
    return (prisma as any).siteDiary.findMany({ where, orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }], include: { Activities: true, EvidenceLinks: true, CreatedBy: { select: { id: true, fullName: true } } }, take: Math.min(Number(q.limit)||50, 200) });
  },

  async get(actor: PublicUser, id: string) {
    const row = await (prisma as any).siteDiary.findUnique({ where: { id }, include: { Activities: true, EvidenceLinks: true, CreatedBy: { select: { id: true, fullName: true } }, FinalizedBy: { select: { id: true, fullName: true } } } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    const project = await assertCanReadSiteProject(actor, row.projectId);
    if (!(actor.role === "ADMIN" || isAssignedContractor(actor, project)) && row.visibility !== "SHARED_WITH_CLIENT") throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    return row;
  },

  async updateDraft(actor: PublicUser, id: string, input: any) {
    const row = await (prisma as any).siteDiary.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    if (row.isFinalized) throw new ApiError(409, "DIARY_FINALIZED", "finalized diary cannot be overwritten; create a superseding entry");
    const data: any = {};
    for (const k of ["summary","weather","siteConditions","workCarriedOut","delays","siteInstructions","safetyObservations"]) if (input[k] !== undefined) data[k] = cleanStr(input[k]);
    if (input.reportDate) data.reportDate = requireDate(input.reportDate, "reportDate");
    if (input.visibility && (actor.role === "ADMIN" || isAssignedContractor(actor, await getProjectOr404(row.projectId)))) data.visibility = asVisibility(input.visibility);
    if (input.status && ["DRAFT","SUBMITTED"].includes(input.status)) data.status = input.status;
    if (data.summary === "") throw new ApiError(400, "VALIDATION_ERROR", "summary is required");
    return (prisma as any).siteDiary.update({ where: { id }, data, include: { Activities: true, EvidenceLinks: true } });
  },

  async finalize(actor: PublicUser, id: string) {
    const row = await (prisma as any).siteDiary.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    if (row.isFinalized) return row;
    return (prisma as any).siteDiary.update({ where: { id }, data: { isFinalized: true, finalizedAt: new Date(), finalizedById: actor.id, status: "FINALIZED" } });
  },

  async supersede(actor: PublicUser, id: string, input: any) {
    const prev = await (prisma as any).siteDiary.findUnique({ where: { id }, include: { Activities: true, EvidenceLinks: true } });
    if (!prev) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    await assertCanWriteSiteOperations(actor, prev.projectId);
    if (!prev.isFinalized) throw new ApiError(409, "INVALID_STATE", "only finalized diary can be superseded");
    const created = await this.create(actor, prev.projectId, {
      ...prev,
      reportDate: input.reportDate || prev.reportDate,
      summary: input.summary ?? prev.summary,
      weather: input.weather ?? prev.weather,
      siteConditions: input.siteConditions ?? prev.siteConditions,
      workCarriedOut: input.workCarriedOut ?? prev.workCarriedOut,
      delays: input.delays ?? prev.delays,
      siteInstructions: input.siteInstructions ?? prev.siteInstructions,
      safetyObservations: input.safetyObservations ?? prev.safetyObservations,
      visibility: input.visibility ?? prev.visibility,
      activities: input.activities ?? prev.Activities?.map((a:any)=>({ programmeId:a.programmeId, stableActivityId:a.stableActivityId, activityName:a.activityName, notes:a.notes })),
      evidenceLinks: input.evidenceLinks ?? prev.EvidenceLinks?.map((e:any)=>({ evidenceId:e.evidenceId, projectDocumentId:e.projectDocumentId, fileName:e.fileName, caption:e.caption })),
    });
    return (prisma as any).siteDiary.update({ where: { id: created.id }, data: { supersedesId: prev.id } });
  },

  async publish(actor: PublicUser, id: string) {
    const row = await (prisma as any).siteDiary.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    const out = await (prisma as any).siteDiary.update({ where: { id }, data: { visibility: "SHARED_WITH_CLIENT" } });
    try { const { projectNotificationService } = await import("../project-notification.service"); await projectNotificationService.notifyDiaryPublished(out, actor.id); } catch (e) { console.error("diary publish notification failed", e); }
    return out;
  },

  async report(actor: PublicUser, id: string) {
    const row = await this.get(actor, id);
    const project = await getProjectOr404(row.projectId);
    const internal = actor.role === "ADMIN" || isAssignedContractor(actor, project);
    const base: any = {
      id: row.id, projectId: row.projectId, reportDate: row.reportDate, summary: row.summary,
      weather: row.weather, siteConditions: row.siteConditions, workCarriedOut: row.workCarriedOut,
      status: row.status, visibility: row.visibility, isFinalized: row.isFinalized, finalizedAt: row.finalizedAt,
      activities: (row.Activities||[]).map((a:any)=>({ activityName: a.activityName, notes: internal ? a.notes : null, stableActivityId: a.stableActivityId })),
      evidenceLinks: row.EvidenceLinks || [],
    };
    if (internal) { base.delays = row.delays; base.siteInstructions = row.siteInstructions; base.safetyObservations = row.safetyObservations; }
    else { base.delays = null; base.siteInstructions = null; base.safetyObservations = null; }
    return base;
  },

  async addEvidence(actor: PublicUser, id: string, links: any[] = []) {
    const row = await (prisma as any).siteDiary.findUnique({ where: { id } });
    if (!row) throw new ApiError(404, "NOT_FOUND", "site diary not found");
    await assertCanWriteSiteOperations(actor, row.projectId);
    if (row.isFinalized) throw new ApiError(409, "DIARY_FINALIZED", "finalized diary cannot be changed; supersede to preserve history");
    for (const e of links) {
      if (e.evidenceId) {
        const ev = await (prisma as any).evidence.findUnique({ where: { id: String(e.evidenceId) }, include: { Milestone: true } });
        if (!ev || (ev as any).Milestone?.projectId !== row.projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence not in project");
      }
    }
    for (const e of links) {
      if (!e.evidenceId && !e.projectDocumentId && !e.fileName) continue;
      await (prisma as any).siteDiaryEvidence.create({ data: { diaryId: id, evidenceId: e.evidenceId||null, projectDocumentId: e.projectDocumentId||null, fileName: cleanStr(e.fileName), caption: cleanStr(e.caption) } });
    }
    return this.get(actor, id);
  },
};
