import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import { invitationService } from "../services/invitation.service";
import { assertCanManageProject } from "../services/access.service";

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  }
  return req.user;
}

export async function createProjectInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const actor = requireUser(req);
    const projectId = req.params.projectId;
    if (!projectId) {
      throw new ApiError(400, "VALIDATION_ERROR", "projectId is required");
    }

    await assertCanManageProject(actor, projectId);

    const invitation = await invitationService.create({
      ...req.body ?? {},
      projectId,
      invitedByUserId: actor.id,
    });

    sendData(res, { invitation }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listProjectInvitations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const actor = requireUser(req);
    const projectId = req.params.projectId;
    if (!projectId) {
      throw new ApiError(400, "VALIDATION_ERROR", "projectId is required");
    }

    await assertCanManageProject(actor, projectId);

    const invitations = await invitationService.listForProject(projectId);
    sendData(res, { invitations });
  } catch (error) {
    next(error);
  }
}

export async function resendProjectInvitation(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const actor = requireUser(req);
    const { invitationId } = req.body ?? {};

    if (!invitationId) {
      throw new ApiError(400, "VALIDATION_ERROR", "invitationId is required");
    }

    const invitation = await invitationService.resend({ invitationId, invitedByUserId: actor.id });
    sendData(res, { invitation });
  } catch (error) {
    next(error);
  }
}
