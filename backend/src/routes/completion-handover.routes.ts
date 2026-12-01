import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/completion-handover/completion-handover.controller";

export const completionHandoverRouter = Router();
completionHandoverRouter.use(authenticate);

completionHandoverRouter.get("/projects/:projectId/completion/readiness", c.getReadiness);
completionHandoverRouter.get("/projects/:projectId/completion/applications", c.listApplications);
completionHandoverRouter.post("/projects/:projectId/completion/applications", c.createApplication);
completionHandoverRouter.get("/completion/applications/:id", c.getApplication);
completionHandoverRouter.patch("/completion/applications/:id", c.updateApplication);
completionHandoverRouter.post("/completion/applications/:id/submit", c.submitApplication);
completionHandoverRouter.post("/completion/applications/:id/request-correction", c.requestCorrection);
completionHandoverRouter.post("/completion/applications/:id/accept", c.acceptApplication);
completionHandoverRouter.post("/completion/applications/:id/reject", c.rejectApplication);
completionHandoverRouter.post("/completion/applications/:id/withdraw", c.withdrawApplication);

completionHandoverRouter.get("/projects/:projectId/handover/items", c.listHandoverItems);
completionHandoverRouter.post("/projects/:projectId/handover/items", c.createHandoverItem);
completionHandoverRouter.get("/handover/items/:id", c.getHandoverItem);
completionHandoverRouter.patch("/handover/items/:id", c.updateHandoverItem);

completionHandoverRouter.get("/projects/:projectId/defects", c.listDefects);
completionHandoverRouter.post("/projects/:projectId/defects", c.createDefect);
completionHandoverRouter.post("/site-issues/:siteIssueId/defect", c.defectFromSiteIssue);
completionHandoverRouter.get("/defects/:id", c.getDefect);
completionHandoverRouter.patch("/defects/:id", c.updateDefect);
