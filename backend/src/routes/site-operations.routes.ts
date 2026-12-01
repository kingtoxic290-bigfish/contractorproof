import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/site-operations.controller";

export const siteOperationsRouter = Router();
siteOperationsRouter.use(authenticate);

siteOperationsRouter.get("/projects/:projectId/site-operations/dashboard", c.getDashboard);
siteOperationsRouter.get("/projects/:projectId/site-operations/materials", c.listMaterials);

siteOperationsRouter.get("/projects/:projectId/site-diaries", c.listDiaries);
siteOperationsRouter.post("/projects/:projectId/site-diaries", c.createDiary);
siteOperationsRouter.get("/site-diaries/:diaryId", c.getDiary);
siteOperationsRouter.patch("/site-diaries/:diaryId", c.updateDiary);
siteOperationsRouter.post("/site-diaries/:diaryId/finalize", c.finalizeDiary);
siteOperationsRouter.post("/site-diaries/:diaryId/supersede", c.supersedeDiary);

siteOperationsRouter.get("/projects/:projectId/site-inspections", c.listInspections);
siteOperationsRouter.post("/projects/:projectId/site-inspections", c.createInspection);
siteOperationsRouter.get("/site-inspections/:inspectionId", c.getInspection);
siteOperationsRouter.patch("/site-inspections/:inspectionId", c.updateInspection);
siteOperationsRouter.post("/site-inspections/:inspectionId/corrective-actions", c.addCorrective);
siteOperationsRouter.patch("/site-corrective-actions/:actionId", c.updateCorrective);

siteOperationsRouter.get("/projects/:projectId/site-issues", c.listIssues);
siteOperationsRouter.post("/projects/:projectId/site-issues", c.createIssue);
siteOperationsRouter.get("/site-issues/:issueId", c.getIssue);
siteOperationsRouter.patch("/site-issues/:issueId", c.updateIssue);

siteOperationsRouter.post("/site-diaries/:diaryId/publish", c.publishDiary);
siteOperationsRouter.get("/site-diaries/:diaryId/report", c.getDiaryReport);
siteOperationsRouter.post("/site-diaries/:diaryId/evidence", c.addDiaryEvidence);
siteOperationsRouter.post("/site-inspections/:inspectionId/evidence", c.addInspectionEvidence);
siteOperationsRouter.post("/site-issues/:issueId/evidence", c.addIssueEvidence);
siteOperationsRouter.post("/projects/:projectId/site-operations/evidence-target", c.getEvidenceTarget);
siteOperationsRouter.get("/projects/:projectId/site-operations/evidence-library", c.getEvidenceLibrary);
