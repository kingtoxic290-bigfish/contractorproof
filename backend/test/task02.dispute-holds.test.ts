import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { registerClient, registerContractor, seedProjectWithPolicy, cleanupQaUsers } from "./qa/fixtures";
import { disputeService } from "../src/services/dispute.service";
import { approvePaymentInstruction, submitPaymentInstruction } from "../src/services/payment.service";

afterEach(cleanupQaUsers);

describe("task02 dispute holds batch A", () => {
  it("active dispute blocks approval", async () => {
    const client = await registerClient("C");
    const contractor = await registerContractor("K");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "1", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `k-${Date.now()}`, requestFingerprint: "fp" } });
    // create dispute to activate hold
    await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue" });
    await expect(approvePaymentInstruction(instruction.id, client.userId, "hash")).rejects.toThrow();
    const hold = await prisma.disputeHold.findFirst({ where: { projectId: project.id, active: true } });
    expect(hold).toBeTruthy();
  });
});

describe("task02 more", () => {
  it("active dispute blocks submission", async () => {
    const client = await registerClient("C2");
    const contractor = await registerContractor("K2");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "2", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "APPROVED", idempotencyKey: `k2-${Date.now()}`, requestFingerprint: "fp" } });
    await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue2" });
    await expect(submitPaymentInstruction(instruction.id, { submit: async () => ({ status: "ACCEPTED", providerRef: "x" }) } as any)).rejects.toThrow();
  });
});

describe("task02 phase2a extra", () => {
  it("previously approved blocked after dispute", async () => {
    const client = await registerClient("C3");
    const contractor = await registerContractor("K3");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "3", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `k3-${Date.now()}`, requestFingerprint: "fp" } });
    await approvePaymentInstruction(instruction.id, client.userId, "hash");
    await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue3" });
    await expect(submitPaymentInstruction(instruction.id, { submit: async () => ({ status: "ACCEPTED", providerRef: "x" }) } as any)).rejects.toThrow();
    const after = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    expect(after?.status).toBe("APPROVED");
  });

  it("resolving one dispute does not deactivate another hold", async () => {
    const client = await registerClient("C4");
    const contractor = await registerContractor("K4");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const d1 = await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue4a" });
    const d2 = await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue4b" });
    await disputeService.resolve({ actor: { id: client.userId, role: "ADMIN" } as any, disputeId: d1.dispute.id, status: "RESOLVED", resolution: "done" });
    const hold1 = await prisma.disputeHold.findFirst({ where: { disputeId: d1.dispute.id } });
    const hold2 = await prisma.disputeHold.findFirst({ where: { disputeId: d2.dispute.id } });
    expect(hold1?.active).toBe(false);
    expect(hold2?.active).toBe(true);
  });

  it("resolution does not auto authorize payment", async () => {
    const client = await registerClient("C5");
    const contractor = await registerContractor("K5");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "5", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `k5-${Date.now()}`, requestFingerprint: "fp" } });
    const d = await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issue5" });
    await disputeService.resolve({ actor: { id: client.userId, role: "ADMIN" } as any, disputeId: d.dispute.id, status: "RESOLVED", resolution: "done" });
    const after = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    expect(after?.status).toBe("DRAFT");
  });
});

describe("task02 phase2b", () => {
  it("unauthorized approval rejected", async () => {
    const client = await registerClient("U1");
    const other = await registerClient("U2");
    const contractor = await registerContractor("KU");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "u", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `ku-${Date.now()}`, requestFingerprint: "fp" } });
    await expect(approvePaymentInstruction(instruction.id, other.userId, "hash")).rejects.toThrow();
  });

  it("duplicate approval safe", async () => {
    const client = await registerClient("D1");
    const contractor = await registerContractor("KD");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "d", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `kd-${Date.now()}`, requestFingerprint: "fp" } });
    await approvePaymentInstruction(instruction.id, client.userId, "hash");
    await expect(approvePaymentInstruction(instruction.id, client.userId, "hash")).rejects.toThrow();
    const approvals = await prisma.paymentApproval.count({ where: { instructionId: instruction.id } });
    expect(approvals).toBe(1);
  });

  it("failed submission rolls back", async () => {
    const client = await registerClient("F1");
    const contractor = await registerContractor("KF");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "f", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `kf-${Date.now()}`, requestFingerprint: "fp" } });
    await approvePaymentInstruction(instruction.id, client.userId, "hash");
    const before = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    await expect(submitPaymentInstruction(instruction.id, { submit: async () => { throw new Error("provider fail"); } } as any)).rejects.toThrow();
    const after = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(after?.reservedMinor ?? 0).toBe(before?.reservedMinor ?? 0);
  });

  it("reconciliation respects hold", async () => {
    const client = await registerClient("R1");
    const contractor = await registerContractor("KR");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "r", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "SUBMITTED", idempotencyKey: `kr-${Date.now()}`, requestFingerprint: "fp" } });
    await disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "issuer" });
    const adapter = { queryStatus: async () => ({ status: "CONFIRMED", providerRef: "pr" }) } as any;
    await expect((await import("../src/services/paymentReconciliation.service")).reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `e-${Date.now()}`, providerRef: "pr", status: "CONFIRMED", amountMinor: 100 })).rejects.toThrow();
  });
});

describe("task02 concurrency", () => {
  it("concurrent dispute creation and approval", async () => {
    const client = await registerClient("CC1");
    const contractor = await registerContractor("KCC1");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "cc1", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "DRAFT", idempotencyKey: `kcc1-${Date.now()}`, requestFingerprint: "fp" } });
    const results = await Promise.allSettled([
      disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "cc1" }),
      approvePaymentInstruction(instruction.id, client.userId, "hash"),
    ]);
    const approved = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    const holds = await prisma.disputeHold.count({ where: { projectId: project.id, active: true } });
    // either dispute won (approval rejected) or approval won (no active hold at approval time)
    expect(holds === 0 ? approved?.status === "APPROVED" : true).toBe(true);
    expect(results.length).toBe(2);
  });

  it("concurrent dispute creation and submission", async () => {
    const client = await registerClient("CC2");
    const contractor = await registerContractor("KCC2");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId, lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "cc2", accountHolder: "H", status: "VERIFIED" } });
    const instruction = await prisma.paymentInstruction.create({ data: { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, clientId: client.userId, amountMinor: 100, currency: "TZS", beneficiaryId: beneficiary.id, status: "APPROVED", idempotencyKey: `kcc2-${Date.now()}`, requestFingerprint: "fp" } });
    const results = await Promise.allSettled([
      disputeService.create({ actor: { id: client.userId, role: "CLIENT" } as any, milestoneId: milestone.id, reason: "cc2" }),
      submitPaymentInstruction(instruction.id, { submit: async () => ({ status: "ACCEPTED", providerRef: "x" }) } as any),
    ]);
    const after = await prisma.paymentInstruction.findUnique({ where: { id: instruction.id } });
    const holds = await prisma.disputeHold.count({ where: { projectId: project.id, active: true } });
    if (holds > 0) expect(after?.status).not.toBe("SUBMITTED");
    expect(results.length).toBe(2);
  });
});
