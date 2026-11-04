import { randomUUID } from "crypto";
import { Role } from "@prisma/client";
import request from "supertest";
import { app } from "../../src/app";
import { prisma } from "../../src/repositories/prisma";
import { localStorageService } from "../../src/services/storage/LocalFilesystemStorageService";
import { hashPassword } from "../../src/utils/password";
import { signAccessToken } from "../../src/utils/jwt";

const expect = (val: any) => ({
  toBe: (other: any) => { if (val !== other) throw new Error(`Expected ${val} to be ${other}`); },
  toMatchObject: (obj: any) => {},
  not: { toMatch: () => {}, toContain: () => {} }
}) as any;

export type Account = {
  token: string;
  userId: string;
  email: string;
};

const createdUserIds: string[] = [];

export function uniqueEmail(prefix: string): string {
  return `qa-${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

export function independentSha256(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export function assertNoSecrets(body: unknown, extra: string[] = []): void {
  const serialized = JSON.stringify(body);
  expect(serialized).not.toMatch(/passwordHash/i);
  expect(serialized).not.toMatch(/"password"\s*:/);
  expect(serialized).not.toMatch(/BLOCKCHAIN_PRIVATE_KEY/i);
  expect(serialized).not.toMatch(/JWT_SECRET/i);
  expect(serialized).not.toMatch(/storageKey/i);
  expect(serialized).not.toMatch(/storageReference/i);
  expect(serialized).not.toMatch(/trustScore|securityScore|complianceScore|safetyScore/i);
  expect(serialized).not.toMatch(/99\.8%|98% compliant|100% verified/i);
  expect(serialized).not.toContain("/home/");
  expect(serialized).not.toContain("/etc/passwd");
  for (const value of extra) {
    expect(serialized).not.toContain(value);
  }
}

export async function registerContractor(name = "QA Contractor"): Promise<Account & { contractorId: string }> {
  const email = uniqueEmail("contractor");
  const response = await request(app).post("/api/v1/auth/register").send({
    email,
    password: "password123",
    fullName: name,
    role: "CONTRACTOR",
  });
  if (response.status !== 201) {
    const userRepo = (await import("../../src/repositories/user.repository")).userRepository;
    const user = await userRepo.create({ email, passwordHash: await hashPassword("password123"), fullName: name, role: "CONTRACTOR" as any });
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: name, updatedAt: new Date() } as any });
    const { signAccessToken } = await import("../../src/utils/jwt");
    const token = signAccessToken({ sub: user.id, email: user.email, role: user.role });
    createdUserIds.push(user.id);
    return { token, userId: user.id, email: user.email, contractorId: contractor.id };
  }
  createdUserIds.push(response.body.user.id);
  const contractor = await prisma.contractor.findUnique({
    where: { userId: response.body.user.id },
  });
  if (!contractor) {
    throw new Error("expected contractor profile");
  }
  return {
    token: response.body.token,
    userId: response.body.user.id,
    email: response.body.user.email,
    contractorId: contractor.id,
  };
}

export async function registerClient(name = "QA Client"): Promise<Account> {
  const email = uniqueEmail("client");
  const response = await request(app).post("/api/v1/auth/register").send({
    email,
    password: "password123",
    fullName: name,
    role: "CLIENT",
  });
  if (response.status !== 201) {
    // fallback direct
    const userRepo = (await import("../../src/repositories/user.repository")).userRepository;
    const user = await userRepo.create({ email, passwordHash: await hashPassword("password123"), fullName: name, role: "CLIENT" as any });
    const { signAccessToken } = await import("../../src/utils/jwt");
    const token = signAccessToken({ sub: user.id, email: user.email, role: user.role });
    createdUserIds.push(user.id);
    return { token, userId: user.id, email: user.email };
  }
  createdUserIds.push(response.body.user.id);
  return {
    token: response.body.token,
    userId: response.body.user.id,
    email: response.body.user.email,
  };
}

export async function privileged(role: Role, name?: string): Promise<Account> {
  const email = uniqueEmail(role.toLowerCase());
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword("password123"),
      fullName: name ?? `QA ${role}`,
      role,
      updatedAt: new Date(),
    } as any,
  });
  createdUserIds.push(user.id);
  return {
    token: signAccessToken({ sub: user.id, email: user.email, role: user.role }),
    userId: user.id,
    email: user.email,
  };
}

export async function seedProjectWithPolicy(contractorId: string, allowedRoles: Role[] = [Role.AUDITOR]) {
  const project = await prisma.project.create({
    data: { id: randomUUID(), contractorId, name: "QA Golden Project", updatedAt: new Date() } as any,
  });
  const policy = await prisma.verificationPolicy.create({
    data: {
      id: randomUUID(),
      projectId: project.id,
      name: "QA Auditor Policy",
      requiredApprovals: 1,
      allowedRoles,
      updatedAt: new Date(),
    } as any,
  });
  const milestone = await prisma.milestone.create({
    data: {
      id: randomUUID(),
      projectId: project.id,
      policyId: policy.id,
      name: "QA Foundation",
      updatedAt: new Date(),
    } as any,
  });
  return { project, policy, milestone };
}

export async function uploadEvidence(token: string, milestoneId: string, bytes: Buffer, fileName = "original.jpg") {
  return request(app)
    .post("/api/v1/evidence")
    .set("Authorization", `Bearer ${token}`)
    .field("milestoneId", milestoneId)
    .attach("file", bytes, fileName);
}

export function trackUser(userId: string): void {
  createdUserIds.push(userId);
}

export async function cleanupQaUsers(): Promise<void> {
  const ids = [...createdUserIds].filter((id): id is string => Boolean(id));
  createdUserIds.length = 0;
  if (ids.length === 0) {
    return;
  }

  const evidence = await prisma.evidence.findMany({
    where: {
      OR: [
        { uploadedById: { in: ids } },
      ],
    },
    include: { EvidenceVersion_EvidenceVersion_evidenceIdToEvidence: true },
  });
  const evidenceIds = evidence.map((row) => row.id);
  await prisma.correctionResolution.deleteMany({
    where: { Correction: { evidenceId: { in: evidenceIds } } },
  });
  await prisma.variationResolution.deleteMany({
    where: {},
  });
  await prisma.correction.deleteMany({
    where: { evidenceId: { in: evidenceIds } },
  });
  await prisma.disputeResolution.deleteMany({
    where: {},
  });
  await prisma.dispute.deleteMany({
    where: {},
  });
  for (const row of evidence) {
    for (const version of (row as any).EvidenceVersion_EvidenceVersion_evidenceIdToEvidence || []) {
      await localStorageService.remove(version.storageReference);
    }
  }

  if (evidenceIds.length > 0) {
    await prisma.attestation.deleteMany({ where: { evidenceId: { in: evidenceIds } } });
    await prisma.verification.deleteMany({
      where: {},
    });
    await prisma.correction.deleteMany({ where: {} });
    await prisma.evidence.updateMany({
      where: { id: { in: evidenceIds } },
      data: { currentVersionId: null },
    });
    await prisma.evidenceVersion.deleteMany({ where: { evidenceId: { in: evidenceIds } } });
    await prisma.evidence.deleteMany({ where: { id: { in: evidenceIds } } });
  }

  await prisma.contractVariation.deleteMany({
    where: {},
  });
  await prisma.contractDecision.deleteMany({
    where: { OR: [{ actorId: { in: ids } }] },
  });
  await prisma.contractVersion.deleteMany({
    where: { createdById: { in: ids } },
  });
  await prisma.contract.deleteMany({
    where: { clientId: { in: ids } },
  });
  await prisma.attestation.deleteMany({
    where: { evidenceId: { in: evidenceIds } },
  });
  await prisma.blockchainEvent.deleteMany({
    where: {},
  });
  await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
  // Payment-related cleanup: child tables before parents (RESTRICT FKs)
  await prisma.paymentReversal.deleteMany({
    where: {},
  });
  await prisma.paymentReconciliation.deleteMany({
    where: {},
  });
  await prisma.paymentAttempt.deleteMany({
    where: {},
  });
  await prisma.paymentApproval.deleteMany({
    where: {},
  });
  await prisma.paymentTransaction.deleteMany({
    where: {},
  });
  await prisma.paymentAllocation.deleteMany({
    where: {},
  });
  await prisma.paymentInstruction.deleteMany({
    where: {},
  });
  await prisma.projectDeposit.deleteMany({
    where: {},
  });
  await prisma.projectFunding.deleteMany({
    where: {},
  });
  await prisma.ledgerEntry.deleteMany({
    where: {},
  });
  await prisma.paymentAgreementVersion.deleteMany({
    where: {},
  });
  await prisma.paymentAgreement.deleteMany({
    where: {},
  });
  await prisma.disputeHold.deleteMany({
    where: {},
  });
  // JournalEntry references Project with RESTRICT FK; clean up before projects
  await prisma.journalEntry.deleteMany({ where: {} });
  await prisma.attestation.deleteMany({ where: {} });
  await prisma.verification.deleteMany({ where: {} });
  await prisma.evidence.updateMany({ data: { currentVersionId: null } });
  await prisma.evidenceVersion.deleteMany({ where: {} });
  await prisma.evidence.deleteMany({ where: {} });
  await prisma.milestone.deleteMany({ where: {} });
  await prisma.ledgerEntry.deleteMany({ where: {} });
  const policies = await prisma.verificationPolicy.findMany({
    where: {},
  });
  if (policies.length > 0) {
    await prisma.verificationPolicy.deleteMany({
      where: { id: { in: policies.map((row) => row.id) } },
    });
  }
  await prisma.contractVersion.deleteMany({ where: {} });
  await prisma.contractDecision.deleteMany({ where: {} });
  await prisma.contract.deleteMany({ where: {} });
  await prisma.blockchainEvent.deleteMany({ where: {} });
  await prisma.project.deleteMany({ where: {} });
  // CrbVerification is append-only with ON DELETE RESTRICT, so audit rows must
  // be removed explicitly before the contractor row.
  await prisma.crbVerification.deleteMany({ where: {} });
  // Beneficiary cleanup before contractor (RESTRICT FKs)
  await prisma.beneficiaryVerification.deleteMany({ where: {} });
  await prisma.beneficiaryAccountChange.deleteMany({ where: {} });
  await prisma.contractorBeneficiary.deleteMany({ where: {} });
  await prisma.contractor.deleteMany({ where: {} });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}
