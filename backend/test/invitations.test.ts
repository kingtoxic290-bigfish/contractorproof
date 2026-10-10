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

    it("allows inviting a different contractor while the project remains pending assignment", async () => {
      const client = await createUser("CLIENT");
      const currentContractorUser = await createUser("CONTRACTOR");
      const currentContractor = await createContractor(currentContractorUser.id, "Current Contractor", "CRB-UNIQUE-004");
      const invitedContractorUser = await createUser("CONTRACTOR");
      const invitedContractor = await createContractor(invitedContractorUser.id, "Invited Contractor", "CRB-UNIQUE-004B");
      const project = await createProject(client.id, currentContractor.id);

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${client.token}`)
        .send({ contractorId: invitedContractor.id, email: invitedContractorUser.email });

      expect(response.status).toBe(201);
      expect(response.body.data.invitation.projectId).toBe(project.id);
      expect(response.body.data.invitation.contractorId).toBe(invitedContractor.id);
      expect(response.body.data.invitation.status).toBe("PENDING");
    });

    it("marks stale pending invitations expired before creating a new invite", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Stale Contractor", "CRB-UNIQUE-004C");
      const project = await createProject(client.id, contractor.id);

      await prisma.projectInvitation.create({
        data: {
          projectId: project.id,
          contractorId: contractor.id,
          invitedByUserId: client.id,
          email: contractorUser.email,
          tokenHash: hashInvitationToken("stale-token"),
          status: "PENDING",
          expiresAt: new Date(Date.now() - 60_000),
        },
      });

      const response = await request(app)
        .post(`/api/v1/invitations/projects/${project.id}/invitations`)
        .set("Authorization", `Bearer ${client.token}`)
        .send({ contractorId: contractor.id, email: contractorUser.email });

      expect(response.status).toBe(201);
      const stale = await prisma.projectInvitation.findMany({
        where: { projectId: project.id, contractorId: contractor.id },
        orderBy: { createdAt: "asc" },
      });
      expect(stale.some((row) => row.status === "EXPIRED")).toBe(true);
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

    it("rejects acceptance when a different contractor is already assigned to the project", async () => {
      const client = await createUser("CLIENT");
      const assignedContractorUser = await createUser("CONTRACTOR");
      const assignedContractor = await createContractor(assignedContractorUser.id, "Assigned Contractor", "CRB-UNIQUE-006A");
      const invitedContractorUser = await createUser("CONTRACTOR");
      const invitedContractor = await createContractor(invitedContractorUser.id, "Invited Contractor", "CRB-UNIQUE-006B");
      const project = await createProject(client.id, assignedContractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, invitedContractor.id, invitedContractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`);

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("PROJECT_ASSIGNMENT_CONFLICT");
    });

    it("does not allow a second contractor to accept after another contractor was assigned", async () => {
      const client = await createUser("CLIENT");
      const firstContractorUser = await createUser("CONTRACTOR");
      const firstContractor = await createContractor(firstContractorUser.id, "First Contractor", "CRB-UNIQUE-006C");
      const secondContractorUser = await createUser("CONTRACTOR");
      const secondContractor = await createContractor(secondContractorUser.id, "Second Contractor", "CRB-UNIQUE-006D");
      const project = await createProject(client.id, firstContractor.id);

      const firstInvitation = await createInvitationWithToken(project.id, firstContractor.id, firstContractorUser.email, client.id);
      const secondInvitation = await createInvitationWithToken(project.id, secondContractor.id, secondContractorUser.email, client.id);

      const firstAcceptance = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(firstInvitation.rawToken)}/accept`);

      expect(firstAcceptance.status).toBe(200);

      const secondAcceptance = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(secondInvitation.rawToken)}/accept`);

      expect(secondAcceptance.status).toBe(409);
      expect(secondAcceptance.body.error.code).toBe("PROJECT_ASSIGNMENT_CONFLICT");
    });

    it("accept succeeds when the project is already assigned to the invited contractor", async () => {
      // NOTE: the Project schema has a NOT NULL contractorId (every project is
      // created with a contractor), so there is no literal "unassigned" database
      // state. The equivalent happy path is: the project is bound to the same
      // contractor the invitation targets, so the atomic assignment predicate
      // matches and the acceptance binds them.
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Assigned Contractor", "CRB-UNIQUE-006E");
      const project = await createProject(client.id, contractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, contractor.id, contractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`);

      expect(response.status).toBe(200);
      expect(response.body.data.invitation.status).toBe("ACCEPTED");

      const updated = await prisma.project.findUnique({ where: { id: project.id } });
      expect(updated?.contractorId).toBe(contractor.id);
    });

    it("rejects acceptance when the project is assigned to a different contractor", async () => {
      const client = await createUser("CLIENT");
      const assignedContractorUser = await createUser("CONTRACTOR");
      const assignedContractor = await createContractor(assignedContractorUser.id, "Assigned Contractor", "CRB-UNIQUE-006F");
      const invitedContractorUser = await createUser("CONTRACTOR");
      const invitedContractor = await createContractor(invitedContractorUser.id, "Invited Contractor", "CRB-UNIQUE-006G");
      const project = await createProject(client.id, assignedContractor.id);

      const { rawToken } = await createInvitationWithToken(project.id, invitedContractor.id, invitedContractorUser.email, client.id);

      const response = await request(app)
        .post(`/api/v1/public/invitations/${encodeURIComponent(rawToken)}/accept`);

      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("PROJECT_ASSIGNMENT_CONFLICT");

      // The assignment must be untouched: the invited contractor never took over.
      const updated = await prisma.project.findUnique({ where: { id: project.id } });
      expect(updated?.contractorId).toBe(assignedContractor.id);
    });

    it("serializes two simultaneous acceptances for different contractors on one project", async () => {
      // Genuine concurrency test. The project starts assigned to contractor A, who
      // is also invited. Contractor B is invited to the same project. Both
      // acceptances are fired at the same time; only one can win the atomic
      // conditional update. The loser must receive PROJECT_ASSIGNMENT_CONFLICT
      // and the project must end up assigned to exactly one contractor.
      const client = await createUser("CLIENT");
      const firstContractorUser = await createUser("CONTRACTOR");
      const firstContractor = await createContractor(firstContractorUser.id, "First Contractor", "CRB-UNIQUE-006H");
      const secondContractorUser = await createUser("CONTRACTOR");
      const secondContractor = await createContractor(secondContractorUser.id, "Second Contractor", "CRB-UNIQUE-006I");
      const project = await createProject(client.id, firstContractor.id);

      const firstInvitation = await createInvitationWithToken(project.id, firstContractor.id, firstContractorUser.email, client.id);
      const secondInvitation = await createInvitationWithToken(project.id, secondContractor.id, secondContractorUser.email, client.id);

      const [firstAcceptance, secondAcceptance] = await Promise.all([
        request(app).post(`/api/v1/public/invitations/${encodeURIComponent(firstInvitation.rawToken)}/accept`),
        request(app).post(`/api/v1/public/invitations/${encodeURIComponent(secondInvitation.rawToken)}/accept`),
      ]);

      const statuses = [firstAcceptance.status, secondAcceptance.status].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);
      expect(
        [firstAcceptance, secondAcceptance].find((r) => r.status === 409)!.body.error.code,
      ).toBe("PROJECT_ASSIGNMENT_CONFLICT");

      // Exactly one contractor is assigned to the project after the race.
      const updated = await prisma.project.findUnique({ where: { id: project.id } });
      expect(updated?.contractorId).toBe(firstContractor.id);

      // Only the winning invitation is ACCEPTED; the losing one is still PENDING.
      const firstAfter = await prisma.projectInvitation.findUnique({ where: { id: firstInvitation.invitation.id } });
      const secondAfter = await prisma.projectInvitation.findUnique({ where: { id: secondInvitation.invitation.id } });
      expect(firstAfter?.status).toBe("ACCEPTED");
      expect(secondAfter?.status).toBe("PENDING");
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
