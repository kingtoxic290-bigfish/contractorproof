import type { ProjectInvitationStatus, Role } from "@prisma/client";

export type CreateInvitationInput = {
  projectId: string;
  contractorId: string;
  email: string;
};

export type PublicProjectInvitation = {
  id: string;
  projectId: string;
  projectName: string;
  contractorId: string;
  contractorLegalName: string;
  contractorCrbRegistrationNumber: string | null;
  invitedByUserId: string;
  invitedByName: string;
  email: string;
  status: ProjectInvitationStatus;
  expiresAt: string;
  acceptedAt: string | null;
  rejectedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InvitationResolution = {
  invitation: PublicProjectInvitation;
  canAccept: boolean;
  canReject: boolean;
  isExpired: boolean;
  isInvalid: boolean;
  hasAccount: boolean;
  userRole: Role | null;
};

export type AcceptInvitationInput = {
  token: string;
};

export type RejectInvitationInput = {
  token: string;
};

export type CreateAccountFromInvitationInput = {
  token: string;
  password: string;
};

export type ResendInvitationInput = {
  invitationId: string;
};
