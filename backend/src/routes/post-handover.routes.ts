import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz";
import * as c from "../controllers/post-handover/post-handover.controller";

export const postHandoverRouter = Router();
postHandoverRouter.use(authenticate);

postHandoverRouter.get("/post-handover/portfolio", requirePermission("POST_HANDOVER_READ"), c.contractorPortfolio);
postHandoverRouter.get("/projects/:projectId/post-handover/overview", requirePermission("POST_HANDOVER_READ"), c.getOverview);

postHandoverRouter.get("/projects/:projectId/dlp", requirePermission("POST_HANDOVER_READ"), c.listLiabilityPeriods);
postHandoverRouter.post("/projects/:projectId/dlp", requirePermission("POST_HANDOVER_MANAGE"), c.createLiabilityPeriod);
postHandoverRouter.get("/dlp/:id", requirePermission("POST_HANDOVER_READ"), c.getLiabilityPeriod);
postHandoverRouter.patch("/dlp/:id", requirePermission("DLP_AMEND"), c.amendLiabilityPeriod);

postHandoverRouter.get("/projects/:projectId/warranties", requirePermission("POST_HANDOVER_READ"), c.listWarranties);
postHandoverRouter.post("/projects/:projectId/warranties", requirePermission("POST_HANDOVER_MANAGE"), c.createWarranty);
postHandoverRouter.get("/warranties/:id", requirePermission("POST_HANDOVER_READ"), c.getWarranty);
postHandoverRouter.patch("/warranties/:id", requirePermission("POST_HANDOVER_MANAGE"), c.updateWarranty);
postHandoverRouter.post("/warranties/:id/claims", requirePermission("POST_HANDOVER_READ"), c.createWarrantyClaim); // clients/contractors checked in service
postHandoverRouter.patch("/warranty-claims/:id", requirePermission("POST_HANDOVER_READ"), c.updateWarrantyClaim);

postHandoverRouter.get("/projects/:projectId/post-handover-inspections", requirePermission("POST_HANDOVER_READ"), c.listInspections);
postHandoverRouter.post("/projects/:projectId/post-handover-inspections", requirePermission("POST_HANDOVER_MANAGE"), c.createInspection);
postHandoverRouter.patch("/post-handover-inspections/:id", requirePermission("POST_HANDOVER_READ"), c.updateInspection);
