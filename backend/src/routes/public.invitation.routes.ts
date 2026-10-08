import { Router } from "express";
import { invitationService } from "../services/invitation.service";
import { ApiError } from "../http/errors";
import { optionalAuthenticate } from "../middleware/authenticate";
import type { Request, Response, NextFunction } from "express";

export const publicInvitationRouter = Router();

publicInvitationRouter.get("/:token", async (req: Request, res: Response, next: NextFunction) => {
  try {
    const resolution = await invitationService.resolveByToken(req.params.token);
    res.json({ data: resolution });
  } catch (error) {
    next(error);
  }
});

publicInvitationRouter.post("/:token/accept", optionalAuthenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const actorId = req.user?.id;
    const result = await invitationService.accept(req.params.token, actorId);
    res.json({ data: result });
  } catch (error) {
    next(error);
  }
});

publicInvitationRouter.post("/:token/reject", optionalAuthenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const invitation = await invitationService.reject(req.params.token);
    res.json({ data: { invitation } });
  } catch (error) {
    next(error);
  }
});

publicInvitationRouter.post("/:token/account", optionalAuthenticate, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { password } = req.body ?? {};
    if (!password || typeof password !== "string" || password.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "password must be at least 8 characters");
    }
    const result = await invitationService.createAccountFromInvitation(req.params.token, password);
    res.json({ data: result });
  } catch (error) {
    next(error);
  }
});
