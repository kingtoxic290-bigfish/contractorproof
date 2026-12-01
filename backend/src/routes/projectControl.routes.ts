import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/projectControl.controller";

export const projectControlRouter = Router();
projectControlRouter.use(authenticate);
projectControlRouter.get("/projects/:projectId/project-control/reconciliation", c.getReconciliation);
projectControlRouter.get("/projects/:projectId/project-control/full-reconciliation", c.getFullReconciliation);
projectControlRouter.get("/projects/:projectId/project-control/summary", c.getProjectSummary);
projectControlRouter.get("/projects/:projectId/project-control/boq-items/:boqItemId", c.getBoqItemDrilldown);
projectControlRouter.get("/projects/:projectId/project-control/activities/:activityId", c.getActivityDrilldown);