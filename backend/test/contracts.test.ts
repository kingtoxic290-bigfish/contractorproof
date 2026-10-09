import { Role } from "@prisma/client";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { canonicalizeContractContent, hashContractContent } from "../src/repositories/sha256";
import { prisma } from "../src/repositories/prisma";
import { cleanupQaUsers, privileged, registerClient, registerContractor } from "./qa/fixtures";

async function createProject(client: { token: string }, contractorId: string, name = "Contract Project") {
  return request(app)
    .post("/api/v1/projects")
    .set("Authorization", `Bearer ${client.token}`)
    .send({ name, contractorId });
}

async function createContract(
  token: string,
  projectId: string,
  contractorId: string,
  overrides: Record<string, unknown> = {},
) {
  return request(app)
    .post("/api/v1/contracts")
    .set("Authorization", `Bearer ${token}`)
    .send({ projectId, contractorId, ...overrides });
}

describe("digital contract integrity", () => {
  it("canonicalizes and hashes content deterministically", () => {
    const content = "Contract Title\nClient: Acme\nContractor: BuildCo";
    const canonical = canonicalizeContractContent(content);
    expect(canonical).toBe("Contract Title\nClient: Acme\nContractor: BuildCo");
    expect(hashContractContent(content)).toBe("c8b3b6790ef012afeedbe0ff13d4b1bba631e16d5c0ee0220cba9e2c5af99d58");
    expect(hashContractContent(content)).toBe(hashContractContent(canonical));
    expect(hashContractContent(`${content}\n`)).not.toBe(hashContractContent(content));
  });
});

