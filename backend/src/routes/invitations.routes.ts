import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz/permissions";
import {
  createProjectInvitation,
  listProjectInvitations,
  resendProjectInvitation,
} from "../controllers/invitations.controller";

export const invitationsRouter = Router();

invitationsRouter.use(authenticate);
invitationsRouter.post(
  "/projects/:projectId/invitations",
  requirePermission("PROJECT_WRITE"),
  createProjectInvitation,
);
invitationsRouter.get(
  "/projects/:projectId/invitations",
  requirePermission("PROJECT_WRITE"),
  listProjectInvitations,
);
invitationsRouter.post(
  "/invitations/resend",
  requirePermission("PROJECT_WRITE"),
  resendProjectInvitation,
);
