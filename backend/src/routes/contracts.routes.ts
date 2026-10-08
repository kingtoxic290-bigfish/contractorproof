import { Router } from "express";
import { requirePermission } from "../authz/permissions";
import {
  createContract,
  createContractVersion,
  getContract,
  getContractVersion,
  listContractVersions,
  listContracts,
} from "../controllers/contracts.controller";
import { authenticate } from "../middleware/authenticate";

export const contractsRouter = Router();

contractsRouter.use(authenticate);
contractsRouter.post("/", requirePermission("CONTRACT_WRITE"), createContract);
contractsRouter.post("/:contractId/versions", requirePermission("CONTRACT_WRITE"), createContractVersion);
contractsRouter.get("/:contractId/versions/:versionNumber", getContractVersion);
contractsRouter.get("/:contractId/versions", listContractVersions);
contractsRouter.get("/", listContracts);
contractsRouter.get("/:contractId", getContract);