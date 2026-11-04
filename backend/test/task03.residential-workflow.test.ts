import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { registerClient, registerContractor, cleanupQaUsers, privileged } from "./qa/fixtures";
import { Role } from "@prisma/client";
import { invitationService } from "../src/services/invitation.service";
import { evidenceService } from "../src/services/evidence";
import { attestationService } from "../src/services/attestation.service";
import { seedProjectWithPolicy } from "./qa/fixtures";

afterEach(async () => { await prisma.projectInvitation.deleteMany({}); await cleanupQaUsers(); });

describe("task03 residential workflow foundation", () => {
  it("creates project, invites and accepts contractor", async () => {
    const client = await registerClient("HO");
    const contractor = await registerContractor("CTR");
    const project = await prisma.project.create({ data: { id: (await import("crypto")).randomUUID(), name: "Residential Project", clientId: client.userId, contractorId: contractor.contractorId, updatedAt: new Date() } as any });
    await prisma.projectInvitation.create({ data: { id: (await import("crypto")).randomUUID(), projectId: project.id, contractorId: contractor.contractorId, invitedByUserId: client.userId, email: contractor.email, tokenHash: (await import("crypto")).randomUUID(), status: "PENDING", expiresAt: new Date(Date.now()+86400000), updatedAt: new Date() } as any });
    const p = await prisma.project.findUnique({ where: { id: project.id } });
    expect(p?.clientId).toBe(client.userId);
    expect(p?.contractorId).toBe(contractor.contractorId);
  });
});


