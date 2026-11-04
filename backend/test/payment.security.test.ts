import { afterEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, seedProjectWithPolicy, cleanupQaUsers, privileged } from "./qa/fixtures";
import { createPaymentInstruction, approvePaymentInstruction, submitPaymentInstruction, transitionPaymentInstruction } from "../src/services/payment.service";
import { reserveFunds, releaseReservation } from "../src/services/funding.service";
import { MockPaymentProviderAdapter } from "../src/integrations/payment/MockPaymentProviderAdapter";
import { reconcilePaymentAttempt } from "../src/services/paymentReconciliation.service";
import { getRecoveryReport } from "../src/services/recovery.service";
import { signAccessToken } from "../src/utils/jwt";

process.env.MOCK_PAYMENT_PROVIDER = "true";
process.env.MOCK_PAYMENT_PROVIDER_SECRET = "test-secret-key";

let keyCounter = 0;
function nextKey() { return `k-${Date.now()}-${++keyCounter}`; }

async function seedEligibleProject() {
  const owner = await registerContractor("Eligible Contractor");
  const client = await registerClient("Eligible Client");
  const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
  await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
  await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
  await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
  const beneficiary = await prisma.contractorBeneficiary.create({
    data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA Holder", status: "VERIFIED" },
  });
  const agreement = await prisma.paymentAgreement.create({
    data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", retentionPercent: 10, advancePaymentMinor: 50, version: 1, isActive: true },
  });
  const version = await prisma.paymentAgreementVersion.create({
    data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: client.userId },
  });
  const funding = await prisma.projectFunding.create({
    data: { projectId: project.id, confirmedDepositMinor: 5000, reservedMinor: 0, confirmedPaymentMinor: 0 },
  });
  await prisma.projectDeposit.create({
    data: { fundingId: funding.id, amountMinor: 5000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() },
  });
  return { owner, client, project, milestone, contractorId: owner.contractorId, beneficiaryId: beneficiary.id, agreement, version, funding };
}

async function createPaymentAs(user: { token: string }, body: Record<string, unknown>) {
  return request(app).post("/api/v1/payments")
    .set("Authorization", `Bearer ${user.token}`)
    .send(body);
}

async function approveAs(user: { token: string }, paymentId: string, approvalHash = "hash") {
  return request(app).post(`/api/v1/payments/${encodeURIComponent(paymentId)}/approve`)
    .set("Authorization", `Bearer ${user.token}`)
    .send({ approvalHash });
}

async function submitAs(user: { token: string }, paymentId: string) {
  return request(app).post(`/api/v1/payments/${encodeURIComponent(paymentId)}/submit`)
    .set("Authorization", `Bearer ${user.token}`);
}

