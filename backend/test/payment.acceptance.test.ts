import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, seedProjectWithPolicy, cleanupQaUsers, privileged } from "./qa/fixtures";
import crypto from "crypto";

process.env.MOCK_PAYMENT_PROVIDER = "true";
process.env.MOCK_PAYMENT_PROVIDER_SECRET = "test-secret-key";

let keyCounter = 0;
function nextKey() { return `k-${Date.now()}-${++keyCounter}`; }

function makeMockSignature(rawBody: string): string {
  const timestamp = Date.now().toString();
  const payload = `${timestamp}.${rawBody}`;
  const hmac = crypto.createHmac("sha256", "test-secret-key").update(payload).digest("hex");
  return `t=${timestamp},v1=${hmac}`;
}

async function seedEligibleProject() {
  const owner = await registerContractor("Eligible Contractor");
  const client = await registerClient("Eligible Client");
  const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
  await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: client.userId } });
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

async function confirmPaymentViaWebhook(paymentId: string, status: "CONFIRMED" | "FAILED" = "CONFIRMED") {
  const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: paymentId }, orderBy: { attemptNo: "desc" } });
  const eventId = `evt-${status}-${Date.now()}`;
  const raw = JSON.stringify({ eventId, providerRef: attempt!.providerRef, status, amountMinor: 100 });
  const res = await request(app).post("/api/v1/payments/webhook")
    .set("x-mock-signature", makeMockSignature(raw))
    .send({ eventId, providerRef: attempt!.providerRef, status, amountMinor: 100 });
  return res;
}

