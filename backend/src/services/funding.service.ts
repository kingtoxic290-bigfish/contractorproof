import { randomUUID } from "crypto";
import { prisma } from "../repositories/prisma";
import crypto from "crypto";
import { ApiError } from "../http/errors";
import type { LedgerEntryType } from "@prisma/client";

const ACCOUNT_CODES = {
  PROJECT_FUNDING: "PF-001",
  RESERVED_FUNDS: "RF-001",
  PAYMENT_SETTLEMENT: "PS-001",
} as const;

async function ensureAccount(tx: any, projectId: string, code: string, name: string, type: string, currency: string) {
  const scopedCode = `${projectId}:${code}`;
  let account = await tx.account.findUnique({ where: { code: scopedCode } });
  if (!account) {
    account = await tx.account.create({
      data: { code: scopedCode, name, type, currency, balanceMinor: 0, isActive: true },
    });
  }
  return account;
}

export async function postJournal(tx: any, input: {
  projectId: string;
  reference?: string;
  description?: string;
  idempotencyKey?: string;
  createdById?: string;
  entries: {
    accountCode: string;
    accountName: string;
    accountType: string;
    currency: string;
    direction: "DEBIT" | "CREDIT";
    type: LedgerEntryType;
    amountMinor: number;
    referenceType?: string;
  }[];
}) {
  const totalDebit = input.entries.reduce((sum, e) => sum + (e.direction === "DEBIT" ? e.amountMinor : 0), 0);
  const totalCredit = input.entries.reduce((sum, e) => sum + (e.direction === "CREDIT" ? e.amountMinor : 0), 0);
  if (totalDebit !== totalCredit) {
    throw new ApiError(409, "UNBALANCED_JOURNAL", `journal does not balance: debits=${totalDebit} credits=${totalCredit}`);
  }

  const fingerprint = crypto.createHash("sha256").update(JSON.stringify(input.entries.map(e => ({
    accountCode: e.accountCode,
    direction: e.direction,
    amountMinor: e.amountMinor,
    currency: e.currency,
    type: e.type,
    referenceType: e.referenceType ?? null,
  })).sort((a,b) => JSON.stringify(a).localeCompare(JSON.stringify(b))))).digest("hex");

  let journal;
  if (input.idempotencyKey) {
    await tx.$executeRaw`SAVEPOINT sp_journal`;
    try {
      journal = await tx.journalEntry.create({
        data: {
          id: randomUUID(),
          projectId: input.projectId,
          reference: input.reference,
          description: input.description ?? null,
          idempotencyKey: input.idempotencyKey,
          totalDebitMinor: totalDebit,
          totalCreditMinor: totalCredit,
          posted: true,
          postedAt: new Date(),
          createdById: input.createdById ?? null,
        },
      });
      await tx.$executeRaw`RELEASE SAVEPOINT sp_journal`;
    } catch (e: any) {
      await tx.$executeRaw`ROLLBACK TO SAVEPOINT sp_journal`;
      if (e?.code === "P2002") {
        const existing = await tx.journalEntry.findUnique({ where: { idempotencyKey: input.idempotencyKey }, include: { LedgerEntry: { include: { Account: true } } } });
        if (existing) {
          const existingFp = crypto.createHash("sha256").update(JSON.stringify(((existing as any).LedgerEntry ?? []).map((en: any) => ({
            accountCode: en.reference ?? en.accountCode,
            direction: en.direction,
            amountMinor: en.amountMinor,
            currency: en.currency,
            type: en.type,
            referenceType: en.referenceType ?? null,
          })).sort((a:any,b:any) => JSON.stringify(a).localeCompare(JSON.stringify(b))))).digest("hex");
          if (existingFp !== fingerprint) {
            throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "idempotency key reused with conflicting payload");
          }
          return existing;
        }
      }
      throw e;
    }
  } else {
    journal = await tx.journalEntry.create({
      data: {
        id: randomUUID(),
        projectId: input.projectId,
        reference: input.reference,
        description: input.description ?? null,
        idempotencyKey: null,
        totalDebitMinor: totalDebit,
        totalCreditMinor: totalCredit,
        posted: true,
        postedAt: new Date(),
        createdById: input.createdById ?? null,
      },
    });
  }

    const runningByAccount = new Map<string, number>();
    for (const entry of input.entries) {
      const account = await ensureAccount(tx, input.projectId, entry.accountCode, entry.accountName, entry.accountType, entry.currency);
      const prev = runningByAccount.has(account.id) ? runningByAccount.get(account.id)! : (account.balanceMinor ?? 0);
      const next = prev + (entry.direction === "DEBIT" ? entry.amountMinor : -entry.amountMinor);
      runningByAccount.set(account.id, next);
      await tx.account.update({ where: { id: account.id }, data: { balanceMinor: next } });
      await tx.ledgerEntry.create({
        data: {
          id: randomUUID(),
          projectId: input.projectId,
          journalId: journal.id,
          accountId: account.id,
          type: entry.type,
          direction: entry.direction,
          amountMinor: entry.amountMinor,
          currency: entry.currency,
          debitMinor: entry.direction === "DEBIT" ? entry.amountMinor : 0,
          creditMinor: entry.direction === "CREDIT" ? entry.amountMinor : 0,
          balanceAfterMinor: next,
          reference: (entry as any).reference ?? entry.accountCode,
          referenceType: entry.referenceType ?? null,
          createdById: input.createdById ?? null,
        } as any,
      });
    }

  return journal;
}

