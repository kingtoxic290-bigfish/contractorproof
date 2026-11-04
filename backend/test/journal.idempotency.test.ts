import { randomUUID } from "crypto";
import { describe, it, expect, afterEach } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { confirmDeposit, postJournal } from "../src/services/funding.service";

const createdProjectIds = new Set<string>();
const createdContractorIds = new Set<string>();
const createdUserIds = new Set<string>();

async function cleanupProjectData(projectId: string) {
  await prisma.ledgerEntry.deleteMany({ where: { projectId } });
  await prisma.journalEntry.deleteMany({ where: { projectId } });
  const funding = await prisma.projectFunding.findUnique({ where: { projectId } });
  if (funding) {
    await prisma.projectDeposit.deleteMany({ where: { fundingId: funding.id } });
    await prisma.projectFunding.deleteMany({ where: { id: funding.id } });
  }
  await prisma.project.deleteMany({ where: { id: projectId } });
}

async function cleanupContractorData(contractorId: string) {
  const contractorProjects = await prisma.project.findMany({ where: { contractorId }, select: { id: true } });
  for (const project of contractorProjects) {
    await cleanupProjectData(project.id);
  }
  await prisma.contractor.deleteMany({ where: { id: contractorId } });
}

async function cleanupUserData(userId: string) {
  const contractor = await prisma.contractor.findFirst({ where: { userId }, select: { id: true } });
  if (contractor) {
    await cleanupContractorData(contractor.id);
  }
  await prisma.user.deleteMany({ where: { id: userId } });
}

