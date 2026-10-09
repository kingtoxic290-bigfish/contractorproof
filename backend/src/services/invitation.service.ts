import {
  cancelActivePendingForProjectAndContractor,
  createInvitation,
  findActivePendingByProjectAndContractor,
  findById,
  findByTokenHash,
  findProjectInvitations,
  markInvitationAsAccepted,
  markInvitationAsCancelled,
  markInvitationAsExpired,
  markInvitationAsRejected,
} from "../repositories/invitation.repository";
import { generateInvitationToken, hashInvitationToken, isInvitationExpired, calculateInvitationExpiry } from "../utils/invitation";
import { HttpError } from "../middleware/errorHandler";
import { ApiError } from "../http/errors";
import { contractorRepository } from "../repositories/contractor.repository";
import { userRepository } from "../repositories/user.repository";
import { prisma } from "../repositories/prisma";
import { notificationService } from "./notification.service";
import { sendNotificationEmail } from "./notifications/email.service";
import { emailTemplates } from "./notifications/templates";
import type { CreateInvitationInput, PublicProjectInvitation, InvitationResolution } from "../types/invitations";
import { Prisma, type Role } from "@prisma/client";

function toPublicInvitation(invitation: Awaited<ReturnType<typeof createInvitation>>): PublicProjectInvitation {
  return {
    id: invitation.id,
    projectId: invitation.projectId,
    projectName: invitation.project.name,
    contractorId: invitation.contractorId,
    contractorLegalName: invitation.contractor.legalName,
    contractorCrbRegistrationNumber: invitation.contractor.crbRegistrationNumber,
    invitedByUserId: invitation.invitedByUserId,
    invitedByName: invitation.invitedBy.fullName,
    email: invitation.email,
    status: invitation.status,
    expiresAt: invitation.expiresAt.toISOString(),
    acceptedAt: invitation.acceptedAt?.toISOString() ?? null,
    rejectedAt: invitation.rejectedAt?.toISOString() ?? null,
    createdAt: invitation.createdAt.toISOString(),
    updatedAt: invitation.updatedAt.toISOString(),
  };
}

function assertInvitationFound(invitation: Awaited<ReturnType<typeof findByTokenHash>> | null): asserts invitation is NonNullable<Awaited<ReturnType<typeof findByTokenHash>>> {
  if (!invitation) {
    throw new HttpError(404, "invitation not found");
  }
}