export async function ensureFunding(projectId: string) {
  return prisma.projectFunding.upsert({
    where: { projectId },
    create: { projectId },
    update: {},
  });
}

export async function getAvailableBalance(projectId: string) {
  const funding = await prisma.projectFunding.findUnique({ where: { projectId } });
  if (!funding) return 0;
  return funding.confirmedDepositMinor - funding.reservedMinor - funding.confirmedPaymentMinor;
}

function computeAvailable(funding: { confirmedDepositMinor: number; reservedMinor: number; confirmedPaymentMinor: number }): number {
  return funding.confirmedDepositMinor - funding.reservedMinor - funding.confirmedPaymentMinor;
}

export async function recordDeposit(input: {
  projectId: string;
  amountMinor: number;
  currency: string;
  reference?: string;
  createdById?: string;
}) {
  const funding = await ensureFunding(input.projectId);
  return prisma.$transaction(async (tx) => {
    const deposit = await tx.projectDeposit.create({
      data: {
        fundingId: funding.id,
        amountMinor: input.amountMinor,
        currency: input.currency,
        status: "PENDING",
        reference: input.reference ?? null,
      },
    });
    return deposit;
  });
}

export async function confirmDeposit(input: {
  projectId: string;
  depositId: string;
  confirmedById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const lockedDepositRows = await tx.$queryRaw<Array<{
      id: string;
      fundingId: string;
      amountMinor: number;
      currency: string;
      status: string;
      reference: string | null;
    }>>`
      SELECT id, "fundingId", "amountMinor", currency, status, reference
      FROM "ProjectDeposit"
      WHERE id = ${input.depositId}
      FOR UPDATE
    `;

    if (lockedDepositRows.length === 0) {
      throw new ApiError(404, "NOT_FOUND", "deposit not found");
    }

    const deposit = lockedDepositRows[0];
    const funding = await tx.projectFunding.findUnique({ where: { projectId: input.projectId } });
    if (!funding || funding.id !== deposit.fundingId) {
      throw new ApiError(403, "FORBIDDEN", "deposit does not belong to project");
    }
    if (deposit.status !== "PENDING") {
      throw new ApiError(409, "ALREADY_CONFIRMED", "deposit already processed");
    }

    const fundingTx = await tx.projectFunding.update({
      where: { id: funding.id },
      data: {
        confirmedDepositMinor: { increment: deposit.amountMinor },
        updatedAt: new Date(),
      },
    });
    const updatedDeposit = await tx.projectDeposit.update({
      where: { id: input.depositId },
      data: { status: "CONFIRMED", confirmedAt: new Date() },
    });
    await postJournal(tx, {
      projectId: input.projectId,
      reference: deposit.reference ?? `deposit-${deposit.id}`,
      idempotencyKey: `deposit:${deposit.id}`,
      description: "Client deposit confirmed",
      createdById: input.confirmedById ?? null,
      entries: [
        {
          accountCode: ACCOUNT_CODES.PROJECT_FUNDING,
          accountName: "Project Funding",
          accountType: "PROJECT_FUNDING",
          currency: deposit.currency,
          direction: "DEBIT",
          type: "DEPOSIT",
          amountMinor: deposit.amountMinor,
          referenceType: "ProjectDeposit",
        },
        {
          accountCode: ACCOUNT_CODES.PAYMENT_SETTLEMENT,
          accountName: "Payment Settlement",
          accountType: "PAYMENT_SETTLEMENT",
          currency: deposit.currency,
          direction: "CREDIT",
          type: "DEPOSIT",
          amountMinor: deposit.amountMinor,
          referenceType: "ProjectDeposit",
        },
      ],
    });
    return { funding: fundingTx, deposit: updatedDeposit };
  });
}

