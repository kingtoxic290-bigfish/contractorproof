import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";
import { signAccessToken } from "../src/utils/jwt";
import { generateInvitationToken, hashInvitationToken, calculateInvitationExpiry } from "../src/utils/invitation";
import {
  createInvitation,
  findActivePendingByProjectAndContractor,
  findById,
  findByTokenHash,
  findProjectInvitations,
  markInvitationAsAccepted,
  markInvitationAsCancelled,
  markInvitationAsExpired,
  markInvitationAsRejected,
} from "../src/repositories/invitation.repository";

const createdUserIds: string[] = [];
const createdContractorIds: string[] = [];
const createdProjectIds: string[] = [];

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

async function cleanup(): Promise<void> {
  const projectIds = [...createdProjectIds];
  createdProjectIds.length = 0;

  if (projectIds.length > 0) {
    await prisma.projectInvitation.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.milestone.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }

  const contractorIds = [...createdContractorIds];
  createdContractorIds.length = 0;
  if (contractorIds.length > 0) {
    await prisma.projectInvitation.deleteMany({ where: { contractorId: { in: contractorIds } } });
    await prisma.contractor.deleteMany({ where: { id: { in: contractorIds } } });
  }

  const userIds = [...createdUserIds];
  createdUserIds.length = 0;
  if (userIds.length > 0) {
    await prisma.notification.deleteMany({ where: { recipientUserId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  }
}

async function createUser(role: "CONTRACTOR" | "CLIENT" | "ADMIN" = "CONTRACTOR") {
  const email = uniqueEmail(role.toLowerCase());
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword("password123"),
      fullName: `${role} User`,
      role,
    },
  });
  createdUserIds.push(user.id);
  return {
    id: user.id,
    email: user.email,
    token: signAccessToken({ sub: user.id, email: user.email, role: user.role }),
  };
}