describe("digital contracts", () => {
  afterEach(cleanupQaUsers);

  it("creates a draft contract linked to its authenticated client, assigned contractor, and project", async () => {
    const client = await registerClient("Contract Owner");
    const contractor = await registerContractor("Contract Counterparty");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;

    const otherClient = await registerClient("Ignored Body Client");
    const response = await createContract(client.token, projectId, contractor.contractorId, {
      clientId: otherClient.userId,
    });

    expect(response.status).toBe(201);
    const contract = response.body.data.contract;
    expect(contract).toMatchObject({
      clientName: "Contract Owner",
      contractorId: contractor.contractorId,
      contractorName: "Contract Counterparty",
      projectId,
      projectName: "Contract Project",
      status: "DRAFT",
    });
    expect(contract).not.toHaveProperty("clientId");
    expect(contract.reference).toMatch(/^CP-[0-9A-F-]{36}$/);
    const persisted = await prisma.contract.findUnique({ where: { id: contract.id } });
    expect(persisted).toMatchObject({
      clientId: client.userId,
      contractorId: contractor.contractorId,
      projectId,
      status: "DRAFT",
    });
  });

  it("rejects missing projects and contractors unrelated to the project", async () => {
    const client = await registerClient("Validation Client");
    const contractor = await registerContractor("Assigned Contractor");
    const unrelatedContractor = await registerContractor("Unrelated Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;

    const missingProject = await createContract(client.token, "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", contractor.contractorId);
    expect(missingProject.status).toBe(404);

    const mismatchedContractor = await createContract(client.token, projectId, unrelatedContractor.contractorId);
    expect(mismatchedContractor.status).toBe(400);
    expect(mismatchedContractor.body.error.code).toBe("CONTRACTOR_PROJECT_MISMATCH");
  });

  it("prevents clients from creating or reading contracts for another client's project", async () => {
    const owner = await registerClient("Owning Client");
    const stranger = await registerClient("Unrelated Client");
    const contractor = await registerContractor("Shared Contractor");
    const projectResponse = await createProject(owner, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const created = await createContract(owner.token, projectId, contractor.contractorId);
    const contractId = created.body.data.contract.id as string;

    const attemptedCreate = await createContract(stranger.token, projectId, contractor.contractorId);
    expect(attemptedCreate.status).toBe(403);

    const detail = await request(app)
      .get(`/api/v1/contracts/${contractId}`)
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(detail.status).toBe(404);

    const list = await request(app)
      .get("/api/v1/contracts")
      .set("Authorization", `Bearer ${stranger.token}`);
    expect(list.body.data.contracts).toEqual([]);
  });

  it("allows only the assigned contractor to read its contract and denies contractor creation", async () => {
    const client = await registerClient("Contractor Read Client");
    const assigned = await registerContractor("Assigned Counterparty");
    const unrelated = await registerContractor("Unrelated Counterparty");
    const projectResponse = await createProject(client, assigned.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const created = await createContract(client.token, projectId, assigned.contractorId);
    const contractId = created.body.data.contract.id as string;

    expect((await createContract(assigned.token, projectId, assigned.contractorId)).status).toBe(403);
    const ownContract = await request(app)
      .get(`/api/v1/contracts/${contractId}`)
      .set("Authorization", `Bearer ${assigned.token}`);
    expect(ownContract.status).toBe(200);
    const ownList = await request(app).get("/api/v1/contracts").set("Authorization", `Bearer ${assigned.token}`);
    expect(ownList.body.data.contracts.map((item: { id: string }) => item.id)).toEqual([contractId]);

    const unrelatedDetail = await request(app)
      .get(`/api/v1/contracts/${contractId}`)
      .set("Authorization", `Bearer ${unrelated.token}`);
    expect(unrelatedDetail.status).toBe(404);
    const unrelatedList = await request(app).get("/api/v1/contracts").set("Authorization", `Bearer ${unrelated.token}`);
    expect(unrelatedList.body.data.contracts).toEqual([]);
  });

  it("allows ADMIN to create against an owned project and read all contracts", async () => {
    const client = await registerClient("Admin Managed Owner");
    const contractor = await registerContractor("Admin Managed Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const admin = await privileged(Role.ADMIN, "Contract Administrator");

    const created = await createContract(admin.token, projectId, contractor.contractorId);
    expect(created.status).toBe(201);
    const persisted = await prisma.contract.findUnique({ where: { id: created.body.data.contract.id } });
    expect(persisted?.clientId).toBe(client.userId);

    const list = await request(app).get("/api/v1/contracts").set("Authorization", `Bearer ${admin.token}`);
    expect(list.body.data.contracts.map((item: { id: string }) => item.id)).toContain(created.body.data.contract.id);
  });

  it("creates immutable contract versions with server-calculated hashes and ordered history", async () => {
    const client = await registerClient("Versioned Client");
    const contractor = await registerContractor("Versioned Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const contract = await createContract(client.token, projectId, contractor.contractorId);
    const contractId = contract.body.data.contract.id as string;

    const v1 = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Contract Title\nClient: Acme\nContractor: BuildCo" });
    expect(v1.status).toBe(201);
    expect(v1.body.data.version.versionNumber).toBe(1);
    expect(v1.body.data.version.contentHash).toBe(hashContractContent("Contract Title\nClient: Acme\nContractor: BuildCo"));

    const fakeHash = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({
        content: "Contract Title\nClient: Acme\nContractor: BuildCo",
        contentHash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      });
    expect(fakeHash.status).toBe(201);
    expect(fakeHash.body.data.version.contentHash).not.toBe("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");

    const v2 = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Contract Title\nClient: Acme\nContractor: BuildCo\nUpdated terms" });
    expect(v2.status).toBe(201);
    expect(v2.body.data.version.versionNumber).toBe(3);
    expect(v2.body.data.version.contentHash).toBe(hashContractContent("Contract Title\nClient: Acme\nContractor: BuildCo\nUpdated terms"));

    const list = await request(app)
      .get(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`);
    expect(list.status).toBe(200);
    expect(list.body.data.versions.map((item: { versionNumber: number }) => item.versionNumber)).toEqual([1, 2, 3]);

    const persisted = await prisma.contractVersion.findMany({ where: { contractId }, orderBy: { versionNumber: "asc" } });
    expect(persisted.map((item) => item.versionNumber)).toEqual([1, 2, 3]);
    expect(persisted[0]?.contentHash).toBe(hashContractContent("Contract Title\nClient: Acme\nContractor: BuildCo"));
    expect(persisted[1]?.contentHash).toBe(hashContractContent("Contract Title\nClient: Acme\nContractor: BuildCo"));
    expect(persisted[2]?.contentHash).toBe(hashContractContent("Contract Title\nClient: Acme\nContractor: BuildCo\nUpdated terms"));
  });

  it("allows contractors to read contract versions but denies unauthorized creation", async () => {
    const client = await registerClient("Read Client");
    const contractor = await registerContractor("Read Contractor");
    const otherContractor = await registerContractor("Other Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const contract = await createContract(client.token, projectId, contractor.contractorId);
    const contractId = contract.body.data.contract.id as string;

    const created = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ content: "Contract Title\nClient: Acme\nContractor: BuildCo" });
    expect(created.status).toBe(403);

    const firstVersion = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Contract Title\nClient: Acme\nContractor: BuildCo" });
    expect(firstVersion.status).toBe(201);

    const contractorView = await request(app)
      .get(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${contractor.token}`);
    expect(contractorView.status).toBe(200);
    expect(contractorView.body.data.versions[0].versionNumber).toBe(1);

    const otherView = await request(app)
      .get(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${otherContractor.token}`);
    expect(otherView.status).toBe(404);
  });

  it("requires both parties to approve the exact same version before execution", async () => {
    const client = await registerClient("Dual Approval Client");
    const contractor = await registerContractor("Dual Approval Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const contractResponse = await createContract(client.token, projectId, contractor.contractorId);
    const contractId = contractResponse.body.data.contract.id as string;

    const v1 = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Version One" });
    const v2 = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Version Two" });

    const clientApprove = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${v1.body.data.version.versionNumber}/decisions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ decision: "APPROVED" });
    expect(clientApprove.status).toBe(201);

    const contractorApprove = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${v2.body.data.version.versionNumber}/decisions`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ decision: "APPROVED" });
    expect(contractorApprove.status).toBe(201);

    const execution = await request(app)
      .post(`/api/v1/contracts/${contractId}/execute`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ versionId: v1.body.data.version.id });
    expect(execution.status).toBe(409);
    expect(execution.body.error.code).toBe("EXECUTION_BLOCKED");
  });

  it("rejects a contractor impersonation attempt and preserves rejection history", async () => {
    const client = await registerClient("Rejection Client");
    const contractor = await registerContractor("Rejection Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const contractResponse = await createContract(client.token, projectId, contractor.contractorId);
    const contractId = contractResponse.body.data.contract.id as string;

    const version = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Contract version for rejection" });
    const versionNumber = version.body.data.version.versionNumber;

    const clientDecision = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${versionNumber}/decisions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ decision: "APPROVED" });
    expect(clientDecision.status).toBe(201);

    const contractorDecision = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${versionNumber}/decisions`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ decision: "REJECTED" });
    expect(contractorDecision.status).toBe(201);

    const execute = await request(app)
      .post(`/api/v1/contracts/${contractId}/execute`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ versionId: version.body.data.version.id });
    expect(execute.status).toBe(409);

    const history = await request(app)
      .get(`/api/v1/contracts/${contractId}/versions/${versionNumber}/decisions`)
      .set("Authorization", `Bearer ${client.token}`);
    expect(history.status).toBe(200);
    expect(history.body.data.decisions.some((item: { decision: string }) => item.decision === "REJECTED")).toBe(true);
  });

  it("ignores spoofed actor IDs and rejected duplicates when deciding a version", async () => {
    const client = await registerClient("Spoof Client");
    const contractor = await registerContractor("Spoof Contractor");
    const projectResponse = await createProject(client, contractor.contractorId);
    const projectId = projectResponse.body.data.project.id as string;
    const contractResponse = await createContract(client.token, projectId, contractor.contractorId);
    const contractId = contractResponse.body.data.contract.id as string;

    const version = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ content: "Spoof proof version" });

    const first = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${version.body.data.version.versionNumber}/decisions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ decision: "APPROVED", actorId: contractor.userId });
    expect(first.status).toBe(201);

    const second = await request(app)
      .post(`/api/v1/contracts/${contractId}/versions/${version.body.data.version.versionNumber}/decisions`)
      .set("Authorization", `Bearer ${client.token}`)
      .send({ decision: "REJECTED" });
    expect(second.status).toBe(409);
  });
});
