import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { siteDiaryService } from "../services/site-operations/diary.service";
import { siteInspectionService } from "../services/site-operations/inspection.service";
import { siteIssueService } from "../services/site-operations/issue.service";
import { siteDashboardService } from "../services/site-operations/dashboard.service";
import { siteMaterialsService } from "../services/site-operations/materials.service";
import { siteEvidenceTargetService } from "../services/site-operations/evidence-target.service";
const actor = (req: Request) => req.user as any;

export async function getDashboard(req: Request, res: Response, next: NextFunction) { try { sendData(res, { dashboard: await siteDashboardService.get(actor(req), req.params.projectId, req.query.date as string) }); } catch (e) { next(e); } }

export async function listDiaries(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diaries: await siteDiaryService.list(actor(req), req.params.projectId, req.query) }); } catch (e) { next(e); } }
export async function createDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.create(actor(req), req.params.projectId, req.body||{}) }, 201); } catch (e) { next(e); } }
export async function getDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.get(actor(req), req.params.diaryId) }); } catch (e) { next(e); } }
export async function updateDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.updateDraft(actor(req), req.params.diaryId, req.body||{}) }); } catch (e) { next(e); } }
export async function finalizeDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.finalize(actor(req), req.params.diaryId) }); } catch (e) { next(e); } }
export async function supersedeDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.supersede(actor(req), req.params.diaryId, req.body||{}) }, 201); } catch (e) { next(e); } }

export async function listInspections(req: Request, res: Response, next: NextFunction) { try { sendData(res, { inspections: await siteInspectionService.list(actor(req), req.params.projectId, req.query) }); } catch (e) { next(e); } }
export async function createInspection(req: Request, res: Response, next: NextFunction) { try { sendData(res, { inspection: await siteInspectionService.create(actor(req), req.params.projectId, req.body||{}) }, 201); } catch (e) { next(e); } }
export async function getInspection(req: Request, res: Response, next: NextFunction) { try { sendData(res, { inspection: await siteInspectionService.get(actor(req), req.params.inspectionId) }); } catch (e) { next(e); } }
export async function updateInspection(req: Request, res: Response, next: NextFunction) { try { sendData(res, { inspection: await siteInspectionService.update(actor(req), req.params.inspectionId, req.body||{}) }); } catch (e) { next(e); } }
export async function addCorrective(req: Request, res: Response, next: NextFunction) { try { sendData(res, { correctiveAction: await siteInspectionService.addCorrectiveAction(actor(req), req.params.inspectionId, req.body||{}) }, 201); } catch (e) { next(e); } }
export async function updateCorrective(req: Request, res: Response, next: NextFunction) { try { sendData(res, { correctiveAction: await siteInspectionService.updateCorrectiveAction(actor(req), req.params.actionId, req.body||{}) }); } catch (e) { next(e); } }

export async function listIssues(req: Request, res: Response, next: NextFunction) { try { sendData(res, { issues: await siteIssueService.list(actor(req), req.params.projectId, req.query) }); } catch (e) { next(e); } }
export async function createIssue(req: Request, res: Response, next: NextFunction) { try { sendData(res, { issue: await siteIssueService.create(actor(req), req.params.projectId, req.body||{}) }, 201); } catch (e) { next(e); } }
export async function getIssue(req: Request, res: Response, next: NextFunction) { try { sendData(res, { issue: await siteIssueService.get(actor(req), req.params.issueId) }); } catch (e) { next(e); } }
export async function updateIssue(req: Request, res: Response, next: NextFunction) { try { sendData(res, { issue: await siteIssueService.update(actor(req), req.params.issueId, req.body||{}) }); } catch (e) { next(e); } }

export async function listMaterials(req: Request, res: Response, next: NextFunction) { try { sendData(res, { materials: await siteMaterialsService.list(actor(req), req.params.projectId) }); } catch (e) { next(e); } }

export async function publishDiary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.publish(actor(req), req.params.diaryId) }); } catch (e) { next(e); } }
export async function getDiaryReport(req: Request, res: Response, next: NextFunction) { try { sendData(res, { report: await siteDiaryService.report(actor(req), req.params.diaryId) }); } catch (e) { next(e); } }
export async function addDiaryEvidence(req: Request, res: Response, next: NextFunction) { try { sendData(res, { diary: await siteDiaryService.addEvidence(actor(req), req.params.diaryId, req.body?.evidenceLinks||req.body?.links||[]) }); } catch (e) { next(e); } }
export async function addInspectionEvidence(req: Request, res: Response, next: NextFunction) { try { sendData(res, { inspection: await siteInspectionService.addEvidence(actor(req), req.params.inspectionId, req.body?.evidenceLinks||req.body?.links||[]) }); } catch (e) { next(e); } }
export async function addIssueEvidence(req: Request, res: Response, next: NextFunction) { try { sendData(res, { issue: await siteIssueService.addEvidence(actor(req), req.params.issueId, req.body?.evidenceLinks||req.body?.links||[]) }); } catch (e) { next(e); } }
export async function getEvidenceTarget(req: Request, res: Response, next: NextFunction) { try { sendData(res, { target: await siteEvidenceTargetService.resolveOrCreateMilestone(actor(req), req.params.projectId) }); } catch (e) { next(e); } }
export async function getEvidenceLibrary(req: Request, res: Response, next: NextFunction) { try { sendData(res, { items: await siteEvidenceTargetService.library(actor(req), req.params.projectId) }); } catch (e) { next(e); } }
