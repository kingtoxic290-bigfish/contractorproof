export type ProjectInvitationStatus = "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED" | "CANCELLED";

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
  invitation: PublicProjectInvitation | null;
  canAccept: boolean;
  canReject: boolean;
  isExpired: boolean;
  isInvalid: boolean;
  hasAccount: boolean;
  userRole: string | null;
};

export type AcceptInvitationResponse = {
  invitation: PublicProjectInvitation;
  needsAccount: boolean;
};

export type RejectInvitationResponse = {
  invitation: PublicProjectInvitation;
};

export type CreateAccountFromInvitationResponse = {
  token: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    role: string;
  };
};
