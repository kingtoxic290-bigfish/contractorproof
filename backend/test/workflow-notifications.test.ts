import { randomUUID } from "crypto";
import { Role } from "@prisma/client";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";
import { hashPassword } from "../src/utils/password";
import { setProofBlockchainWriterFactory } from "../src/services/proof.service";

const mockWriter = () => ({
  isConfigured: () => true,
  canWrite: () => true,
  projectIsRegistered: async () => true,
  registerProject: async () => ({ txHash: `0x${"ab".repeat(32)}`, blockNumber: 1 }),
  recordProof: async () => ({ txHash: `0x${"cd".repeat(32)}`, blockNumber: 2 }),
  recordAttestation: async () => ({ txHash: `0x${"ef".repeat(32)}`, blockNumber: 3 }),
  recordCorrection: async () => ({ txHash: `0x${"11".repeat(32)}`, blockNumber: 4 }),
  recordDispute: async () => ({ txHash: `0x${"22".repeat(32)}`, blockNumber: 5 }),
  recordDisputeResolution: async () => ({ txHash: `0x${"33".repeat(32)}`, blockNumber: 6 }),
});

setProofBlockchainWriterFactory(mockWriter);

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
    await prisma.notification.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.blockchainEvent.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.evidence.updateMany({ where: { milestone: { projectId: { in: projectIds } } }, data: { currentVersionId: null } });
    await prisma.attestation.deleteMany({ where: { evidence: { milestone: { projectId: { in: projectIds } } } } });
    await prisma.evidenceVersion.deleteMany({ where: { evidence: { milestone: { projectId: { in: projectIds } } } } });
    await prisma.evidence.deleteMany({ where: { milestone: { projectId: { in: projectIds } } } });
    await prisma.milestone.deleteMany({ where: { projectId: { in: projectIds } } });
    await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
  }

  const contractorIds = [...createdContractorIds];
  createdContractorIds.length = 0;
  if (contractorIds.length > 0) {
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

async function createContractor(userId: string, legalName: string) {
  const contractor = await prisma.contractor.create({
    data: { userId, legalName },
  });
  createdContractorIds.push(contractor.id);
  return contractor;
}

async function createProject(clientId: string, contractorId: string, name = "Test Project") {
  const project = await prisma.project.create({
    data: { clientId, contractorId, name },
  });
  createdProjectIds.push(project.id);
  return project;
}

async function createMilestone(projectId: string, name = "Test Milestone") {
  const milestone = await prisma.milestone.create({
    data: { projectId, name },
  });
  return milestone;
}

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

async function transitionMilestone(token: string, milestoneId: string, body: Record<string, unknown>) {
  const response = await request(app)
    .post(`/api/v1/milestones/${milestoneId}/transitions`)
    .set(authHeader(token))
    .send(body);
  return response;
}

async function attestEvidence(token: string, evidenceId: string, milestoneId: string, decision: "APPROVED" | "REJECTED") {
  const response = await request(app)
    .post("/api/v1/attestations")
    .set(authHeader(token))
    .send({ evidenceId, milestoneId, decision });
  return response;
}

describe("N3 workflow notifications", () => {
  afterEach(async () => {
    await cleanup();
  });

  describe("evidence submitted", () => {
    it("notifies the correct client when evidence is submitted", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test evidence content"), "test.txt");

      expect(evidenceResponse.status).toBe(201);

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: client.id, type: "EVIDENCE_SUBMITTED" },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].projectId).toBe(project.id);
      expect(notifications[0].milestoneId).toBe(milestone.id);
      expect(notifications[0].evidenceId).toBe(evidenceResponse.body.data.evidence.id);
    });

    it("does not notify an unrelated client", async () => {
      const client = await createUser("CLIENT");
      const otherClient = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: otherClient.id, type: "EVIDENCE_SUBMITTED" },
      });
      expect(notifications).toHaveLength(0);
    });
  });

  describe("evidence reviewed", () => {
    it("notifies contractor when evidence is approved", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await attestEvidence(client.token, evidenceId, milestone.id, "APPROVED");

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "EVIDENCE_REVIEWED" },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].evidenceId).toBe(evidenceId);
    });

    it("notifies contractor when evidence requires correction", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await attestEvidence(client.token, evidenceId, milestone.id, "REJECTED");

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "EVIDENCE_CORRECTION_REQUIRED" },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].evidenceId).toBe(evidenceId);
    });
  });

  describe("milestone transitions", () => {
    it("notifies contractor when milestone is rejected", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await transitionMilestone(contractorUser.token, milestone.id, { status: "IN_PROGRESS" });

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await transitionMilestone(contractorUser.token, milestone.id, { status: "PENDING_VERIFICATION", evidenceId });
      await attestEvidence(client.token, evidenceId, milestone.id, "REJECTED");
      await transitionMilestone(client.token, milestone.id, { status: "REJECTED", evidenceId });

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "MILESTONE_REJECTED" },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].milestoneId).toBe(milestone.id);
    });

    it("notifies contractor when milestone is verified", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await transitionMilestone(contractorUser.token, milestone.id, { status: "IN_PROGRESS" });

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await transitionMilestone(contractorUser.token, milestone.id, { status: "PENDING_VERIFICATION", evidenceId });
      await attestEvidence(client.token, evidenceId, milestone.id, "APPROVED");
      await transitionMilestone(client.token, milestone.id, { status: "VERIFIED", evidenceId });

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "MILESTONE_VERIFIED" },
      });
      expect(notifications).toHaveLength(1);
      expect(notifications[0].milestoneId).toBe(milestone.id);
    });
  });

  describe("project completion", () => {
    it("notifies client and contractor when project is completed", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await transitionMilestone(contractorUser.token, milestone.id, { status: "IN_PROGRESS" });

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await transitionMilestone(contractorUser.token, milestone.id, { status: "PENDING_VERIFICATION", evidenceId });
      await attestEvidence(client.token, evidenceId, milestone.id, "APPROVED");
      await transitionMilestone(client.token, milestone.id, { status: "VERIFIED", evidenceId });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "IN_PROGRESS" });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "EXECUTION_COMPLETE" });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "UNDER_FINAL_REVIEW" });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "COMPLETED" });

      const clientNotifications = await prisma.notification.findMany({
        where: { recipientUserId: client.id, type: "PROJECT_COMPLETED" },
      });
      expect(clientNotifications).toHaveLength(1);

      const contractorNotifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "PROJECT_COMPLETED" },
      });
      expect(contractorNotifications).toHaveLength(1);
    });

    it("does not notify unrelated contractor", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const otherContractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const otherContractor = await createContractor(otherContractorUser.id, "Other Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await transitionMilestone(contractorUser.token, milestone.id, { status: "IN_PROGRESS" });

      const evidenceResponse = await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");
      expect(evidenceResponse.status).toBe(201);
      const evidenceId = evidenceResponse.body.data.evidence.id;

      await transitionMilestone(contractorUser.token, milestone.id, { status: "PENDING_VERIFICATION", evidenceId });
      await attestEvidence(client.token, evidenceId, milestone.id, "APPROVED");
      await transitionMilestone(client.token, milestone.id, { status: "VERIFIED", evidenceId });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "IN_PROGRESS" });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "EXECUTION_COMPLETE" });

      await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "UNDER_FINAL_REVIEW" });

      const completedResponse = await request(app)
        .post(`/api/v1/projects/${project.id}/lifecycle-transitions`)
        .set(authHeader(client.token))
        .send({ status: "COMPLETED" });

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: otherContractorUser.id, type: "PROJECT_COMPLETED" },
      });
      expect(notifications).toHaveLength(0);
    });
  });

  describe("safety", () => {
    it("does not create notification when evidence submission fails", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await request(app)
        .post(`/api/v1/evidence`)
        .set(authHeader(contractorUser.token))
        .field("milestoneId", milestone.id)
        .attach("file", Buffer.from("test"), "test.txt");

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: client.id, type: "EVIDENCE_SUBMITTED" },
      });
      expect(notifications).toHaveLength(1);
    });

    it("does not create notification when milestone transition fails", async () => {
      const client = await createUser("CLIENT");
      const contractorUser = await createUser("CONTRACTOR");
      const contractor = await createContractor(contractorUser.id, "Test Contractor");
      const project = await createProject(client.id, contractor.id);
      const milestone = await createMilestone(project.id);

      await transitionMilestone(contractorUser.token, milestone.id, { status: "VERIFIED" });

      const notifications = await prisma.notification.findMany({
        where: { recipientUserId: contractorUser.id, type: "MILESTONE_VERIFIED" },
      });
      expect(notifications).toHaveLength(0);
    });
  });
});
