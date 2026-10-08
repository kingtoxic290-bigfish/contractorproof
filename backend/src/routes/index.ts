import { Router } from "express";
import { healthRouter } from "./health.routes";
import { authRouter } from "./auth.routes";
import { usersRouter } from "./users.routes";
import { contractorsRouter } from "./contractors.routes";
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
import { publicRouter } from "./public.routes";
import { nestRouter } from "./nest.routes";
import { procurementRouter } from "./procurement.routes";
import { notificationsRouter } from "./notifications.routes";
import { invitationsRouter } from "./invitations.routes";
import { contractsRouter } from "./contracts.routes";

export const apiRouter = Router();

apiRouter.use("/health", healthRouter);
apiRouter.use("/auth", authRouter);
apiRouter.use("/users", usersRouter);
apiRouter.use("/contractors", contractorsRouter);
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
apiRouter.use("/public", publicRouter);
// CRB is contractor-scoped and RBAC-protected under /contractors/:id/crb.
// The old unaudited /integrations/crb/:registrationNumber lookup was removed.
apiRouter.use("/integrations/nest", nestRouter);
apiRouter.use("/procurement", procurementRouter);
apiRouter.use("/notifications", notificationsRouter);
apiRouter.use("/invitations", invitationsRouter);
apiRouter.use("/contracts", contractsRouter);
