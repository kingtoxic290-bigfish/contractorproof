import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { getPortfolioActions, getProjectActions } from "../controllers/action-centre.controller";
export const actionCentreRouter = Router();
actionCentreRouter.use(authenticate);
// Portfolio actions are role-scoped by service (projectListWhere + visibility rules).
actionCentreRouter.get("/contractor/action-centre", getPortfolioActions);
actionCentreRouter.get("/client/action-centre", getPortfolioActions);
actionCentreRouter.get("/action-centre", getPortfolioActions);
actionCentreRouter.get("/projects/:projectId/action-centre", getProjectActions);