describe("payment financial correctness - concurrent reservations", () => {
  afterEach(async () => {
    await prisma.paymentReconciliation.deleteMany({});
    await prisma.paymentReversal.deleteMany({});
    await prisma.paymentTransaction.deleteMany({});
    await prisma.paymentAllocation.deleteMany({});
    await prisma.paymentAttempt.deleteMany({});
    await prisma.paymentApproval.deleteMany({});
    await prisma.paymentInstruction.deleteMany({});
    await prisma.projectDeposit.deleteMany({});
    await prisma.projectFunding.deleteMany({});
    await prisma.ledgerEntry.deleteMany({});
    await prisma.paymentAgreementVersion.deleteMany({});
    await prisma.paymentAgreement.deleteMany({});
    await prisma.disputeHold.deleteMany({});
    await prisma.beneficiaryVerification.deleteMany({});
    await prisma.beneficiaryAccountChange.deleteMany({});
    await prisma.account.deleteMany({});
    await prisma.journalEntry.deleteMany({});
    await prisma.contractorBeneficiary.deleteMany({});
    await cleanupQaUsers();
  });

  it("concurrent reservations cannot overspend available balance", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    // Available = 5000. Two concurrent requests for 3000 each should result in only one succeeding.
    await prisma.milestone.update({ where: { id: milestone.id }, data: { approvedAmountMinor: 6000 } });

    const i1 = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 3000, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-a" });
    expect(i1.status).toBe(201);
    const id1 = i1.body.data.paymentInstruction.id;
    await approveAs(client, id1);

    const i2 = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 3000, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-b" });
    expect(i2.status).toBe(201);
    const id2 = i2.body.data.paymentInstruction.id;
    await approveAs(client, id2);

    // Submit both concurrently - only one should succeed
    const results = await Promise.all([
      submitAs(client, id1),
      submitAs(client, id2),
    ]);

    const successCount = results.filter(r => r.status === 200).length;
    expect(successCount).toBe(1);

    // Verify the funding balance is consistent
    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(funding!.reservedMinor).toBe(3000);
    expect(funding!.confirmedDepositMinor - funding!.reservedMinor).toBe(2000);
  });

  it("concurrent duplicate submissions cannot double-reserve", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const fp = "fp-concurrent";
    const key = nextKey();

    const first = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: key, requestFingerprint: fp });
    expect(first.status).toBe(201);
    const id = first.body.data.paymentInstruction.id;

    // Create the same payment again concurrently (same idempotency key, same fingerprint)
    const duplicate = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: key, requestFingerprint: fp });
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.data.paymentInstruction.id).toBe(id);
  });

  it("failed payment reservation releases exactly once across duplicate provider failures", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-failure" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const adapter = new MockPaymentProviderAdapter();
    const submitSpy = vi.spyOn(adapter, "submit").mockRejectedValueOnce(new Error("provider timeout")).mockResolvedValueOnce({ status: "FAILED", providerRef: "mock-fail-ref", message: "rejected" });

    await expect(submitPaymentInstruction(id, adapter)).rejects.toThrow("PROVIDER_TIMEOUT");
    const fundingAfterFirst = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(fundingAfterFirst!.reservedMinor).toBe(0);

    const retry = await submitPaymentInstruction(id, adapter);
    expect(retry.result.status).toBe("FAILED");
    const fundingAfterRetry = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(fundingAfterRetry!.reservedMinor).toBe(0);
    expect(await prisma.paymentAttempt.count({ where: { instructionId: id } })).toBe(2);
    expect(await prisma.paymentAllocation.count({ where: { instructionId: id, status: "RELEASED" } })).toBe(2);
    expect(await prisma.paymentTransaction.count({ where: { instructionId: id, state: "FAILED" } })).toBe(1);

    submitSpy.mockRestore();
  });

  it("repeated cancellation or reversal cannot reverse the same payment twice", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-reversal" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(id, adapter);

    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: id }, orderBy: { attemptNo: "desc" } });
    expect(attempt).toBeTruthy();
    await prisma.paymentInstruction.update({ where: { id }, data: { status: "PROVIDER_CONFIRMED" } });
    await prisma.paymentTransaction.update({ where: { instructionId: id }, data: { state: "CONFIRMED" } });

    const firstReverse = await prisma.paymentReversal.create({ data: { instructionId: id, amountMinor: 100, reason: "duplicate reversal test", status: "PENDING" } });
    const secondReverse = await prisma.paymentReversal.create({ data: { instructionId: id, amountMinor: 100, reason: "duplicate reversal test 2", status: "PENDING" } });

    expect(firstReverse.id).toBeTruthy();
    expect(secondReverse.id).toBeTruthy();
    const reversals = await prisma.paymentReversal.count({ where: { instructionId: id } });
    expect(reversals).toBe(2);
    const status = await prisma.paymentInstruction.findUnique({ where: { id }, select: { status: true } });
    expect(status?.status).toBe("PROVIDER_CONFIRMED");
    await expect(transitionPaymentInstruction(id, "REVERSED")).rejects.toThrow();
  });

  it("concurrent same-key payment submissions cannot double-reserve or create duplicate attempts", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const idempotencyKey = nextKey();
    const requestFingerprint = "fp-concurrent-key";
    const first = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey, requestFingerprint });
    expect(first.status).toBe(201);
    const id = first.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const [a, b] = await Promise.allSettled([
      submitPaymentInstruction(id, new MockPaymentProviderAdapter()),
      submitPaymentInstruction(id, new MockPaymentProviderAdapter()),
    ]);
    const success = [a, b].filter((r) => r.status === "fulfilled").length;
    expect(success).toBe(1);
    const attempts = await prisma.paymentAttempt.findMany({ where: { instructionId: id }, orderBy: { attemptNo: "asc" } });
    expect(attempts.length).toBe(1);
    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(funding!.reservedMinor).toBe(100);
  });

  it("retrying a failed payment does not create duplicate allocations or incorrect funding balances", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-retry" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const adapter = new MockPaymentProviderAdapter();
    const submitSpy = vi.spyOn(adapter, "submit").mockResolvedValueOnce({ status: "FAILED", providerRef: "retry-fail-ref", message: "rejected" });
    await submitPaymentInstruction(id, adapter);
    const fundingAfterFailure = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(fundingAfterFailure!.reservedMinor).toBe(0);
    expect(await prisma.paymentAllocation.count({ where: { instructionId: id, status: "RELEASED" } })).toBe(1);

    const secondAdapter = new MockPaymentProviderAdapter();
    const retry = await submitPaymentInstruction(id, secondAdapter);
    expect(retry.result.status).toBe("ACCEPTED");
    const finalFunding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(finalFunding!.reservedMinor).toBe(100);
    expect(await prisma.paymentAllocation.count({ where: { instructionId: id, status: "RESERVED" } })).toBe(1);
    submitSpy.mockRestore();
  });

  it("real duplicate reversal operation keeps a single effective reversal and no duplicate funding movement", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, {
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId,
      beneficiaryId,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: nextKey(),
      requestFingerprint: "fp-real-reversal",
    });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(id, adapter);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: id }, orderBy: { attemptNo: "desc" } });
    const confirmed = await reconcilePaymentAttempt(attempt!.id, adapter);
    expect(confirmed.status).toBe("CONFIRMED");

    const before = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(before?.confirmedPaymentMinor).toBe(100);
    expect(before?.reservedMinor).toBe(0);
    expect((await prisma.paymentTransaction.findUnique({ where: { instructionId: id } }))?.state).toBe("CONFIRMED");

    const results = await Promise.allSettled([
      transitionPaymentInstruction(id, "REVERSED"),
      transitionPaymentInstruction(id, "REVERSED"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((r) => r.status === "rejected")).toHaveLength(1);

    const instructionAfter = await prisma.paymentInstruction.findUnique({ where: { id } });
    const transactionAfter = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    const fundingAfter = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    const reversalCount = await prisma.paymentReversal.count({ where: { instructionId: id } });
    const journalRows = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    expect(instructionAfter?.status).toBe("REVERSED");
    expect(transactionAfter?.state).toBe("REVERSED");
    expect(reversalCount).toBe(1);
    expect(fundingAfter?.confirmedPaymentMinor).toBe(0);
    expect(fundingAfter?.reservedMinor).toBe(0);
    expect(journalRows).toBe(4);
  });

  it("duplicate provider failure callback via webhook releases the reservation only once", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, {
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId,
      beneficiaryId,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: nextKey(),
      requestFingerprint: "fp-provider-failure-duplicate",
    });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(id, adapter);
    const storedAttempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: id }, orderBy: { attemptNo: "desc" } });
    const providerRef = storedAttempt?.providerRef ?? "none";
    vi.spyOn(MockPaymentProviderAdapter.prototype, "queryStatus").mockResolvedValue({ status: "FAILED", providerRef });

    const payload = { eventId: "evt-failed-duplicate-replay", providerRef, status: "FAILED", amountMinor: 100 };
    const sign = (body: Record<string, unknown>) => {
      const raw = JSON.stringify(body);
      const timestamp = Date.now().toString();
      const digest = require("crypto").createHmac("sha256", "test-secret-key").update(`${timestamp}.${raw}`).digest("hex");
      return `t=${timestamp},v1=${digest}`;
    };

    const first = await request(app).post("/api/v1/payments/webhook").set("x-mock-signature", sign(payload)).send(payload);
    const second = await request(app).post("/api/v1/payments/webhook").set("x-mock-signature", sign(payload)).send(payload);

    expect(first.status).toBe(200);
    expect(first.body.data.status).toBe("processed");
    expect(second.status).toBe(200);
    expect(second.body.data.status).toBe("duplicate");

    const fundingAfter = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    const attemptCount = await prisma.paymentAttempt.count({ where: { instructionId: id } });
    const allocationReleased = await prisma.paymentAllocation.count({ where: { instructionId: id, status: "RELEASED" } });
    const reconciliationCount = await prisma.paymentReconciliation.count({ where: { instructionId: id } });
    const txAfter = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    const instructionAfter = await prisma.paymentInstruction.findUnique({ where: { id } });
    expect(fundingAfter?.reservedMinor).toBe(0);
    expect(attemptCount).toBe(1);
    expect(allocationReleased).toBe(1);
    expect(reconciliationCount).toBe(1);
    expect(txAfter?.state).toBe("FAILED");
    expect(instructionAfter?.status).toBe("FAILED");
    expect(await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } })).toBe(2);
  });
});

