import { Router } from "express";
import { requirePermission } from "../authz/permissions";
import {
  createContract,
  createContractDecision,
  createContractVersion,
  executeContract,
  getContract,
  getContractVersion,
  listContractDecisions,
  listContractVersions,
  listContracts,
} from "../controllers/contracts.controller";
import { authenticate } from "../middleware/authenticate";

export const contractsRouter = Router();

contractsRouter.use(authenticate);
contractsRouter.post("/", requirePermission("CONTRACT_WRITE"), createContract);
contractsRouter.post("/:contractId/versions", requirePermission("CONTRACT_WRITE"), createContractVersion);
contractsRouter.get("/:contractId/versions/:versionNumber", getContractVersion);
contractsRouter.get("/:contractId/versions/:versionNumber/decisions", listContractDecisions);
contractsRouter.post("/:contractId/versions/:versionNumber/decisions", createContractDecision);
contractsRouter.post("/:contractId/execute", executeContract);
contractsRouter.get("/:contractId/versions", listContractVersions);
contractsRouter.get("/", listContracts);
contractsRouter.get("/:contractId", getContract);