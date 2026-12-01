import { afterEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { createPaymentInstruction, approvePaymentInstruction, submitPaymentInstruction } from "../src/services/payment.service";
import { reconcilePaymentAttempt, reconcileByProviderEvent } from "../src/services/paymentReconciliation.service";
import { MockPaymentProviderAdapter } from "../src/integrations/payment/MockPaymentProviderAdapter";
import { registerContractor, seedProjectWithPolicy, cleanupQaUsers } from "./qa/fixtures";
import crypto from "crypto";

process.env.MOCK_PAYMENT_PROVIDER = "true";
process.env.MOCK_PAYMENT_PROVIDER_SECRET = "test-secret-key";

describe("payment reconciliation", () => {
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

  it("missing attempt throws", async () => {
    const adapter = new MockPaymentProviderAdapter();
    await expect(reconcilePaymentAttempt("00000000-0000-0000-0000-000000000000", adapter)).rejects.toThrow();
  });

  it("reconciliation is idempotent for confirmed attempt", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    // set payment terms
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" },
    });
    const agreement = await prisma.paymentAgreement.create({
      data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true },
    });
    const version = await prisma.paymentAgreementVersion.create({
      data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId },
    });
    // confirm funding so payment is eligible
    const funding = await prisma.projectFunding.create({
      data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 },
    });
    await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() },
    });
    const instruction = await createPaymentInstruction({
      actorUserId: owner.userId,
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: owner.contractorId,
      clientId: owner.userId,
      beneficiaryId: beneficiary.id,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: `k-${Date.now()}`,
      requestFingerprint: "fp",
    });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    // first reconcile
    await reconcilePaymentAttempt((await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id } }))!.id, adapter);
    const allocBefore = await prisma.paymentAllocation.findMany({ where: { instructionId: instruction.id } });
    // second reconcile
    await reconcilePaymentAttempt((await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id } }))!.id, adapter);
    const allocAfter = await prisma.paymentAllocation.findMany({ where: { instructionId: instruction.id } });
    expect(allocBefore.length).toBe(allocAfter.length);
  });

  it("recovers a timed-out provider transfer exactly once and keeps unknown statuses pending", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({
      data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" },
    });
    const agreement = await prisma.paymentAgreement.create({
      data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true },
    });
    const version = await prisma.paymentAgreementVersion.create({
      data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId },
    });
    const funding = await prisma.projectFunding.create({
      data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 },
    });
    await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() },
    });

    const instruction = await createPaymentInstruction({
      actorUserId: owner.userId,
      projectId: project.id,
      milestoneId: milestone.id,
      contractorId: owner.contractorId,
      clientId: owner.userId,
      beneficiaryId: beneficiary.id,
      agreementVersionId: version.id,
      amountMinor: 100,
      currency: "TZS",
      idempotencyKey: `k-${Date.now()}-recovery`,
      requestFingerprint: "fp-recovery",
    });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");

    const adapter = new MockPaymentProviderAdapter();
    const submitSpy = vi.spyOn(adapter, "submit");
    const statusSpy = vi.spyOn(adapter, "queryStatus");

    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    expect(submitSpy).toHaveBeenCalledTimes(1);

    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    expect(attempt).not.toBeNull();
    expect(attempt!.providerRef).toBeTruthy();
    expect(attempt!.status).toBe("ACCEPTED");

    const txBeforeUnknown = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(txBeforeUnknown!.state).toBe("PENDING");

    statusSpy.mockResolvedValueOnce({ status: "UNKNOWN", providerRef: attempt!.providerRef! });
    const unknown = await reconcilePaymentAttempt(attempt!.id, adapter);
    expect(unknown.status).toBe("UNKNOWN");

    const attemptAfterUnknown = await prisma.paymentAttempt.findUnique({ where: { id: attempt!.id } });
    expect(attemptAfterUnknown!.status).toBe("ACCEPTED");
    const txAfterUnknown = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(txAfterUnknown!.state).toBe("PENDING");
    expect(await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } })).toBe(0);

    statusSpy.mockResolvedValue({ status: "CONFIRMED", providerRef: attempt!.providerRef! });
    const beforeConfirm = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    await reconcilePaymentAttempt(attempt!.id, adapter);
    const afterConfirm = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    expect(afterConfirm).toBe(beforeConfirm + 2);

    const txConfirmed = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(txConfirmed!.state).toBe("CONFIRMED");
    expect(txConfirmed!.bankReference).toBe(attempt!.providerRef);
    expect(await prisma.paymentAttempt.count({ where: { instructionId: instruction.id } })).toBe(1);
    expect(submitSpy).toHaveBeenCalledTimes(1);

    const beforeRepeat = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    await Promise.all([
      reconcilePaymentAttempt(attempt!.id, adapter),
      reconcilePaymentAttempt(attempt!.id, adapter),
    ]);
    const afterRepeat = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    expect(afterRepeat).toBe(beforeRepeat);
    expect(await prisma.paymentTransaction.count({ where: { instructionId: instruction.id } })).toBe(1);
  });

  it("1. correct provider reference and amount succeeds", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-good`, requestFingerprint: "fp-good" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const result = await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-good-${Date.now()}`, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    expect(result.status).toBe("processed");
    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(tx!.state).toBe("CONFIRMED");
  });

  it("2. wrong amount is rejected without financial mutation", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-bad-amount`, requestFingerprint: "fp-bad-amount" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    await expect(reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-bad-amount-${Date.now()}`, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 999, currency: "TZS" })).rejects.toThrow();
    const fundingAfter = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    expect(fundingAfter!.confirmedPaymentMinor).toBe(0);
    expect((await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } }))).toBe(0);
  });

  it("3. wrong provider reference is rejected", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-bad-ref`, requestFingerprint: "fp-bad-ref" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    await expect(reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-bad-ref-${Date.now()}`, providerRef: "wrong-ref", status: "CONFIRMED", amountMinor: 100, currency: "TZS" })).rejects.toThrow();
    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(tx!.state).toBe("PENDING");
  });

  it("4. wrong currency is rejected where applicable", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-bad-currency`, requestFingerprint: "fp-bad-currency" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    await expect(reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-bad-currency-${Date.now()}`, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "USD" })).rejects.toThrow();
    const tx = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(tx!.state).toBe("PENDING");
  });

  it("5. duplicate event delivery remains idempotent", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-duplicate`, requestFingerprint: "fp-duplicate" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const eventId = `evt-duplicate-${Date.now()}`;
    const first = await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    const second = await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    expect(first.status).toBe("processed");
    expect(second.status).toBe("duplicate");
    const ledgerCount = await prisma.ledgerEntry.count({ where: { projectId: project.id, referenceType: "PaymentTransaction" } });
    expect(ledgerCount).toBe(2);
  });

  it("6. concurrent delivery of the same event is safe", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-concurrent`, requestFingerprint: "fp-concurrent" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const eventId = `evt-concurrent-${Date.now()}`;
    const [a, b] = await Promise.all([
      reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" }),
      reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" }),
    ]);
    expect([a.status, b.status].filter((status) => status === "processed").length).toBe(1);
    const reconciliations = await prisma.paymentReconciliation.count({ where: { providerEventId: eventId } });
    expect(reconciliations).toBe(1);
  });

  it("7. expired claim can be reclaimed", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-stale-claim`, requestFingerprint: "fp-stale-claim" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const eventId = `evt-stale-${Date.now()}`;
    await prisma.paymentReconciliation.create({ data: { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, instructionId: instruction.id, amountMinor: 100, status: "PROCESSING", claimToken: "old", claimExpiresAt: new Date(Date.now() - 1000), leaseExpiresAt: new Date(Date.now() - 1000), processingAttempts: 1 } });
    const result = await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    expect(result.status).toBe("processed");
  });

  it("8. failed processing can be retried", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-retry`, requestFingerprint: "fp-retry" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const recovery = await prisma.paymentReconciliation.create({ data: { provider: "mock", providerEventId: `evt-retry-${Date.now()}`, providerRef: attempt!.providerRef!, instructionId: instruction.id, amountMinor: 100, status: "RECEIVED", nextRetryAt: new Date(Date.now() - 1000) } });
    const result = await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: recovery.providerEventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    expect(result.status).toBe("processed");
    expect((await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } }))!.state).toBe("CONFIRMED");
  });

  it("9. confirmed then delayed failed event does not downgrade payment", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-late-fail`, requestFingerprint: "fp-late-fail" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-confirmed-${Date.now()}`, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: `evt-failed-${Date.now()}`, providerRef: attempt!.providerRef!, status: "FAILED", amountMinor: 100, currency: "TZS" });
    const transaction = await prisma.paymentTransaction.findUnique({ where: { instructionId: instruction.id } });
    expect(transaction!.state).toBe("CONFIRMED");
  });

  it("10. no duplicate journal or funding movement", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await prisma.project.update({ where: { id: project.id }, data: { lifecycleStatus: "IN_PROGRESS", clientId: owner.userId } });
    await prisma.milestone.update({ where: { id: milestone.id }, data: { status: "VERIFIED", approvedAmountMinor: 1000, paymentCurrency: "TZS" } });
    const beneficiary = await prisma.contractorBeneficiary.create({ data: { contractorId: owner.contractorId, bankName: "Bank", accountNumber: "123", accountHolder: "QA", status: "VERIFIED" } });
    const agreement = await prisma.paymentAgreement.create({ data: { projectId: project.id, contractValueMinor: 1000, currency: "TZS", version: 1, isActive: true } });
    const version = await prisma.paymentAgreementVersion.create({ data: { agreementId: agreement.id, versionNumber: 1, content: "v1", contentHash: "hash", createdById: owner.userId } });
    const funding = await prisma.projectFunding.create({ data: { projectId: project.id, confirmedDepositMinor: 10000, reservedMinor: 0, confirmedPaymentMinor: 0 } });
    await prisma.projectDeposit.create({ data: { fundingId: funding.id, amountMinor: 10000, currency: "TZS", status: "CONFIRMED", confirmedAt: new Date() } });
    const instruction = await createPaymentInstruction({ actorUserId: owner.userId, projectId: project.id, milestoneId: milestone.id, contractorId: owner.contractorId, clientId: owner.userId, beneficiaryId: beneficiary.id, agreementVersionId: version.id, amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}-dup-journal`, requestFingerprint: "fp-dup-journal" });
    await approvePaymentInstruction(instruction.id, owner.userId, "hash");
    const adapter = new MockPaymentProviderAdapter();
    await submitPaymentInstruction(instruction.id, adapter, owner.userId);
    const attempt = await prisma.paymentAttempt.findFirst({ where: { instructionId: instruction.id }, orderBy: { attemptNo: "desc" } });
    const eventId = `evt-journal-${Date.now()}`;
    await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    await reconcileByProviderEvent(adapter, { provider: "mock", providerEventId: eventId, providerRef: attempt!.providerRef!, status: "CONFIRMED", amountMinor: 100, currency: "TZS" });
    const fundingAfter = await prisma.projectFunding.findUnique({ where: { projectId: project.id } });
    const journalEntries = await prisma.journalEntry.count({ where: { projectId: project.id } });
    expect(fundingAfter!.confirmedPaymentMinor).toBe(100);
    expect(journalEntries).toBeGreaterThan(0);
    expect(journalEntries).toBeLessThanOrEqual(2);
  });
});