describe("journal idempotency concurrency", () => {
  afterEach(async () => {
    for (const projectId of createdProjectIds) {
      await cleanupProjectData(projectId);
    }
    for (const contractorId of createdContractorIds) {
      await cleanupContractorData(contractorId);
    }
    for (const userId of createdUserIds) {
      await cleanupUserData(userId);
    }
    createdProjectIds.clear();
    createdContractorIds.clear();
    createdUserIds.clear();
  });

  it("concurrent identical keys create one journal", async () => {
    const projectId = "p1";
    createdProjectIds.add(projectId);
    const input = {
      projectId,
      idempotencyKey: "test:concurrent:1",
      reference: "test-ref",
      entries: [
        { accountCode: "PF-001", accountName: "Project Funding", accountType: "PROJECT_FUNDING", currency: "TZS", direction: "DEBIT" as const, type: "DEPOSIT" as any, amountMinor: 100, referenceType: "Test" },
        { accountCode: "PS-001", accountName: "Payment Settlement", accountType: "PAYMENT_SETTLEMENT", currency: "TZS", direction: "CREDIT" as const, type: "DEPOSIT" as any, amountMinor: 100, referenceType: "Test" },
      ],
    };
    // ensure project exists
    const user = await prisma.user.create({ data: { email: `t${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const c = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(c.id);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P1", contractorId: c.id }, update: {} });
    const [a, b] = await Promise.all([
      prisma.$transaction((tx) => postJournal(tx, input)),
      prisma.$transaction((tx) => postJournal(tx, input)),
    ]);
    expect(a.id).toBe(b.id);
    const count = await prisma.journalEntry.count({ where: { idempotencyKey: input.idempotencyKey } });
    expect(count).toBe(1);
  });

  it("same key different payload rejected", async () => {
    const projectId = "p1";
    createdProjectIds.add(projectId);
    const user = await prisma.user.create({ data: { email: `t${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const c = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(c.id);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P1", contractorId: c.id }, update: {} });
    const base = { projectId, idempotencyKey: "test:conflict:1",
      reference: "test-ref" };
    const j1 = await prisma.$transaction((tx) => postJournal(tx, { ...base, entries: [
      { accountCode: "PF-001", accountName: "Project Funding", accountType: "PROJECT_FUNDING", currency: "TZS", direction: "DEBIT" as const, type: "DEPOSIT" as any, amountMinor: 100, referenceType: "Test" },
      { accountCode: "PS-001", accountName: "Payment Settlement", accountType: "PAYMENT_SETTLEMENT", currency: "TZS", direction: "CREDIT" as const, type: "DEPOSIT" as any, amountMinor: 100, referenceType: "Test" },
    ] }));
    expect(j1).toBeTruthy();
    await expect(prisma.$transaction((tx) => postJournal(tx, { ...base, entries: [
      { accountCode: "PF-001", accountName: "Project Funding", accountType: "PROJECT_FUNDING", currency: "TZS", direction: "DEBIT" as const, type: "DEPOSIT" as any, amountMinor: 200, referenceType: "Test" },
      { accountCode: "PS-001", accountName: "Payment Settlement", accountType: "PAYMENT_SETTLEMENT", currency: "TZS", direction: "CREDIT" as const, type: "DEPOSIT" as any, amountMinor: 200, referenceType: "Test" },
    ] }))).rejects.toThrow();
  });

  it("concurrent duplicate confirmation credits exactly once and keeps journal balanced", async () => {
    const user = await prisma.user.create({ data: { email: `confirm-${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(contractor.id);
    const projectId = `p-confirm-${Date.now()}`;
    createdProjectIds.add(projectId);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P-confirm", contractorId: contractor.id }, update: {} });
    const funding = await prisma.projectFunding.upsert({ where: { projectId }, create: { projectId, confirmedDepositMinor: 0, reservedMinor: 0, confirmedPaymentMinor: 0 }, update: {} });
    const deposit = await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 100, currency: "TZS", status: "PENDING", reference: "deposit-100" },
    });

    const journalRef = deposit.reference ?? `deposit-${deposit.id}`;

    const [one, two] = await Promise.allSettled([
      confirmDeposit({ projectId, depositId: deposit.id, confirmedById: user.id }),
      confirmDeposit({ projectId, depositId: deposit.id, confirmedById: user.id }),
    ]);

    const successful = [one, two].filter((result) => result.status === "fulfilled").length;
    expect(successful).toBe(1);

    const updatedFunding = await prisma.projectFunding.findUnique({ where: { projectId } });
    expect(updatedFunding?.confirmedDepositMinor).toBe(100);

    const updatedDeposit = await prisma.projectDeposit.findUnique({ where: { id: deposit.id } });
    expect(updatedDeposit?.status).toBe("CONFIRMED");

    const journal = await prisma.journalEntry.findMany({
      where: { projectId, reference: journalRef },
      include: { LedgerEntry: true },
    });
    expect(journal).toHaveLength(1);
    expect(journal[0].totalDebitMinor).toBe(100);
    expect(journal[0].totalCreditMinor).toBe(100);
    expect(journal[0].LedgerEntry).toHaveLength(2);
    expect(journal[0].LedgerEntry.reduce((sum, entry) => sum + entry.debitMinor, 0)).toBe(100);
    expect(journal[0].LedgerEntry.reduce((sum, entry) => sum + entry.creditMinor, 0)).toBe(100);

    await expect(confirmDeposit({ projectId, depositId: deposit.id, confirmedById: user.id })).rejects.toThrow("deposit already processed");

    const finalFunding = await prisma.projectFunding.findUnique({ where: { projectId } });
    expect(finalFunding?.confirmedDepositMinor).toBe(100);
    const finalJournalCount = await prisma.journalEntry.count({ where: { projectId, reference: journalRef } });
    expect(finalJournalCount).toBe(1);
  });

  it("confirmDeposit rolls back when a journal idempotency conflict is injected", async () => {
    const user = await prisma.user.create({ data: { email: `conflict-${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(contractor.id);
    const projectId = `p-confirm-conflict-${Date.now()}`;
    createdProjectIds.add(projectId);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P-confirm-conflict", contractorId: contractor.id }, update: {} });
    const funding = await prisma.projectFunding.upsert({ where: { projectId }, create: { projectId, confirmedDepositMinor: 0, reservedMinor: 0, confirmedPaymentMinor: 0 }, update: {} });
    const deposit = await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 100, currency: "TZS", status: "PENDING", reference: "deposit-conflict-100" },
    });
    const idempotencyKey = `deposit:${deposit.id}`;
    const pfAccount = await prisma.account.create({
      data: { code: `${projectId}:PF-001`, name: "Project Funding", type: "PROJECT_FUNDING", currency: "TZS", balanceMinor: 0, isActive: true },
    });
    const psAccount = await prisma.account.create({
      data: { code: `${projectId}:PS-001`, name: "Payment Settlement", type: "PAYMENT_SETTLEMENT", currency: "TZS", balanceMinor: 0, isActive: true },
    });
    await prisma.journalEntry.create({
      data: {
        id: randomUUID(),
        projectId,
        reference: deposit.reference ?? `deposit-${deposit.id}`,
        description: "conflicting journal inserted before confirmDeposit",
        idempotencyKey,
        totalDebitMinor: 80,
        totalCreditMinor: 80,
        posted: true,
        postedAt: new Date(),
        createdById: user.id,
        LedgerEntry: {
          create: [
            { id: randomUUID(), projectId, accountId: pfAccount.id, type: "DEPOSIT", direction: "DEBIT", amountMinor: 80, currency: "TZS", debitMinor: 80, creditMinor: 0, balanceAfterMinor: 80, reference: "PF-001", referenceType: "ProjectDeposit", createdById: user.id },
            { id: randomUUID(), projectId, accountId: psAccount.id, type: "DEPOSIT", direction: "CREDIT", amountMinor: 80, currency: "TZS", debitMinor: 0, creditMinor: 80, balanceAfterMinor: 0, reference: "PS-001", referenceType: "ProjectDeposit", createdById: user.id },
          ],
        },
      },
    });

    await expect(confirmDeposit({ projectId, depositId: deposit.id, confirmedById: user.id })).rejects.toThrow("idempotency key reused with conflicting payload");

    const afterFunding = await prisma.projectFunding.findUnique({ where: { projectId } });
    const afterDeposit = await prisma.projectDeposit.findUnique({ where: { id: deposit.id } });
    expect(afterFunding?.confirmedDepositMinor).toBe(0);
    expect(afterDeposit?.status).toBe("PENDING");
    const conflictJournalCount = await prisma.journalEntry.count({ where: { idempotencyKey } });
    expect(conflictJournalCount).toBe(1);
    const ledgerCount = await prisma.ledgerEntry.count({ where: { projectId } });
    expect(ledgerCount).toBe(2);
  });

  it("failed journal write rolls back funding and deposit state", async () => {
    const user = await prisma.user.create({ data: { email: `rollback-${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(contractor.id);
    const projectId = `p-rollback-${Date.now()}`;
    createdProjectIds.add(projectId);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P-rollback", contractorId: contractor.id }, update: {} });
    const funding = await prisma.projectFunding.upsert({ where: { projectId }, create: { projectId, confirmedDepositMinor: 0, reservedMinor: 0, confirmedPaymentMinor: 0 }, update: {} });
    const deposit = await prisma.projectDeposit.create({
      data: { fundingId: funding.id, amountMinor: 100, currency: "TZS", status: "PENDING", reference: "rollback-100" },
    });

    const beforeFunding = await prisma.projectFunding.findUnique({ where: { projectId } });
    const beforeDeposit = await prisma.projectDeposit.findUnique({ where: { id: deposit.id } });

    await expect(prisma.$transaction(async (tx) => {
      await tx.projectFunding.update({
        where: { projectId },
        data: { confirmedDepositMinor: { increment: deposit.amountMinor }, updatedAt: new Date() },
      });
      await tx.projectDeposit.update({
        where: { id: deposit.id },
        data: { status: "CONFIRMED", confirmedAt: new Date() },
      });
      await postJournal(tx, {
        projectId,
        reference: deposit.reference ?? `deposit-${deposit.id}`,
        idempotencyKey: `rollback:${deposit.id}`,
        description: "Will fail",
        entries: [
          { accountCode: "PF-001", accountName: "Project Funding", accountType: "PROJECT_FUNDING", currency: "TZS", direction: "DEBIT" as const, type: "DEPOSIT" as any, amountMinor: 100, referenceType: "Test" },
          { accountCode: "PS-001", accountName: "Payment Settlement", accountType: "PAYMENT_SETTLEMENT", currency: "TZS", direction: "CREDIT" as const, type: "DEPOSIT" as any, amountMinor: 80, referenceType: "Test" },
        ],
      });
    })).rejects.toThrow();

    const afterFunding = await prisma.projectFunding.findUnique({ where: { projectId } });
    const afterDeposit = await prisma.projectDeposit.findUnique({ where: { id: deposit.id } });
    expect(afterFunding?.confirmedDepositMinor).toBe(beforeFunding?.confirmedDepositMinor);
    expect(afterDeposit?.status).toBe(beforeDeposit?.status);
    const journalCount = await prisma.journalEntry.count({ where: { projectId, reference: deposit.reference ?? `deposit-${deposit.id}` } });
    expect(journalCount).toBe(0);
    const ledgerCount = await prisma.ledgerEntry.count({ where: { projectId } });
    expect(ledgerCount).toBe(0);
  });
});

describe("journal failure rollback", () => {
  it("unbalanced journal rolls back funding update", async () => {
    const projectId = "p2";
    createdProjectIds.add(projectId);
    const user = await prisma.user.create({ data: { email: `t${Date.now()}@x.com`, passwordHash: "x", fullName: "t", role: "CONTRACTOR" } });
    createdUserIds.add(user.id);
    const c = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    createdContractorIds.add(c.id);
    await prisma.project.upsert({ where: { id: projectId }, create: { id: projectId, name: "P2", contractorId: c.id }, update: {} });
    await prisma.projectFunding.upsert({ where: { projectId }, create: { projectId, confirmedDepositMinor: 1000, reservedMinor: 0, confirmedPaymentMinor: 0 }, update: {} });
    const before = await prisma.projectFunding.findUnique({ where: { projectId } });
    await expect(prisma.$transaction(async (tx) => {
      await tx.projectFunding.update({ where: { projectId }, data: { reservedMinor: { increment: 100 } } });
      await postJournal(tx, { projectId, reference: "bad", idempotencyKey: "bad:1", entries: [
        { accountCode: "PF-001", accountName: "Project Funding", accountType: "PROJECT_FUNDING", currency: "TZS", direction: "DEBIT" as const, type: "PAYMENT" as any, amountMinor: 100, referenceType: "Test" },
        { accountCode: "PS-001", accountName: "Payment Settlement", accountType: "PAYMENT_SETTLEMENT", currency: "TZS", direction: "CREDIT" as const, type: "PAYMENT" as any, amountMinor: 90, referenceType: "Test" },
      ] });
    })).rejects.toThrow();
    const after = await prisma.projectFunding.findUnique({ where: { projectId } });
    expect(after?.reservedMinor).toBe(before?.reservedMinor);
    const jc = await prisma.journalEntry.count({ where: { idempotencyKey: "bad:1" } });
    expect(jc).toBe(0);
  });
});