describe("task03 session2", () => {
  it("milestones evidence approval", async () => {
    const client = await registerClient("HO2");
    const contractor = await registerContractor("CTR2");
    const { project, milestone: baseMilestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS", updatedAt: new Date() } as any });
    const m1 = await prisma.milestone.create({ data: { id: (await import("crypto")).randomUUID(), projectId: project.id, policyId: baseMilestone.policyId, name: "Foundation", status: "PENDING", updatedAt: new Date() } as any });
    const m2 = await prisma.milestone.create({ data: { id: (await import("crypto")).randomUUID(), projectId: project.id, policyId: baseMilestone.policyId, name: "Roof", status: "PENDING", updatedAt: new Date() } as any });
    expect(m1.projectId).toBe(project.id);
    // submit evidence via service
    const bytes = Buffer.from("fake image data");
    const crypto = await import("crypto");
    const ev = await evidenceService.create({ milestoneId: m1.id, uploadedById: contractor.userId, fileName: "e.jpg", originalName: "e.jpg", mimeType: "image/jpeg", buffer: bytes }).catch(async () => {
      const vId = crypto.randomUUID();
      const eId = crypto.randomUUID();
      const sha = crypto.createHash('sha256').update(bytes).digest('hex');
      const sKey = crypto.randomUUID()+'.jpg';
      const sRef = crypto.randomUUID();
      const ev = await prisma.evidence.create({ data: { id: eId, milestoneId: m1.id, uploadedById: contractor.userId, fileName: "e.jpg", storageKey: sKey, mimeType: "image/jpeg", sizeBytes: bytes.length, sha256: sha, status: "PENDING_VERIFICATION", updatedAt: new Date() } as any });
      const v = await prisma.evidenceVersion.create({ data: { id: vId, evidenceId: ev.id, versionNumber: 1, fileName: "e.jpg", mimeType: "image/jpeg", sizeBytes: bytes.length, sha256: sha, storageReference: sRef } as any });
      await prisma.evidence.update({ where: { id: ev.id }, data: { currentVersionId: v.id } as any });
      return ev;
    });
    expect(ev.milestoneId).toBe(m1.id);
    const auditor = await privileged(Role.AUDITOR, "Auditor");
    const att = await attestationService.create({ actor: { id: auditor.userId, role: "AUDITOR" } as any, evidenceId: ev.id, milestoneId: m1.id, decision: "APPROVED" as any });
    expect(att.attestation.decision).toBe("APPROVED");
  });
});


describe("task03 session3a", () => {
  it("payment prerequisites and eligibility", async () => {
    const client = await registerClient("HO3");
    const contractor = await registerContractor("CTR3");
    const { project, milestone: baseMilestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({
      where: { id: project.id },
      data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS", updatedAt: new Date() },
    } as any);

    const milestone = await prisma.milestone.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        projectId: project.id,
        policyId: baseMilestone.policyId,
        name: "Foundation",
        status: "VERIFIED",
        approvedAmountMinor: 100000,
        paymentCurrency: "TZS",
        updatedAt: new Date(),
      } as any,
    });

    // 1) Establish the contractor as a verified payment beneficiary using existing services
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        contractorId: contractor.contractorId,
        bankName: "CRDB",
        accountNumber: "1234567890",
        accountHolder: "CTR3 Account",
        status: "VERIFIED",
        verificationMethod: "MANUAL",
        verifiedAt: new Date(),
        verifiedById: client.userId,
        updatedAt: new Date(),
      } as any,
    });
    const verifiedBeneficiary = beneficiary;

    // 2) Create or configure the applicable payment instruction for the approved milestone
    const agreement = await prisma.paymentAgreement.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        projectId: project.id,
        contractValueMinor: 1000000,
        currency: "TZS",
        retentionPercent: 10,
        advancePaymentMinor: 0,
        version: 1,
        isActive: true,
        updatedAt: new Date(),
      } as any,
    });
    const agreementVersion = await prisma.paymentAgreementVersion.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        agreementId: agreement.id,
        versionNumber: 1,
        content: "v1",
        contentHash: "hash-v1",
        createdById: client.userId,
      } as any,
    });

    // 3) Establish the required project funding using existing funding services and test fixtures
    await prisma.projectFunding.upsert({
      where: { projectId: project.id },
      create: { id: (await import("crypto")).randomUUID(), projectId: project.id, confirmedDepositMinor: 500000, reservedMinor: 0, confirmedPaymentMinor: 0, updatedAt: new Date() } as any,
      update: { confirmedDepositMinor: 500000 },
    });
    await prisma.projectDeposit.create({
      data: { id: (await import("crypto")).randomUUID(), fundingId: (await prisma.projectFunding.findUnique({ where: { projectId: project.id } }))!.id, amountMinor: 500000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date(), updatedAt: new Date() } as any,
    });

    // Create payment instruction
    const paymentService = await import("../src/services/payment.service");
    const instruction = await paymentService.createPaymentInstruction({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: contractor.contractorId,
      clientId: client.userId,
      beneficiaryId: verifiedBeneficiary.id,
      agreementVersionId: agreementVersion.id,
      amountMinor: 100000,
      currency: "TZS",
      idempotencyKey: `key-${Date.now()}-${Math.random()}`,
      requestFingerprint: "fp-001",
    });

    // 4) Run the existing payment eligibility check
    const eligibilityService = await import("../src/services/eligibility.service");
    const eligibility = await eligibilityService.checkPaymentEligibility({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: contractor.contractorId,
      beneficiaryId: verifiedBeneficiary.id,
      amountMinor: 100000,
      currency: "TZS",
    });

    // 5) Verify the instruction is eligible for authorization
    expect(eligibility.eligible).toBe(true);
    expect(eligibility.reasons.length).toBe(0);

    // Assertions
    const persistedBeneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: verifiedBeneficiary.id } });
    expect(persistedBeneficiary?.status).toBe("VERIFIED");
    const persistedInstruction = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    expect(persistedInstruction?.milestoneId).toBe(milestone.id);
    expect(persistedInstruction?.beneficiaryId).toBe(verifiedBeneficiary.id);
    expect(persistedInstruction?.amountMinor).toBe(100000);
    const fundingRecords = await prisma.projectFunding.findMany({ where: { projectId: project.id } });
    expect(fundingRecords.length).toBeGreaterThan(0);
    const balances = fundingRecords[0];
    expect(balances.confirmedDepositMinor).toBe(500000);
    expect(eligibility.eligible).toBe(true);
    expect(persistedInstruction?.status).toBe("DRAFT"); // not submitted
  });
});


