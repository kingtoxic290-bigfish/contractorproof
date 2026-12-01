import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/evm.controller";

export const evmRouter = Router();
evmRouter.use(authenticate);
evmRouter.get("/projects/:projectId/evm", c.getProjectEvm);
evmRouter.get("/projects/:projectId/evm/quantity", c.getProjectQuantityEvm);
evmRouter.get("/projects/:projectId/evm/baselines", c.listEvmBaselines);
