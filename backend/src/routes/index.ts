import { Router } from "express";
import { healthRouter } from "./health.routes";
import { authRouter } from "./auth.routes";
import { usersRouter } from "./users.routes";
import { contractorsRouter } from "./contractors.routes";
import { beneficiaryRouter } from "./beneficiary.routes";
import { fundingRouter } from "./funding.routes";
import { projectsRouter } from "./projects.routes";
import { milestonesRouter } from "./milestones.routes";
import { evidenceRouter } from "./evidence.routes";
import { attestationsRouter } from "./attestations.routes";
import { verificationRouter } from "./verification.routes";
import { disputesRouter } from "./disputes.routes";
import { correctionsRouter } from "./corrections.routes";
import { variationsRouter } from "./variations.routes";
import { passportsRouter } from "./passports.routes";
import { blockchainRouter } from "./blockchain.routes";
import { nestRouter } from "./nest.routes";
import { procurementRouter } from "./procurement.routes";
import { procurementRequestsRouter } from "./procurement-requests.routes";
import { notificationsRouter } from "./notifications.routes";
import { invitationsRouter } from "./invitations.routes";
import { publicInvitationRouter } from "./public.invitation.routes";
import { contractsRouter } from "./contracts.routes";
import { paymentsRouter } from "./payments.routes";
import { boqRouter } from "./boq.routes";
import { workforceRouter } from "./workforce.routes";

// Phase 3D feature routers (previously unmounted)
import { programmeRouter } from "./programme.routes";
import { siteOperationsRouter } from "./site-operations.routes";
import { projectControlRouter } from "./projectControl.routes";
import { collectionsRouter } from "./collections.routes";
import { measurementRouter } from "./measurement.routes";
import { resourceRouter } from "./resource.routes";
import { financeRouter } from "./finance.routes";
import { evmRouter } from "./evm.routes";
import { reportingRouter } from "./reporting.routes";
import { contractAdminRouter } from "./contract-admin.routes";
import { completionHandoverRouter } from "./completion-handover.routes";
import { finalAccountRouter } from "./final-account.routes";
import { postHandoverRouter } from "./post-handover.routes";
import { actionCentreRouter } from "./action-centre.routes";
import { opsRouter } from "./ops.routes";
import { communicationRouter } from "./communication.routes";

export const apiRouter = Router();

// Prefixed mounts (Express uses first match; order matters)
apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/contractors", contractorsRouter);
apiRouter.use("/beneficiaries", beneficiaryRouter);
apiRouter.use("/funding", fundingRouter);
apiRouter.use("/projects", projectsRouter);
apiRouter.use("/milestones", milestonesRouter);
apiRouter.use("/evidence", evidenceRouter);
apiRouter.use("/attestations", attestationsRouter);
apiRouter.use("/verification", verificationRouter);
apiRouter.use("/disputes", disputesRouter);
apiRouter.use("/corrections", correctionsRouter);
apiRouter.use("/variations", variationsRouter);
apiRouter.use("/passports", passportsRouter);
apiRouter.use("/blockchain", blockchainRouter);
apiRouter.use("/public/invitations", publicInvitationRouter);
apiRouter.use("/integrations/nest", nestRouter);
apiRouter.use("/procurement", procurementRouter);
apiRouter.use("/procurement-requests", procurementRequestsRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/invitations", invitationsRouter);
apiRouter.use("/contracts", contractsRouter);
apiRouter.use("/payments", paymentsRouter);
apiRouter.use("/boq", boqRouter);
apiRouter.use("/programme", programmeRouter);
apiRouter.use("/contract-admin", contractAdminRouter);
apiRouter.use("/ops", opsRouter);

// Root-mounted routers (paths starting with /projects/, /collections/, /measurement, etc.)
// These fall through after prefixed mounts don't match. Express route params match
// a single segment, so /projects/:id does not swallow /projects/:id/finance/overview.
apiRouter.use("/", siteOperationsRouter);
apiRouter.use("/", projectControlRouter);
apiRouter.use("/", collectionsRouter);
apiRouter.use("/", measurementRouter);
apiRouter.use("/", resourceRouter);
apiRouter.use("/", financeRouter);
apiRouter.use("/", evmRouter);
apiRouter.use("/", reportingRouter);
apiRouter.use("/", completionHandoverRouter);
apiRouter.use("/", finalAccountRouter);
apiRouter.use("/", postHandoverRouter);
apiRouter.use("/", actionCentreRouter);
apiRouter.use("/", communicationRouter);
apiRouter.use("/", workforceRouter);