async function createContractor(userId: string, legalName: string, crbRegistrationNumber?: string) {
  const resolvedCrb = crbRegistrationNumber ?? `CRB-${Date.now()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
  const contractor = await prisma.contractor.create({
    data: {
      userId,
      legalName,
      crbRegistrationNumber: resolvedCrb,
    },
  });
  createdContractorIds.push(contractor.id);
  return contractor;
}

async function createProject(clientId: string | null, contractorId: string, name = "Test Project") {
  const project = await prisma.project.create({
    data: {
      clientId,
      contractorId,
      name,
    },
  });
  createdProjectIds.push(project.id);
  return project;
}

async function createInvitationWithToken(projectId: string, contractorId: string, email: string, invitedByUserId: string) {
  const rawToken = generateInvitationToken();
  const tokenHash = hashInvitationToken(rawToken);
  const expiresAt = calculateInvitationExpiry();

  const invitation = await createInvitation({
    projectId,
    contractorId,
    email,
    invitedByUserId,
    tokenHash,
    expiresAt,
  });

  return { invitation, rawToken };
}

describe("invitations API", () => {
  afterEach(async () => {
    await cleanup();
  });

  describe("POST /api/v1/invitations/projects/:projectId/invitations", () => {
    it("authorized client can create invitation", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-001");
      const project = await createProject(client.id, contractor.id);

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${client.token}`)
        .send({ contractorId: contractor.id, email: contractorUser.email });

      expect(response.status).toBe(201);
      expect(response.body.data.invitation.projectId).toBe(project.id);
      expect(response.body.data.invitation.contractorId).toBe(contractor.id);
      expect(response.body.data.invitation.status).toBe("PENDING");
    });

    it("unauthorized role cannot create invitation", async () => {
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-002");
      const client = await createUser("CLIENT");
      const project = await createProject(client.id, contractor.id);

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${contractorUser.token}`)
        .send({ contractorId: contractor.id, email: contractorUser.email });

      expect(response.status).toBe(403);
    });

    it("cannot invite unknown contractor", async () => {
      const client = await createUser("CLIENT");
      const knownContractorUser = await createUser("CONTRACTOR");
      const knownContractor = await createContractor(knownContractorUser.id, "Known Contractor", "CRB-UNIQUE-003");
      const project = await createProject(client.id, knownContractor.id);

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${client.token}`)
        .send({ contractorId: "non-existent", email: "test@example.com" });

      expect(response.status).toBe(404);
    });

    it("cannot invite contractor already assigned", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-004");
      const project = await createProject(client.id, contractor.id);

      await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${client.token}`)
        .send({ contractorId: contractor.id, email: contractorUser.email });

      expect(response.status).toBe(409);
    });

    it("returns 401 for unauthenticated", async () => {
      const response = await request(app).post("/api/v1/invitations/projects/unknown/invitations");
      expect(response.status).toBe(401);
    });
  });

  describe("GET /api/v1/public/invitations/:token", () => {
    it("resolves valid token", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-005");
      const project = await createProject(client.id, contractor.id);

      const { invitation, rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app).get(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}`);

      expect(response.status).toBe(200);
      expect(response.body.data.invitation.id).toBe(invitation.id);
      expect(response.body.data.canAccept).toBe(true);
    });

    it("returns invalid for unknown token", async () => {
      const response = await request(app).get("/api/v1/public/invitations/unknown-token");
      expect(response.status).toBe(200);
      expect(response.body.data.isInvalid).toBe(true);
    });
  });

  describe("POST /api/v1/public/invitations/:token/accept", () => {
    it("accept changes status to ACCEPTED for existing account", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-006");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`)
        .set("Authorization", `Bearer ${contractorUser.token}`);

      expect(response.status).toBe(200);
      expect(response.body.data.invitation.status).toBe("ACCEPTED");
      expect(response.body.data.needsAccount).toBe(false);
    });

    it("accept creates account when none exists", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-007");
      const project = await createProject(client.id, contractor.id);
      const invitationEmail = `new-contractor-${Date.now()}@example.com`;

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, invitationEmail, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`);

      expect(response.status).toBe(200);
      expect(response.body.data.invitation.status).toBe("PENDING");
      expect(response.body.data.needsAccount).toBe(true);
    });

    it("token cannot be reused after accept", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`)
        .set("Authorization", `Bearer ${contractorUser.token}`);

      const secondResponse = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`)
        .set("Authorization", `Bearer ${contractorUser.token}`);

      expect(secondResponse.status).toBe(400);
    });
  });

  describe("POST /api/v1/public/invitations/:token/reject", () => {
    it("reject changes status to REJECTED", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/reject`);

      expect(response.status).toBe(200);
      expect(response.body.data.invitation.status).toBe("REJECTED");
    });

    it("rejected invitation does not create assignment", async () => {
      const client = await createUser("CLIENT");
      const existingContractorUser = await createUser("CONTRACTOR");
      const existingContractor = await createContractor(existingContractorUser.id, "Existing Contractor", "CRB-UNIQUE-010");
      const otherContractorUser = await createUser("CONTRACTOR");
      const otherContractor = await createContractor(otherContractorUser.id, "Other Contractor", "CRB-UNIQUE-011");
      const project = await createProject(client.id, existingContractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, otherContractor.id, otherContractorUser.email, client.id);

      await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/reject`);

      const updated = await prisma.project.findUnique({ where: { id: project.id } });
      expect(updated?.contractorId).toBe(existingContractor.id);
    });
  });

  describe("security", () => {
    it("wrong contractor/account cannot claim invitation", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-012");
      const otherUser = await createUser("CONTRACTOR");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`)
        .set("Authorization", `Bearer ${otherUser.token}`);

      expect(response.status).toBe(403);
    });
  });

  describe("notifications", () => {
    it("client receives acceptance notification", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-013");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`)
        .set("Authorization", `Bearer ${contractorUser.token}`);

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: client.id, type: "INVITATION_ACCEPTED" },
      });
      expect(notifications).toHaveLength(1);
    });

    it("client receives rejection notification", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor", "CRB-UNIQUE-014");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/reject`);

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: client.id, type: "INVITATION_REJECTED" },
      });
      expect(notifications).toHaveLength(1);
    });
  });
});
