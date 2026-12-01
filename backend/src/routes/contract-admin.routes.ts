import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as v from "../controllers/contract-admin/variation.controller";
import * as e from "../controllers/contract-admin/eot.controller";

export const contractAdminRouter = Router();
contractAdminRouter.use(authenticate);

contractAdminRouter.get("/projects/:projectId/variations", v.listProjectVariations);
contractAdminRouter.post("/projects/:projectId/variations", v.createContractAdminVariation);
contractAdminRouter.get("/variations/:id", v.getContractAdminVariation);
contractAdminRouter.patch("/variations/:id", v.updateContractAdminVariation);
contractAdminRouter.post("/variations/:id/submit", v.submitContractAdminVariation);
contractAdminRouter.post("/variations/:id/review", v.reviewContractAdminVariation);
contractAdminRouter.post("/variations/:id/clarify", v.clarifyContractAdminVariation);
contractAdminRouter.post("/variations/:id/approve", v.approveContractAdminVariation);
contractAdminRouter.post("/variations/:id/reject", v.rejectContractAdminVariation);
contractAdminRouter.post("/variations/:id/withdraw", v.withdrawContractAdminVariation);
contractAdminRouter.post("/variations/:id/supersede", v.supersedeContractAdminVariation);

contractAdminRouter.get("/projects/:projectId/eot", e.listProjectEot);
contractAdminRouter.post("/projects/:projectId/eot", e.createEot);
contractAdminRouter.get("/eot/:id", e.getEot);
contractAdminRouter.patch("/eot/:id", e.updateEot);
contractAdminRouter.post("/eot/:id/submit", e.submitEot);
contractAdminRouter.post("/eot/:id/review", e.reviewEot);
contractAdminRouter.post("/eot/:id/clarify", e.clarifyEot);
contractAdminRouter.post("/eot/:id/approve", e.approveEot);
contractAdminRouter.post("/eot/:id/reject", e.rejectEot);
contractAdminRouter.post("/eot/:id/withdraw", e.withdrawEot);
contractAdminRouter.post("/eot/:id/supersede", e.supersedeEot);
