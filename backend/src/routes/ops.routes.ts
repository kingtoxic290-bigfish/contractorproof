import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { getOpsStatus } from "../controllers/ops.controller";

export const opsRouter = Router();
opsRouter.use(authenticate);
opsRouter.use(authorize("ADMIN"));
opsRouter.get("/status", getOpsStatus);