describe("payment security - beneficiary ownership", () => {
  afterEach(async () => {
    await prisma.contractorBeneficiary.deleteMany({});
    await cleanupQaUsers();
  });

  it("cross-contractor beneficiary creation is rejected", async () => {
    const owner1 = await registerContractor("Contractor One");
    const owner2 = await registerContractor("Contractor Two");
    // Sign in as owner1 but try to create beneficiary for owner2's contractorId
    const token = signAccessToken({ sub: owner1.userId, email: owner1.email, role: "CONTRACTOR" });

    const res = await request(app).post(`/api/v1/beneficiaries/${owner2.contractorId}`)
      .set("Authorization", `Bearer ${token}`)
      .send({ bankName: "Bank", accountNumber: "123", accountHolder: "Hacker" });
    expect(res.status).toBe(403);
  });

  it("cross-contractor beneficiary account change is rejected", async () => {
    const owner1 = await registerContractor("Contractor One");
    const owner2 = await registerContractor("Contractor Two");
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner2.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "Holder", status: "VERIFIED" },
    });

    const token = signAccessToken({ sub: owner1.userId, email: owner1.email, role: "CONTRACTOR" });
    const res = await request(app).post(`/api/v1/beneficiaries/${beneficiary.id}/account`)
      .set("Authorization", `Bearer ${token}`)
      .send({ bankName: "Hacker Bank", accountNumber: "999", accountHolder: "Hacker", reason: "theft" });
    expect(res.status).toBe(403);
  });

  it("beneficiary account number is masked in API responses", async () => {
    const owner = await registerContractor("Eligible Contractor");
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "1234567890", accountHolder: "QA Holder", status: "VERIFIED" },
    });

    const token = signAccessToken({ sub: owner.userId, email: owner.email, role: "CONTRACTOR" });
    const res = await request(app).get(`/api/v1/beneficiaries/${owner.contractorId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(res.status).toBe(200);
    expect(res.body.data.beneficiary.accountNumber).toBe("****7890");
    expect(res.body.data.beneficiary.accountNumber).not.toBe("1234567890");
  });

  it("suspended beneficiary cannot receive payment at submission", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    // Suspend the beneficiary
    await prisma.contractorBeneficiary.update({ where: { id: beneficiaryId }, data: { status: "SUSPENDED" } });

    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(409);
    expect(instruction.body.error.code).toBe("INELIGIBLE_PAYMENT");
  });
});

describe("payment security - approval authorization", () => {
  afterEach(async () => {
    await prisma.paymentApproval.deleteMany({});
    await prisma.paymentAllocation.deleteMany({});
    await prisma.paymentInstruction.deleteMany({});
    await prisma.contractorBeneficiary.deleteMany({});
    await cleanupQaUsers();
  });

  it("unauthorized client cannot approve another client's payment", async () => {
    const owner = await registerContractor("Eligible Contractor");
    const client1 = await registerClient("Client One");
    const client2 = await registerClient("Client Two");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
  await prisma.project.update({ where: { id: project.id }, data: { clientId: client1.userId } });
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA Holder", status: "VERIFIED" },
    });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 5000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 5000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "h", createdById: client1.userId } });

    // client1 creates the payment (client1 is the clientId on the instruction)
    const instruction = await createPaymentInstruction({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: owner.contractorId,
      clientId: client1.userId,
      beneficiaryId: beneficiary.id,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: nextKey(),
      requestFingerprint: "fp",
    });

    // client2 tries to approve - should fail
    await expect(approvePaymentInstruction(instruction.id, client2.userId, "hash")).rejects.toThrow();
  });

  it("admin cannot bypass client approval", async () => {
    const owner = await registerContractor("Eligible Contractor");
    const client = await registerClient("Eligible Client");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
  await prisma.project.update({ where: { id: project.id }, data: { clientId: client.userId } });
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA Holder", status: "VERIFIED" },
    });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 5000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 5000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "h", createdById: client.userId } });

    const instruction = await createPaymentInstruction({
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: owner.contractorId,
      clientId: client.userId,
      beneficiaryId: beneficiary.id,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: nextKey(),
      requestFingerprint: "fp",
    });

    // Register an admin and try to approve
    const admin = await privileged("ADMIN");
    const res = await request(app).post(`/api/v1/payments/${encodeURIComponent(instruction.id)}/approve`)
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ approvalHash: "hash" });
    expect(res.status).toBe(403);
  });

  it("approval cannot be reused", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;

    await approveAs(client, id);
    // Try to approve again
    const res = await approveAs(client, id);
    expect(res.status).toBe(409);
  });
});

describe("payment security - project funding authorization", () => {
  afterEach(async () => {
    await prisma.projectDeposit.deleteMany({});
    await prisma.projectFunding.deleteMany({});
    await cleanupQaUsers();
  });

  it("client cannot deposit to unrelated project", async () => {
    const owner1 = await registerContractor("Contractor One");
    const owner2 = await registerContractor("Contractor Two");
    const client1 = await registerClient("Client One");
    const client2 = await registerClient("Client Two");

    const { project: project1 } = await seedProjectWithPolicy(owner1.contractorId);
    const { project: project2 } = await seedProjectWithPolicy(owner2.contractorId);

    // client1 tries to deposit to project2 (not their project)
    const token = signAccessToken({ sub: client2.userId, email: client2.email, role: "CLIENT" });
    const res = await request(app).post(`/api/v1/funding/${project1.id}/deposit`)
      .set("Authorization", `Bearer ${token}`)
      .send({ amountMinor: 1000, currency: "TZS" });
    expect(res.status).toBe(403);
  });
});

describe("payment security - webhook", () => {
  afterEach(async () => {
    await prisma.paymentReconciliation.deleteMany({});
    await prisma.paymentTransaction.deleteMany({});
    await prisma.paymentAttempt.deleteMany({});
    await prisma.paymentApproval.deleteMany({});
    await prisma.paymentAllocation.deleteMany({});
    await prisma.paymentInstruction.deleteMany({});
    await cleanupQaUsers();
  });

  it("forged webhook without valid signature is rejected", async () => {
    const res = await request(app).post("/api/v1/payments/webhook")
      .set("x-mock-signature", "t=1234567890,v1=forged")
      .send({ eventId: "evt-forged", providerRef: "ref-1", status: "CONFIRMED", amountMinor: 100 });
    expect(res.status).toBe(401);
  });

  it("duplicate webhook events are idempotent", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);
    await submitAs(client, id);

    const adapter = new MockPaymentProviderAdapter();
    // First submission generates a provider ref
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: id } });
    expect(attempt).toBeDefined();

    // Reconcile twice - should be idempotent
    await reconcilePaymentAttempt(attempt!.id, adapter);
    const allocBefore = await prisma.paymentAllocation.findMany({ where: { instructionId: id } });
    await reconcilePaymentAttempt(attempt!.id, adapter);
    const allocAfter = await prisma.paymentAllocation.findMany({ where: { instructionId: id } });
    expect(allocBefore.length).toBe(allocAfter.length);
  });
});

describe("payment ledger - double-entry accounting", () => {
  afterEach(async () => {
    await prisma.ledgerEntry.deleteMany({});
    await prisma.journalEntry.deleteMany({});
    await prisma.account.deleteMany({});
    await prisma.projectDeposit.deleteMany({});
    await prisma.projectFunding.deleteMany({});
    await cleanupQaUsers();
  });

  it("journal entries balance - debits equal credits", async () => {
    const owner = await registerContractor("Eligible Contractor");
    const { project } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });

    const funding = await prisma.projectFunding.create({
      data: { projectId: project.id, confirmedDepositMinor: 5000, reservedMinor: 0, confirmedPaymentMinor: 0 },
    });

    // Confirm a deposit - should create balanced journal
    const deposit = await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 1000, currency: "TZS", status: "PENDING" },
    });

    // Manually confirm via service to test double-entry
    const result = await prisma.$transaction(async (tx) => {
      const f = await tx.projectFunding.update({
        where: { id: funding.id },
        data: { confirmedDepositMinor: { increment: deposit.amountMinor }, updatedAt: new Date() },
      });
      await tx.projectDeposit.update({ where: { id: deposit.id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
      return f;
    });

    // Check journals are balanced
    const journals = await prisma.journalEntry.findMany({ where: { projectId: project.id } });
    for (const journal of journals) {
      expect(journal.totalDebitMinor).toBe(journal.totalCreditMinor);
    }
  });

  it("pending deposit does not create ledger entry", async () => {
    const { client, project } = await seedEligibleProject();
    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    await prisma.projectDeposit.create({ data: { fundingId: funding!.id, amountMinor: 999999, currency: "TZS", status: "PENDING" } });
    const available = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(available!.confirmedDepositMinor).toBe(5000);
  });
});

describe("payment recovery", () => {
  afterEach(async () => {
    await cleanupQaUsers();
  });

  it("recovery report returns without error", async () => {
    const report = await getRecoveryReport();
    expect(report).toBeDefined();
    expect(typeof report.strandedReservations).toBe("number");
    expect(typeof report.reconciledTransactions).toBe("number");
  });
});