export async function reserveFunds(input: {
  projectId: string;
  amountMinor: number;
  currency: string;
  reference?: string;
  referenceType?: string;
  createdById?: string;
}) {
  await ensureFunding(input.projectId);
  return prisma.$transaction(async (tx) => {
    const updated = await (tx as any).$queryRaw<{ id: string; confirmedDepositMinor: number; reservedMinor: number; confirmedPaymentMinor: number }[]>`
      UPDATE "ProjectFunding"
      SET "reservedMinor" = "reservedMinor" + ${input.amountMinor}, "updatedAt" = NOW()
      WHERE "projectId" = ${input.projectId}
        AND "confirmedDepositMinor" - "reservedMinor" - "confirmedPaymentMinor" >= ${input.amountMinor}
      RETURNING id, "confirmedDepositMinor", "reservedMinor", "confirmedPaymentMinor"
    `;
    if (updated.length === 0) {
      throw new ApiError(409, "INSUFFICIENT_FUNDS", "insufficient available funds");
    }
    const row = updated[0];
    const balance = computeAvailable(row);
    await postJournal(tx, {
      projectId: input.projectId,
      reference: input.reference ?? undefined,
      idempotencyKey: `reserve:${input.projectId}:${input.reference ?? "na"}`,
      description: "Funds reserved for payment",
      createdById: input.createdById ?? undefined,
      entries: [
        {
          accountCode: ACCOUNT_CODES.RESERVED_FUNDS,
          accountName: "Reserved Funds",
          accountType: "RESERVED_FUNDS",
          currency: input.currency,
          direction: "DEBIT",
          type: "RESERVE",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
        {
          accountCode: ACCOUNT_CODES.PROJECT_FUNDING,
          accountName: "Project Funding",
          accountType: "PROJECT_FUNDING",
          currency: input.currency,
          direction: "CREDIT",
          type: "RELEASE",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
      ],
    });
    return { reserved: input.amountMinor, available: balance };
  }, { isolationLevel: "Serializable" });
}

export async function releaseReservation(input: {
  projectId: string;
  amountMinor: number;
  currency: string;
  reference?: string;
  referenceType?: string;
  createdById?: string;
}) {
  await ensureFunding(input.projectId);
  return prisma.$transaction(async (tx) => {
    const updated = await (tx as any).$queryRaw<{ id: string; confirmedDepositMinor: number; reservedMinor: number; confirmedPaymentMinor: number }[]>`
      UPDATE "ProjectFunding"
      SET "reservedMinor" = "reservedMinor" - ${input.amountMinor}, "updatedAt" = NOW()
      WHERE "projectId" = ${input.projectId}
        AND "reservedMinor" >= ${input.amountMinor}
      RETURNING id, "confirmedDepositMinor", "reservedMinor", "confirmedPaymentMinor"
    `;
    if (updated.length === 0) {
      throw new ApiError(409, "INSUFFICIENT_RESERVATION", "insufficient reserved funds to release");
    }
    const row = updated[0];
    const balance = computeAvailable(row);
    await postJournal(tx, {
      projectId: input.projectId,
      reference: input.reference ?? undefined,
      idempotencyKey: `release:${input.projectId}:${input.reference ?? "na"}`,
      description: "Reservation released",
      createdById: input.createdById ?? undefined,
      entries: [
        {
          accountCode: ACCOUNT_CODES.PROJECT_FUNDING,
          accountName: "Project Funding",
          accountType: "PROJECT_FUNDING",
          currency: input.currency,
          direction: "DEBIT",
          type: "RELEASE",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
        {
          accountCode: ACCOUNT_CODES.RESERVED_FUNDS,
          accountName: "Reserved Funds",
          accountType: "RESERVED_FUNDS",
          currency: input.currency,
          direction: "CREDIT",
          type: "RESERVE",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
      ],
    });
    return { released: input.amountMinor, available: balance };
  });
}

export async function recordPayment(input: {
  projectId: string;
  amountMinor: number;
  currency: string;
  reference?: string;
  referenceType?: string;
  createdById?: string;
}) {
  await ensureFunding(input.projectId);
  return prisma.$transaction(async (tx) => {
    const updated = await (tx as any).$queryRaw<{ id: string; confirmedDepositMinor: number; reservedMinor: number; confirmedPaymentMinor: number }[]>`
      UPDATE "ProjectFunding"
      SET "reservedMinor" = "reservedMinor" - ${input.amountMinor},
          "confirmedPaymentMinor" = "confirmedPaymentMinor" + ${input.amountMinor},
          "updatedAt" = NOW()
      WHERE "projectId" = ${input.projectId}
        AND "confirmedDepositMinor" - "reservedMinor" - "confirmedPaymentMinor" >= ${input.amountMinor}
      RETURNING id, "confirmedDepositMinor", "reservedMinor", "confirmedPaymentMinor"
    `;
    if (updated.length === 0) {
      throw new ApiError(409, "INSUFFICIENT_FUNDS", "insufficient confirmed funds");
    }
    const row = updated[0];
    const balance = computeAvailable(row);
    await postJournal(tx, {
      projectId: input.projectId,
      reference: input.reference ?? undefined,
      idempotencyKey: `payment:${input.projectId}:${input.reference ?? "na"}`,
      description: "Payment settled",
      createdById: input.createdById ?? undefined,
      entries: [
        {
          accountCode: ACCOUNT_CODES.PAYMENT_SETTLEMENT,
          accountName: "Payment Settlement",
          accountType: "PAYMENT_SETTLEMENT",
          currency: input.currency,
          direction: "DEBIT",
          type: "PAYMENT",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
        {
          accountCode: ACCOUNT_CODES.RESERVED_FUNDS,
          accountName: "Reserved Funds",
          accountType: "RESERVED_FUNDS",
          currency: input.currency,
          direction: "CREDIT",
          type: "RELEASE",
          amountMinor: input.amountMinor,
          referenceType: input.referenceType ?? undefined,
        },
      ],
    });
    return { paid: input.amountMinor, available: balance };
  });
}

export async function listLedger(projectId: string) {
  return prisma.ledgerEntry.findMany({
    where: { projectId },
    orderBy: { createdAt: "desc" },
    include: {
      User_LedgerEntry_createdByIdToUser: { select: { id: true, email: true, fullName: true } },
      Account: true,
      JournalEntry: true,
    },
  });
}
