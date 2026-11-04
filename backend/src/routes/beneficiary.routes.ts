import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import {
  getBeneficiary,
  createBeneficiary,
  verifyBeneficiary,
  changeBeneficiaryAccount,
  setBeneficiarySuspended,
} from "../controllers/beneficiary.controller";

const router = Router();
router.use(authenticate);
router.get("/:contractorId", getBeneficiary);
router.post("/:contractorId", authorize("CONTRACTOR", "ADMIN"), createBeneficiary);
router.post("/:beneficiaryId/verify", authorize("ADMIN", "CLIENT", "CONSULTANT_ENGINEER", "PROCUREMENT_OFFICER", "AUDITOR"), verifyBeneficiary);
router.post("/:beneficiaryId/account", authorize("CONTRACTOR", "ADMIN"), changeBeneficiaryAccount);
router.post("/:beneficiaryId/suspend", authorize("ADMIN", "CLIENT", "PROCUREMENT_OFFICER"), setBeneficiarySuspended);
export const beneficiaryRouter = router;