export const invitationService = {
  async create(input: CreateInvitationInput & { invitedByUserId: string }): Promise<PublicProjectInvitation> {
    const contractor = await contractorRepository.getContractorById(input.contractorId);
    if (!contractor) {
      throw new ApiError(404, "CONTRACTOR_NOT_FOUND", "contractor not found");
    }

    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, clientId: true, contractorId: true },
    });
    if (!project) {
      throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    }

    const rawToken = generateInvitationToken();
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = calculateInvitationExpiry();

    let invitation: Awaited<ReturnType<typeof createInvitation>>;
    try {
      invitation = await prisma.$transaction(async (tx) => {
        await tx.projectInvitation.updateMany({
          where: {
            projectId: input.projectId,
            contractorId: input.contractorId,
            status: "PENDING",
            expiresAt: { lte: new Date() },
          },
          data: { status: "EXPIRED" },
        });

        const existingPending = await tx.projectInvitation.findFirst({
          where: {
            projectId: input.projectId,
            contractorId: input.contractorId,
            status: "PENDING",
            expiresAt: { gt: new Date() },
          },
          select: { id: true },
        });

        if (existingPending) {
          throw new ApiError(409, "INVITATION_EXISTS", "an active pending invitation already exists for this contractor on this project");
        }

        const created = await tx.projectInvitation.create({
          data: {
            projectId: input.projectId,
            contractorId: input.contractorId,
            email: input.email.trim().toLowerCase(),
            invitedByUserId: input.invitedByUserId,
            tokenHash,
            expiresAt,
          },
          include: {
            project: { select: { id: true, name: true } },
            contractor: {
              select: {
                id: true,
                legalName: true,
                crbRegistrationNumber: true,
                user: { select: { id: true, email: true, fullName: true } },
              },
            },
            invitedBy: { select: { id: true, fullName: true } },
          },
        });

        return created as Awaited<ReturnType<typeof createInvitation>>;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ApiError(409, "INVITATION_EXISTS", "an active pending invitation already exists for this contractor on this project");
      }
      if (error instanceof ApiError && error.code === "INVITATION_EXISTS") {
        throw error;
      }
      throw error;
    }

    const projectWithClient = await prisma.project.findUnique({
      where: { id: invitation.projectId },
      include: {
        client: { select: { id: true, email: true, fullName: true } },
        contractor: {
          include: {
            user: { select: { id: true, email: true, fullName: true } },
          },
        },
      },
    });

    if (projectWithClient?.client) {
      const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
      const invitationUrl = `${frontendUrl}/invitations/${encodeURIComponent(rawToken)}/accept`;
      const expiresAtFormatted = invitation.expiresAt.toLocaleString();

      const recipientName = projectWithClient.contractor?.user?.fullName ?? input.email;
      const recipientEmail = projectWithClient.contractor?.user?.email ?? input.email;

      await sendNotificationEmail(
        {
          ...emailTemplates.invitationCreated({
            recipientName,
            projectName: invitation.project.name,
            clientName: projectWithClient.client.fullName,
            contractorName: invitation.contractor.legalName,
            invitationUrl,
            expiresAt: expiresAtFormatted,
          }),
          to: recipientEmail,
        }
      );
    }

    return toPublicInvitation(invitation);
  },

  async resolveByToken(rawToken: string): Promise<InvitationResolution> {
    const tokenHash = hashInvitationToken(rawToken);
    const invitation = await findByTokenHash(tokenHash);

    if (!invitation) {
      return {
        invitation: null as any,
        canAccept: false,
        canReject: false,
        isExpired: false,
        isInvalid: true,
        hasAccount: false,
        userRole: null,
      };
    }

    if (invitation.status !== "PENDING") {
      return {
        invitation: toPublicInvitation(invitation),
        canAccept: false,
        canReject: false,
        isExpired: false,
        isInvalid: false,
        hasAccount: false,
        userRole: null,
      };
    }

    if (isInvitationExpired(invitation.expiresAt)) {
      await markInvitationAsExpired(invitation.id);
      return {
        invitation: toPublicInvitation(invitation),
        canAccept: false,
        canReject: false,
        isExpired: true,
        isInvalid: false,
        hasAccount: false,
        userRole: null,
      };
    }

    const linkedUser = await userRepository.findByEmail(invitation.email);
    const hasAccount = Boolean(linkedUser);

    return {
      invitation: toPublicInvitation(invitation),
      canAccept: true,
      canReject: true,
      isExpired: false,
      isInvalid: false,
      hasAccount,
      userRole: linkedUser?.role ?? null,
    };
  },

  async accept(rawToken: string, actingUserId?: string): Promise<{ invitation: PublicProjectInvitation; needsAccount: boolean }> {
    const tokenHash = hashInvitationToken(rawToken);

    const invitation = await findByTokenHash(tokenHash);
    assertInvitationFound(invitation);

    if (actingUserId) {
      const user = await userRepository.findById(actingUserId);
      if (!user || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new HttpError(403, "you are not authorized to accept this invitation");
      }
    }

    if (invitation.status !== "PENDING") {
      throw new HttpError(400, "invitation is no longer pending");
    }

    if (isInvitationExpired(invitation.expiresAt)) {
      await markInvitationAsExpired(invitation.id);
      throw new HttpError(400, "invitation has expired");
    }

    const linkedUser = await userRepository.findByEmail(invitation.email);
    const needsAccount = !linkedUser;

    if (!needsAccount) {
      const accepted = await prisma.$transaction(async (tx) => {
        const current = await tx.projectInvitation.findUnique({
          where: { id: invitation.id },
          include: {
            project: { select: { id: true, name: true } },
            contractor: {
              select: {
                id: true,
                legalName: true,
                crbRegistrationNumber: true,
                user: { select: { id: true, email: true, fullName: true } },
              },
            },
            invitedBy: { select: { id: true, fullName: true } },
          },
        });

        if (!current || current.status !== "PENDING") {
          throw new HttpError(400, "invitation is no longer pending");
        }

        if (isInvitationExpired(current.expiresAt)) {
          await tx.projectInvitation.updateMany({
            where: { id: current.id, status: "PENDING" },
            data: { status: "EXPIRED" },
          });
          throw new HttpError(400, "invitation has expired");
        }

        const updateResult = await tx.projectInvitation.updateMany({
          where: {
            id: current.id,
            status: "PENDING",
            expiresAt: { gt: new Date() },
          },
          data: { status: "ACCEPTED", acceptedAt: new Date() },
        });

        if (updateResult.count !== 1) {
          throw new HttpError(400, "invitation is no longer pending");
        }

        const projectForAssignment = await tx.project.findUnique({
          where: { id: current.projectId },
          select: { id: true, contractorId: true },
        });

        if (!projectForAssignment) {
          throw new HttpError(404, "project not found");
        }

        if (projectForAssignment.contractorId !== current.contractorId) {
          throw new ApiError(409, "PROJECT_ASSIGNMENT_CONFLICT", "project already assigned to a different contractor");
        }

        const projectAssignmentUpdate = await tx.project.updateMany({
          where: {
            id: current.projectId,
            contractorId: projectForAssignment.contractorId,
          },
          data: { contractorId: current.contractorId },
        });

        if (projectAssignmentUpdate.count !== 1) {
          throw new ApiError(409, "PROJECT_ASSIGNMENT_CONFLICT", "project already assigned to a different contractor");
        }

        const updated = await tx.projectInvitation.findUnique({
          where: { id: current.id },
          include: {
            project: { select: { id: true, name: true } },
            contractor: {
              select: {
                id: true,
                legalName: true,
                crbRegistrationNumber: true,
                user: { select: { id: true, email: true, fullName: true } },
              },
            },
            invitedBy: { select: { id: true, fullName: true } },
          },
        });

        if (!updated) {
          throw new HttpError(400, "invitation is no longer pending");
        }

        return updated;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

      await this._sendAcceptanceNotifications(invitation, linkedUser);

      return {
        invitation: toPublicInvitation(accepted),
        needsAccount,
      };
    }

    return {
      invitation: toPublicInvitation(invitation),
      needsAccount,
    };
  },

  async reject(rawToken: string): Promise<PublicProjectInvitation> {
    const tokenHash = hashInvitationToken(rawToken);
    const invitation = await findByTokenHash(tokenHash);
    assertInvitationFound(invitation);

    const updated = await prisma.$transaction(async (tx) => {
      const current = await tx.projectInvitation.findUnique({
        where: { id: invitation.id },
        include: {
          project: { select: { id: true, name: true } },
          contractor: {
            select: {
              id: true,
              legalName: true,
              crbRegistrationNumber: true,
              user: { select: { id: true, email: true, fullName: true } },
            },
          },
          invitedBy: { select: { id: true, fullName: true } },
        },
      });

      if (!current || current.status !== "PENDING") {
        throw new HttpError(400, "invitation is no longer pending");
      }

      if (isInvitationExpired(current.expiresAt)) {
        await tx.projectInvitation.updateMany({
          where: { id: current.id, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
        throw new HttpError(400, "invitation has expired");
      }

      const updateResult = await tx.projectInvitation.updateMany({
        where: {
          id: current.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        data: { status: "REJECTED", rejectedAt: new Date() },
      });

      if (updateResult.count !== 1) {
        throw new HttpError(400, "invitation is no longer pending");
      }

      const updatedInvitation = await tx.projectInvitation.findUnique({
        where: { id: current.id },
        include: {
          project: { select: { id: true, name: true } },
          contractor: {
            select: {
              id: true,
              legalName: true,
              crbRegistrationNumber: true,
              user: { select: { id: true, email: true, fullName: true } },
            },
          },
          invitedBy: { select: { id: true, fullName: true } },
        },
      });

      if (!updatedInvitation) {
        throw new HttpError(400, "invitation is no longer pending");
      }

      return updatedInvitation;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    await this._sendRejectionNotifications(invitation);

    return toPublicInvitation(updated);
  },

  async createAccountFromInvitation(rawToken: string, password: string): Promise<{ token: string; user: { id: string; email: string; fullName: string; role: Role } }> {
    const tokenHash = hashInvitationToken(rawToken);
    const invitation = await findByTokenHash(tokenHash);
    assertInvitationFound(invitation);

    if (invitation.status !== "PENDING") {
      throw new HttpError(400, "invitation is no longer pending");
    }

    if (isInvitationExpired(invitation.expiresAt)) {
      await markInvitationAsExpired(invitation.id);
      throw new HttpError(400, "invitation has expired");
    }

    const passwordHash = await import("../utils/password").then((m) => m.hashPassword(password));

    const result = await prisma.$transaction(async (tx) => {
      const current = await tx.projectInvitation.findUnique({
        where: { id: invitation.id },
        include: { contractor: { select: { id: true, legalName: true } } },
      });

      if (!current || current.status !== "PENDING") {
        throw new HttpError(400, "invitation is no longer pending");
      }

      if (isInvitationExpired(current.expiresAt)) {
        await tx.projectInvitation.updateMany({
          where: { id: current.id, status: "PENDING" },
          data: { status: "EXPIRED" },
        });
        throw new HttpError(400, "invitation has expired");
      }

      const existingUser = await tx.user.findUnique({
        where: { email: invitation.email.toLowerCase() },
      });
      if (existingUser) {
        throw new ApiError(409, "CONFLICT", "an account with this email already exists");
      }

      const acceptedUpdate = await tx.projectInvitation.updateMany({
        where: {
          id: current.id,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        data: { status: "ACCEPTED", acceptedAt: new Date() },
      });

      if (acceptedUpdate.count !== 1) {
        throw new HttpError(400, "invitation is no longer pending");
      }

      const projectForAssignment = await tx.project.findUnique({
        where: { id: current.projectId },
        select: { id: true, contractorId: true },
      });

      if (!projectForAssignment) {
        throw new HttpError(404, "project not found");
      }

      if (projectForAssignment.contractorId !== current.contractorId) {
        throw new ApiError(409, "PROJECT_ASSIGNMENT_CONFLICT", "project already assigned to a different contractor");
      }

      const projectAssignmentUpdate = await tx.project.updateMany({
        where: {
          id: current.projectId,
          contractorId: projectForAssignment.contractorId,
        },
        data: { contractorId: current.contractorId },
      });

      if (projectAssignmentUpdate.count !== 1) {
        throw new ApiError(409, "PROJECT_ASSIGNMENT_CONFLICT", "project already assigned to a different contractor");
      }

      const user = await tx.user.create({
        data: {
          email: invitation.email.toLowerCase(),
          passwordHash,
          fullName: current.contractor.legalName,
          role: "CONTRACTOR",
        },
      });

      await tx.contractor.update({
        where: { id: current.contractorId },
        data: { userId: user.id },
      });

      return { user };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    const { signAccessToken } = await import("../utils/jwt");
    const token = signAccessToken({
      sub: result.user.id,
      email: result.user.email,
      role: result.user.role,
    });

    await this._sendAcceptanceNotifications(invitation, result.user);

    return {
      token,
      user: {
        id: result.user.id,
        email: result.user.email,
        fullName: result.user.fullName,
        role: result.user.role,
      },
    };
  },

  async resend(input: { invitationId: string; invitedByUserId: string }): Promise<PublicProjectInvitation> {
    const existing = await findById(input.invitationId);
    if (!existing) {
      throw new HttpError(404, "invitation not found");
    }

    if (existing.status !== "PENDING") {
      throw new HttpError(400, "only pending invitations can be resent");
    }

    if (!isInvitationExpired(existing.expiresAt)) {
      await markInvitationAsCancelled(existing.id);
    }

    const rawToken = generateInvitationToken();
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = calculateInvitationExpiry();

    const invitation = await createInvitation({
      projectId: existing.projectId,
      contractorId: existing.contractorId,
      email: existing.email,
      invitedByUserId: input.invitedByUserId,
      tokenHash,
      expiresAt,
    });

    return toPublicInvitation(invitation);
  },

  async listForProject(projectId: string): Promise<PublicProjectInvitation[]> {
    const invitations = await findProjectInvitations(projectId);
    return invitations.map(toPublicInvitation);
  },

  async _sendAcceptanceNotifications(
    invitation: NonNullable<Awaited<ReturnType<typeof findByTokenHash>>>,
    acceptedUser: { id: string; email: string; fullName: string; role: Role },
  ) {
    const project = await prisma.project.findUnique({
      where: { id: invitation.projectId },
      include: { client: { select: { id: true, email: true, fullName: true } } },
    });

    if (!project?.client) {
      return;
    }

    await notificationService.create({
      recipientUserId: project.client.id,
      type: "INVITATION_ACCEPTED",
      title: "Contractor Invitation Accepted",
      message: `${invitation.contractor.legalName} has accepted the invitation to ${invitation.project.name}.`,
      projectId: invitation.projectId,
    });

    const projectUrl = `${process.env.FRONTEND_URL ?? "http://localhost:5173"}/projects/${encodeURIComponent(invitation.projectId)}`;

    await sendNotificationEmail(
      {
        ...emailTemplates.invitationAccepted({
          recipientName: project.client.fullName,
          contractorName: invitation.contractor.legalName,
          projectName: invitation.project.name,
          projectUrl,
        }),
        to: project.client.email,
      }
    );
  },

  async _sendRejectionNotifications(
    invitation: NonNullable<Awaited<ReturnType<typeof findByTokenHash>>>,
  ) {
    const project = await prisma.project.findUnique({
      where: { id: invitation.projectId },
      include: { client: { select: { id: true, email: true, fullName: true } } },
    });

    if (!project?.client) {
      return;
    }

    await notificationService.create({
      recipientUserId: project.client.id,
      type: "INVITATION_REJECTED",
      title: "Contractor Invitation Rejected",
      message: `${invitation.contractor.legalName} has rejected the invitation to ${invitation.project.name}.`,
      projectId: invitation.projectId,
    });

    const projectUrl = `${process.env.FRONTEND_URL ?? "http://localhost:5173"}/projects/${encodeURIComponent(invitation.projectId)}`;

    await sendNotificationEmail(
      {
        ...emailTemplates.invitationRejected({
          recipientName: project.client.fullName,
          contractorName: invitation.contractor.legalName,
          projectName: invitation.project.name,
          projectUrl,
        }),
        to: project.client.email,
      }
    );
  },
};