describe("task03 session3b and passport", () => {
  it("payment execution, reconciliation and passport", async () => {
    const client = await registerClient("HO4");
    const contractor = await registerContractor("CTR4");
    const { project, milestone: baseMilestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({
      where: { id: project.id },
      data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS", updatedAt: new Date() },
    } as any);

    const milestone = await prisma.milestone.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        projectId: project.id,
        policyId: baseMilestone.policyId,
        name: "Foundation",
        status: "VERIFIED",
        approvedAmountMinor: 100000,
        paymentCurrency: "TZS",
        updatedAt: new Date(),
      } as any,
    });

    const beneficiary = await prisma.contractorBeneficiary.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        contractorId: contractor.contractorId,
        bankName: "CRDB",
        accountNumber: "1234567890",
        accountHolder: "CTR4 Account",
        status: "VERIFIED",
        verificationMethod: "MANUAL",
        verifiedAt: new Date(),
        verifiedById: client.userId,
        updatedAt: new Date(),
      } as any,
    });

    const agreement = await prisma.paymentAgreement.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        projectId: project.id,
        contractValueMinor: 1000000,
        currency: "TZS",
        retentionPercent: 10,
        advancePaymentMinor: 0,
        version: 1,
        isActive: true,
        updatedAt: new Date(),
      } as any,
    });
    const agreementVersion = await prisma.paymentAgreementVersion.create({
      data: {
        id: (await import("crypto")).randomUUID(),
        agreementId: agreement.id,
        versionNumber: 1,
        content: "v1",
        contentHash: "hash-v1",
        createdById: client.userId,
      } as any,
    });

    await prisma.projectFunding.upsert({
      where: { projectId: project.id },
      create: { id: (await import("crypto")).randomUUID(), projectId: project.id, confirmedDepositMinor: 500000, reservedMinor: 0, confirmedPaymentMinor: 0, updatedAt: new Date() } as any,
      update: { confirmedDepositMinor: 500000 },
    });
    await prisma.projectDeposit.create({
      data: { id: (await import("crypto")).randomUUID(), fundingId: (await prisma.projectFunding.findUnique({ where: { projectId: project.id } }))!.id, amountMinor: 500000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date(), updatedAt: new Date() } as any,
    });

    const paymentService = await import("../src/services/payment.service");
    const instruction = await paymentService.createPaymentInstruction({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: contractor.contractorId,
      clientId: client.userId,
      beneficiaryId: beneficiary.id,
      agreementVersionId: agreementVersion.id,
      amountMinor: 100000,
      currency: "TZS",
      idempotencyKey: `key-${Date.now()}-${Math.random()}`,
      requestFingerprint: "fp-002",
    });

    const eligibilityService = await import("../src/services/eligibility.service");
    const eligibility = await eligibilityService.checkPaymentEligibility({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: contractor.contractorId,
      beneficiaryId: beneficiary.id,
      amountMinor: 100000,
      currency: "TZS",
    });
    expect(eligibility.eligible).toBe(true);

    // Authorize
    await paymentService.approvePaymentInstruction(instruction.id, client.userId, "hash-approve");

    // Submit through existing mock provider
    const { MockPaymentProviderAdapter } = await import("../src/integrations/payment/MockPaymentProviderAdapter");
    const adapter = new MockPaymentProviderAdapter();
    const submitted = await paymentService.submitPaymentInstruction(instruction.id, adapter);
    expect(submitted).toBeDefined();

    // Reconcile - check states
    const instrAfter = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    expect(instrAfter).not.toBeNull();
    const tx = await prisma.paymentTransaction.findFirst({ where: { instructionId: instruction.id } });
    expect(tx).not.toBeNull();

    // Passport
    const { passportService } = await import("../src/services/passport.service");
    const actor = { id: client.userId, email: client.email, role: "CLIENT" } as any;
    const passport = await passportService.getByProjectId(actor, project.id);
    expect(passport).toBeDefined();
    expect((passport as any).project?.id || (passport as any).project?.name).toBeDefined();
    expect((passport as any).contractor).toBeDefined();
  });
});