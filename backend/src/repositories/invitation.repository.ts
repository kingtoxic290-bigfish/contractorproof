import { prisma } from "./prisma";
import { hashInvitationToken, isInvitationExpired, calculateInvitationExpiry } from "../utils/invitation";
import { HttpError } from "../middleware/errorHandler";
import type { CreateInvitationInput } from "../types/invitations";
import type { ProjectInvitationStatus } from "@prisma/client";

export type ProjectInvitationWithRelations = {
  id: string;
  projectId: string;
  project: { id: string; name: string };
  contractorId: string;
  contractor: { 
    id: string; 
    legalName: string; 
    crbRegistrationNumber: string | null;
    user: { id: string; email: string; fullName: string } | null;
  };
  invitedByUserId: string;
  invitedBy: { id: string; fullName: string };
  email: string;
  tokenHash: string;
  status: ProjectInvitationStatus;
  expiresAt: Date;
  acceptedAt: Date | null;
  rejectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export async function createInvitation(input: CreateInvitationInput & { invitedByUserId: string; tokenHash: string; expiresAt: Date }): Promise<ProjectInvitationWithRelations> {
  const invitation = await prisma.projectInvitation.create({
    data: {
      projectId: input.projectId,
      contractorId: input.contractorId,
      invitedByUserId: input.invitedByUserId,
      email: input.email.trim().toLowerCase(),
      tokenHash: input.tokenHash,
      expiresAt: input.expiresAt,
    },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  });

  return invitation as ProjectInvitationWithRelations;
}

export async function findByTokenHash(tokenHash: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.findUnique({
    where: { tokenHash },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function findById(id: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function findActivePendingByProjectAndContractor(projectId: string, contractorId: string): Promise<ProjectInvitationWithRelations | null> {
  const now = new Date();
  const invitation = await prisma.projectInvitation.findFirst({
    where: {
      projectId,
      contractorId,
      status: "PENDING",
      expiresAt: { gt: now },
    },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return invitation as ProjectInvitationWithRelations | null;
}

export async function findProjectInvitations(projectId: string): Promise<ProjectInvitationWithRelations[]> {
  const result = await prisma.projectInvitation.findMany({
    where: { projectId },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return result as ProjectInvitationWithRelations[];
}

export async function markInvitationAsAccepted(id: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.update({
    where: { id },
    data: { status: "ACCEPTED", acceptedAt: new Date() },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function markInvitationAsRejected(id: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.update({
    where: { id },
    data: { status: "REJECTED", rejectedAt: new Date() },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function markInvitationAsExpired(id: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.update({
    where: { id },
    data: { status: "EXPIRED" },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function markInvitationAsCancelled(id: string): Promise<ProjectInvitationWithRelations | null> {
  return prisma.projectInvitation.update({
    where: { id },
    data: { status: "CANCELLED" },
    include: {
      project: { select: { id: true, name: true } },
      contractor: { 
        select: { 
          id: true, 
          legalName: true, 
          crbRegistrationNumber: true,
          user: { select: { id: true, email: true, fullName: true } }
        } 
      },
      invitedBy: { select: { id: true, fullName: true } },
    },
  }) as Promise<ProjectInvitationWithRelations | null>;
}

export async function cancelActivePendingForProjectAndContractor(projectId: string, contractorId: string, excludeId?: string): Promise<number> {
  const where: any = {
    projectId,
    contractorId,
    status: "PENDING",
  };
  if (excludeId) {
    where.id = { not: excludeId };
  }

  const result = await prisma.projectInvitation.updateMany({
    where,
    data: { status: "CANCELLED" },
  });

  return result.count;
}
