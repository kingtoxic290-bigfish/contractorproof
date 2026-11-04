import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import { getFunding, depositFunds, confirmDeposit, listLedger } from "../controllers/funding.controller";

const router = Router();
router.use(authenticate);
router.get("/:projectId", authorize("ADMIN", "CLIENT", "AUDITOR"), getFunding);
router.post("/:projectId/deposit", authorize("CLIENT", "ADMIN"), depositFunds);
router.post("/:projectId/deposit/:depositId/confirm", authorize("CLIENT", "ADMIN"), confirmDeposit);
router.get("/:projectId/ledger", authorize("ADMIN", "CLIENT", "AUDITOR"), listLedger);
export const fundingRouter = router;
