import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/final-account/final-account.controller";

export const finalAccountRouter = Router();
finalAccountRouter.use(authenticate);

finalAccountRouter.get("/projects/:projectId/final-account/compute", c.compute);
finalAccountRouter.get("/projects/:projectId/final-accounts", c.list);
finalAccountRouter.post("/projects/:projectId/final-accounts", c.create);
finalAccountRouter.get("/final-accounts/:id", c.get);
finalAccountRouter.patch("/final-accounts/:id", c.update);
finalAccountRouter.post("/final-accounts/:id/submit", c.submit);
finalAccountRouter.post("/final-accounts/:id/resubmit", c.resubmit);
finalAccountRouter.post("/final-accounts/:id/request-clarification", c.requestClarification);
finalAccountRouter.post("/final-accounts/:id/request-correction", c.requestCorrection);
finalAccountRouter.post("/final-accounts/:id/dispute", c.dispute);
finalAccountRouter.post("/final-accounts/:id/agree", c.agree);
finalAccountRouter.post("/final-accounts/:id/reject", c.reject);
finalAccountRouter.post("/final-accounts/:id/withdraw", c.withdraw);