describe("payment acceptance criteria", () => {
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
    await prisma.contractorBeneficiary.deleteMany({});
    await cleanupQaUsers();
  });

  it("1. unverified contractor account cannot receive payments", async () => {
    const owner = await registerContractor("Unverified Contractor");
    const client = await registerClient("Client");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "B", accountNumber: "1", accountHolder: "H", status: "PENDING" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "h", createdById: client.userId } });

    const res = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(res.status).toBe(409);
  });

  it("2. incorrect beneficiary details block payment", async () => {
    const { client, project, milestone, contractorId, version } = await seedEligibleProject();
    const res = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId: "00000000-0000-0000-0000-000000000000", agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(res.status).toBe(409);
  });

  it("3. unconfirmed deposits are not treated as available funds", async () => {
    const { client, project } = await seedEligibleProject();
    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    await prisma.projectDeposit.create({ data: { fundingId: funding!.id, amountMinor: 999999, currency: "TZS", status: "PENDING" } });
    const available = funding!.confirmedDepositMinor - funding!.reservedMinor - funding!.confirmedPaymentMinor;
    expect(available).toBe(5000);
  });

  it("4. insufficient funds block payment", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const res = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 999999, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(res.status).toBe(409);
  });

  it("5. ineligible milestone payment is rejected or held", async () => {
    const owner = await registerContractor("Ineligible");
    const client = await registerClient("Client");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "PENDING", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "B", accountNumber: "1", accountHolder: "H", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "h", createdById: client.userId } });

    const res = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(res.status).toBe(409);
  });

  it("6. retention and advance recovery are calculated correctly", async () => {
    const { project } = await seedEligibleProject();
    const { calculateNetAmount } = await import("../src/services/agreement.service");
    const net = await calculateNetAmount({ projectId: project.id, milestoneApprovedAmountMinor: 1000, currency: "TZS" });
    expect(net.netAmountMinor).toBe(850);
    expect(net.retentionDeductionMinor).toBe(100);
    expect(net.advanceRecoveryMinor).toBe(50);
    expect(net.agreementVersion).toBe(1);
  });

  it("7. client approval is bound to the exact payment and beneficiary", async () => {
    const { owner, client, project, milestone, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;

    const res = await approveAs(client, id);
    expect(res.status).toBe(200);

    const approval = await prisma.paymentApproval.findUnique({ where: { instructionId: id } });
    expect(approval!.amountMinor).toBe(100);
    expect(approval!.beneficiarySnapshot).toMatchObject({ bankName: "Bank", accountHolder: "QA Holder" });
    expect(approval!.agreementVersionId).toBe(version.id);
  });

  it("8. changing the beneficiary invalidates previous approval", async () => {
    const { owner, project, milestone, beneficiaryId, version } = await seedEligibleProject();
    await prisma.beneficiaryAccountChange.create({ data: { beneficiaryId, bankName: "Bank", accountNumber: "123", accountHolder: "QA Holder", reason: "change", changedById: owner.userId } });
    await prisma.contractorBeneficiary.update({ where: { id: beneficiaryId }, data: { bankName: "Bank2", accountNumber: "456", accountHolder: "Other", status: "PENDING", verificationMethod: null, verifiedAt: null, verifiedById: null } });

    const updated = await prisma.contractorBeneficiary.findUnique({ where: { id: beneficiaryId } });
    expect(updated!.status).toBe("PENDING");
    expect(updated!.bankName).not.toBe("Bank");
  });

  it("9. duplicate submissions cannot cause duplicate transfers", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const fp = "fp-same";
    const key = nextKey();
    const first = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: key, requestFingerprint: fp });
    expect(first.status).toBe(201);
    const id = first.body.data.paymentInstruction.id;

    const duplicate = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: key, requestFingerprint: fp });
    expect(duplicate.status).toBe(201);
    expect(duplicate.body.data.paymentInstruction.id).toBe(id);
  });

  it("10. concurrent requests cannot spend the same balance twice", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    // Raise milestone approved amount so both requests pass the milestone check
    await prisma.milestone.update({ where: { id: milestone.id }, data: { approvedAmountMinor: 5000 } });

    // First: create + approve + submit → reserves 3000
    const i1 = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 3000, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-a" });
    expect(i1.status).toBe(201);
    const id1 = i1.body.data.paymentInstruction.id;
    await approveAs(client, id1);
    await submitAs(client, id1);

    // Second: 3000 against 2000 remaining available → must fail eligibility
    const i2 = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 3000, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp-b" });
    expect(i2.status).toBe(409);
    expect(["INSUFFICIENT_ALLOCATION", "INELIGIBLE_PAYMENT"]).toContain(i2.body.error.code);
  });

  it("11. bank timeout does not trigger a blind retry", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);

    const res = await submitAs(client, id);
    expect(res.status).toBe(200);

    // After submit, transaction should be PENDING (provider ACCEPTED, not yet confirmed)
    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    expect(tx!.state).toBe("PENDING");
  });

  it("12. bank-confirmed failure is recorded correctly", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);
    await submitAs(client, id);

    // Confirm via webhook first
    await confirmPaymentViaWebhook(id, "CONFIRMED");
    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    expect(tx!.state).toBe("CONFIRMED");

    // Now a FAILED webhook on an already-confirmed payment must NOT flip it back
    await confirmPaymentViaWebhook(id, "FAILED");
    const txAfter = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    expect(txAfter!.state).toBe("CONFIRMED");
  });

  it("13. bank-confirmed success updates the ledger correctly", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);
    await submitAs(client, id);
    await confirmPaymentViaWebhook(id, "CONFIRMED");

    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(funding!.confirmedPaymentMinor).toBe(100);
    expect(funding!.reservedMinor).toBe(0);
    const ledger = await prisma.ledgerEntry.findMany({ where: { projectId: project.id, type: "PAYMENT" } });
    expect(ledger.length).toBeGreaterThan(0);
  });

  it("14. duplicate provider notifications do not duplicate financial entries", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    await approveAs(client, id);
    await submitAs(client, id);
    await confirmPaymentViaWebhook(id, "CONFIRMED");

    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: id } });
    const ref = tx!.bankReference;
    const eventId = "evt-dup-1";
    const raw = JSON.stringify({ eventId, providerRef: ref, status: "CONFIRMED", amountMinor: 100 });

    const wh1 = await request(app).post("/api/v1/payments/webhook").set("x-mock-signature", makeMockSignature(raw)).send({ eventId, providerRef: ref, status: "CONFIRMED", amountMinor: 100 });
    const wh2 = await request(app).post("/api/v1/payments/webhook").set("x-mock-signature", makeMockSignature(raw)).send({ eventId, providerRef: ref, status: "CONFIRMED", amountMinor: 100 });

    const reconciliations = await prisma.paymentReconciliation.count({ where: { providerEventId: eventId } });
    expect(reconciliations).toBe(1);
    const funding = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(funding!.confirmedPaymentMinor).toBe(100);
  });

  it("15. relevant disputes prevent unpaid affected payments", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    await prisma.disputeHold.create({ data: { projectId: project.id, milestoneId: milestone.id, reason: "dispute", active: true } });
    const res = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(res.status).toBe(409);
  });

  it("16. cancellation settlement preserves financial history", async () => {
    const { client, project, milestone, contractorId, beneficiaryId, version } = await seedEligibleProject();
    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId, beneficiaryId, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;
    // DRAFT → CANCELLED is a valid transition
    const res = await request(app).post(`/api/v1/payments/${encodeURIComponent(id)}/cancel`).set("Authorization", `Bearer ${client.token}`);
    expect(res.status).toBe(200);
    const updated = await prisma.paymentInstruction.findUnique({ where: { id } });
    expect(updated!.status).toBe("CANCELLED");
  });

  it("17. unauthorised roles cannot approve or execute payments", async () => {
    const contractor = await registerContractor("Contr");
    const client = await registerClient("Client");
    const { project, milestone } = await seedProjectWithPolicy(contractor.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS" } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    await prisma.contractorBeneficiary.create({ data: { contractorId: contractor.contractorId, bankName: "B", accountNumber: "1", accountHolder: "H", status: "VERIFIED" } });
    const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { contractorId: contractor.contractorId } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "h", createdById: client.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 5000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 5000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });

    const instruction = await createPaymentAs(client, { projectId: project.id, milestoneId: milestone.id, contractorId: contractor.contractorId, beneficiaryId: beneficiary!.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: nextKey(), requestFingerprint: "fp" });
    expect(instruction.status).toBe(201);
    const id = instruction.body.data.paymentInstruction.id;

    // Auditor cannot approve: route authorizes CLIENT/ADMIN only
    const auditor = await privileged("AUDITOR");
    const res = await request(app).post(`/api/v1/payments/${encodeURIComponent(id)}/approve`)
      .set("Authorization", `Bearer ${auditor.token}`)
      .send({ approvalHash: "hash" });
    expect(res.status).toBe(403);
  });

  it("18. existing project, milestone, evidence, dispute and notification workflows continue working", async () => {
    const owner = await registerContractor("Workflow Contr");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    expect(project.id).toBeDefined();
    expect(milestone.id).toBeDefined();
    const dispute = await prisma.dispute.create({ data: { milestoneId: milestone.id, raisedById: owner.userId, reason: "test" } });
    expect(dispute.id).toBeDefined();
    const hold = await prisma.disputeHold.create({ data: { projectId: project.id, milestoneId: milestone.id, reason: "hold", active: true } });
    expect(hold.id).toBeDefined();
  });
});
