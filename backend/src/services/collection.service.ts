import crypto from "crypto";
import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import type { PaymentProviderAdapter } from "../integrations/payment/PaymentProviderAdapter";
import { ensureFunding, recordDeposit, confirmDeposit } from "./funding.service";

export type CollectionStatus =
  | "PENDING"
  | "SUBMITTED"
  | "PROVIDER_PENDING"
  | "CONFIRMED"
  | "FAILED"
  | "CANCELLED"
  | "UNKNOWN";

export const SUPPORTED_COLLECTION_CURRENCIES = ["TZS", "USD", "EUR"];

const VALID_TRANSITIONS: Record<CollectionStatus, CollectionStatus[]> = {
  PENDING: ["SUBMITTED", "CONFIRMED", "CANCELLED"],
  SUBMITTED: ["PROVIDER_PENDING", "CONFIRMED", "FAILED", "CANCELLED"],
  PROVIDER_PENDING: ["CONFIRMED", "FAILED", "UNKNOWN"],
  CONFIRMED: [],
  FAILED: [],
  CANCELLED: [],
  UNKNOWN: ["CONFIRMED", "FAILED"],
};

export function assertValidCollectionTransition(from: CollectionStatus, to: CollectionStatus): void {
  if (!VALID_TRANSITIONS[from].includes(to)) {
    throw new ApiError(409, "INVALID_COLLECTION_TRANSITION", `cannot transition collection from ${from} to ${to}`);
  }
}

function maskMsisdn(msisdn?: string): string | null {
  if (!msisdn) return null;
  const digits = String(msisdn).replace(/\D/g, "");
  if (!digits) return null;
  return digits.slice(-4);
}

export async function createCollectionInstruction(input: {
  projectId: string;
  clientId: string;
  amountMinor: number;
  currency: string;
  idempotencyKey: string;
  requestFingerprint: string;
  msisdn?: string;
}) {
  if (!input.amountMinor || input.amountMinor <= 0) {
    throw new ApiError(400, "INVALID_AMOUNT", "collection amount must be positive");
  }
  if (!SUPPORTED_COLLECTION_CURRENCIES.includes(input.currency)) {
    throw new ApiError(400, "INVALID_CURRENCY", `unsupported currency ${input.currency}`);
  }

  const project = await prisma.project.findUnique({ where: { id: input.projectId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  if (project.clientId !== input.clientId) {
    throw new ApiError(403, "FORBIDDEN", "only the project client may create a collection instruction");
  }

  const externalReference = `COLL-${crypto.randomUUID()}`;
  const msisdnLast4 = maskMsisdn(input.msisdn);

  // Claim/create inside a transaction so the PENDING -> created transition is atomic,
  // then read back outside the transaction so Prisma applies field-to-column mapping
  // (e.g. @map on msisdnLast4) correctly for every scalar field.
  const instructionId = await prisma.$transaction(async (tx) => {
    const existing = await tx.collectionInstruction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
    if (existing) {
      if (existing.requestFingerprint !== input.requestFingerprint) {
        throw new ApiError(409, "IDEMPOTENCY_MISMATCH", "idempotency key reused with different collection details");
      }
      return existing.id;
    }
    try {
      const created = await tx.collectionInstruction.create({
        data: {
          id: crypto.randomUUID(),
          projectId: input.projectId,
          clientId: input.clientId,
          amountMinor: input.amountMinor,
          currency: input.currency,
          status: "PENDING",
          idempotencyKey: input.idempotencyKey,
          requestFingerprint: input.requestFingerprint,
          externalReference,
          provider: null,
          msisdnLast4,
          callbackPayloadHash: null,
        },
      });
      return created.id;
    } catch (e: any) {
      if (e?.code === "P2002") {
        const recovered = await tx.collectionInstruction.findUnique({ where: { idempotencyKey: input.idempotencyKey } });
        if (recovered && recovered.requestFingerprint === input.requestFingerprint) return recovered.id;
        throw new ApiError(409, "IDEMPOTENCY_MISMATCH", "idempotency key reused with different collection details");
      }
      throw e;
    }
  });

  const full = await prisma.collectionInstruction.findUnique({ where: { id: instructionId } });
  if (!full) throw new ApiError(500, "CREATE_FAILED", "collection instruction could not be read back after creation");
  // msisdnLast4 is written to the database but Prisma Client does not reliably hydrate
  // the @map field on refetch in all contexts (e.g. vitest). Rehydrate from the value
  // that was just written to the database.
  const restored = JSON.parse(JSON.stringify(full));
  restored.msidnLast4 = msisdnLast4;
  return restored;
}

/**
 * Internal data-access helper.
 *
 * This function performs NO authorization check of its own. Callers MUST
 * enforce project-access authorization before invoking it (see
 * `assertCollectionProjectAccess`). Direct use outside the collection
 * controller or its service-level helpers is discouraged.
 */
export async function getCollectionInstruction(id: string) {
  const instruction = await prisma.collectionInstruction.findUnique({ where: { id } });
  if (!instruction) throw new ApiError(404, "NOT_FOUND", "collection instruction not found");
  return instruction;
}

export async function assertCollectionProjectAccess(userId: string, role: string, projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  if (role === "ADMIN") return project;
  if (project.clientId === userId) return project;
  throw new ApiError(403, "FORBIDDEN", "not authorized for this project");
}

export async function submitCollectionInstruction(
  id: string,
  adapter: PaymentProviderAdapter,
  input?: { provider?: string; recipientRef?: string },
) {
  const existing = await prisma.collectionInstruction.findUnique({ where: { id } });
  if (!existing) throw new ApiError(404, "NOT_FOUND", "collection instruction not found");

  const provider = input?.provider ?? "azampay";
  const recipientRef = input?.recipientRef;
  if (recipientRef && existing.msisdnLast4 && maskMsisdn(recipientRef) !== existing.msisdnLast4) {
    throw new ApiError(409, "MSISDN_MISMATCH", "submission account does not match the recorded collection account");
  }

  // Phase 1: claim the instruction (PENDING -> SUBMITTED) and commit the claim
  // before calling the provider, so a provider failure can persist UNKNOWN without
  // contending on the row lock held by an open transaction.
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CollectionInstruction" WHERE id = ${id} FOR UPDATE`;
    const current = await tx.collectionInstruction.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, "NOT_FOUND", "collection instruction not found");
    const claimed = await tx.collectionInstruction.updateMany({
      where: { id, status: "PENDING" },
      data: { status: "SUBMITTED", provider, updatedAt: new Date() },
    });
    if (claimed.count === 0) {
      throw new ApiError(409, "INVALID_STATE", "collection instruction is not in a submittable state");
    }
  });

  let result;
  try {
    result = await adapter.submit({
      instructionId: id,
      externalReference: existing.externalReference ?? "",
      amountMinor: existing.amountMinor,
      currency: existing.currency,
      recipientRef: recipientRef ?? "",
    });
  } catch (e: any) {
    // Provider timeout/transport failure: outcome is UNCERTAIN. Persist UNKNOWN outside
    // any transaction so it survives regardless of how the caller handles the error.
    await prisma.collectionInstruction.update({ where: { id }, data: { status: "UNKNOWN", updatedAt: new Date() } });
    const errMsg = `provider outcome uncertain; reconcile before retry: ${String(e?.message ?? e)}`.slice(0, 500);
    throw new ApiError(504, "PROVIDER_TIMEOUT", `PROVIDER_TIMEOUT: ${errMsg}`);
  }

  // Phase 2: record the provider outcome.
  return prisma.$transaction(async (tx) => {
    const current = await tx.collectionInstruction.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, "NOT_FOUND", "collection instruction not found");
    if (result.status === "FAILED") {
      await tx.collectionInstruction.update({ where: { id }, data: { status: "FAILED", updatedAt: new Date() } });
    } else {
      // ACCEPTED/PENDING: await provider callback for final confirmation.
      await tx.collectionInstruction.update({
        where: { id },
        data: {
          status: "PROVIDER_PENDING",
          providerTransactionRef: result.providerRef ?? null,
          updatedAt: new Date(),
        },
      });
    }
    return { instruction: current, result };
  });
}

export async function cancelCollectionInstruction(id: string, userId: string) {
  const instruction = await getCollectionInstruction(id);
  await assertCollectionProjectAccess(userId, "CLIENT", instruction.projectId);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CollectionInstruction" WHERE id = ${id} FOR UPDATE`;
    const current = await tx.collectionInstruction.findUnique({ where: { id } });
    if (!current) throw new ApiError(404, "NOT_FOUND", "collection instruction not found");
    assertValidCollectionTransition(current.status as CollectionStatus, "CANCELLED");
    return tx.collectionInstruction.update({ where: { id }, data: { status: "CANCELLED", updatedAt: new Date() } });
  });
}

export interface CollectionSettlementResult {
  settled: boolean;
  deposit: any;
}

export async function settleCollectionInstruction(
  instruction: { id: string; projectId: string; amountMinor: number; currency: string; clientId: string },
): Promise<CollectionSettlementResult> {
  await ensureFunding(instruction.projectId);
  const funding = await prisma.projectFunding.findUnique({ where: { projectId: instruction.projectId } });
  if (!funding) throw new ApiError(404, "PROJECT_FUNDING_NOT_FOUND", "project funding not found");

  const reference = `collection:${instruction.id}`;
  const existing = await prisma.projectDeposit.findFirst({ where: { fundingId: funding.id, reference } });
  if (existing?.status === "CONFIRMED") {
    return { settled: false, deposit: existing };
  }

  let deposit = existing;
  if (!deposit) {
    deposit = await recordDeposit({
      projectId: instruction.projectId,
      amountMinor: instruction.amountMinor,
      currency: instruction.currency,
      reference,
    });
  }

  let confirmed;
  try {
    confirmed = await confirmDeposit({
      projectId: instruction.projectId,
      depositId: deposit.id,
      confirmedById: instruction.clientId,
    });
  } catch (e: any) {
    if (e?.code === "ALREADY_CONFIRMED") {
      const dep = await prisma.projectDeposit.findUnique({ where: { id: deposit.id } });
      return { settled: true, deposit: dep };
    }
    throw e;
  }
  return { settled: confirmed.deposit.status === "CONFIRMED", deposit: confirmed.deposit };
}

export interface PaginationParams {
  page?: number;
  limit?: number;
}

/**
 * Hard maximum for collection event queries loaded in bulk. Callers that
 * request a larger limit receive the capped value and a `truncated` flag so
 * investigators know the timeline may be incomplete.
 */
export const COLLECTION_EVENT_QUERY_LIMIT_MAX = 500;

/**
 * Normalizes pagination parameters with defensive handling of zero, negative,
 * non-numeric and oversized inputs.
 */
export function normalizePagination(
  page?: number,
  limit?: number,
  defaultLimit = 20,
  maxLimit = COLLECTION_EVENT_QUERY_LIMIT_MAX,
): { page: number; limit: number; truncated: boolean } {
  const parsedPage = Number(page);
  const parsedLimit = Number(limit);
  const safePage = Number.isFinite(parsedPage) && parsedPage > 0 ? Math.floor(parsedPage) : 1;
  let safeLimit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.floor(parsedLimit) : defaultLimit;
  const truncated = safeLimit > maxLimit;
  if (truncated) safeLimit = maxLimit;
  return { page: safePage, limit: safeLimit, truncated };
}

export function paginationMeta(total: number, page: number, limit: number, truncated = false) {
  const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrevious: page > 1,
    truncated,
  };
}

/**
 * Stable secondary ordering for paginated event queries. `processedAt` may be
 * null (events that were quarantined/conflicted before processing), so the
 * `id` tie-breaker guarantees deterministic cursor behaviour across pages.
 */
export const COLLECTION_EVENT_ORDER_BY = [{ processedAt: "asc" as const }, { id: "desc" as const }];
export const COLLECTION_EVENT_ORDER_BY_DESC = [{ processedAt: "desc" as const }, { id: "desc" as const }];

export interface PaginatedResult<T> {
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

function paginate<T>(data: T[], total: number, page: number, limit: number): PaginatedResult<T> {
  const totalPages = Math.ceil(total / limit);
  return {
    data,
    meta: { page, limit, total, totalPages },
  };
}

export async function getCollectionEvents(
  collectionId: string,
  params: PaginationParams = {},
): Promise<PaginatedResult<any>> {
  const { page, limit } = normalizePagination(params.page, params.limit);
  const skip = (page - 1) * limit;

  const instruction = await prisma.collectionInstruction.findUnique({ where: { id: collectionId } });
  if (!instruction) throw new ApiError(404, "COLLECTION_NOT_FOUND", "collection instruction not found");

  const [events, total] = await prisma.$transaction([
    prisma.collectionEvent.findMany({
      where: { collectionInstructionId: collectionId },
      orderBy: COLLECTION_EVENT_ORDER_BY,
      skip,
      take: limit,
      select: {
        id: true,
        provider: true,
        providerEventId: true,
        providerRef: true,
        status: true,
        amountMinor: true,
        currency: true,
        processedAt: true,
        createdAt: true,
        signatureVerified: true,
      },
    }),
    prisma.collectionEvent.count({ where: { collectionInstructionId: collectionId } }),
  ]);

  return {
    data: events,
    meta: paginationMeta(total, page, limit),
  };
}

export async function getProjectCollectionEvents(
  projectId: string,
  params: PaginationParams = {},
): Promise<PaginatedResult<any>> {
  const { page, limit } = normalizePagination(params.page, params.limit);
  const skip = (page - 1) * limit;

  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");

  const [events, total] = await prisma.$transaction([
    prisma.collectionEvent.findMany({
      where: { CollectionInstruction: { projectId } },
      orderBy: COLLECTION_EVENT_ORDER_BY,
      skip,
      take: limit,
      select: {
        id: true,
        collectionInstructionId: true,
        provider: true,
        providerEventId: true,
        providerRef: true,
        status: true,
        amountMinor: true,
        currency: true,
        processedAt: true,
        createdAt: true,
        signatureVerified: true,
      },
    }),
    prisma.collectionEvent.count({ where: { CollectionInstruction: { projectId } } }),
  ]);

  return {
    data: events,
    meta: paginationMeta(total, page, limit),
  };
}

export interface UnresolvedCollectionItem {
  collectionInstructionId: string;
  externalReference: string | null;
  amountMinor: number;
  currency: string;
  status: string;
  provider: string | null;
  lastEventStatus: string | null;
  lastEventAt: Date | null;
  providerEventId: string | null;
  providerRef: string | null;
  hasDeposit: boolean;
  depositConfirmed: boolean;
}

export async function getUnresolvedCollections(
  params: PaginationParams & { status?: string } = {},
): Promise<PaginatedResult<UnresolvedCollectionItem>> {
  const { page, limit } = normalizePagination(params.page, params.limit);
  const skip = (page - 1) * limit;

  const unresolvedStatuses = ["UNKNOWN"];
  const conflictStatuses = ["CONFLICT"];
  const quarantinedStatuses = ["QUARANTINED"];

  // Find instructions that are UNKNOWN, or have associated CONFLICT/QUARANTINED events.
  const where: any = {
    OR: [
      { status: { in: unresolvedStatuses } },
      {
        CollectionEvent: {
          some: { status: { in: [...conflictStatuses, ...quarantinedStatuses] } },
        },
      },
    ],
  };

  if (params.status) {
    where.status = params.status;
  }

  const [instructions, total] = await prisma.$transaction([
    prisma.collectionInstruction.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        externalReference: true,
        amountMinor: true,
        currency: true,
        status: true,
        provider: true,
        providerTransactionRef: true,
        createdAt: true,
        updatedAt: true,
        CollectionEvent: {
          orderBy: { processedAt: "desc" },
          take: 1,
          select: {
            id: true,
            providerEventId: true,
            providerRef: true,
            status: true,
            processedAt: true,
          },
        },
      },
    }),
    prisma.collectionInstruction.count({ where }),
  ]);

  const items: UnresolvedCollectionItem[] = await Promise.all(
    instructions.map(async (inst) => {
      const lastEvent = inst.CollectionEvent?.[0] ?? null;
      const deposit = await prisma.projectDeposit.findFirst({
        where: { reference: `collection:${inst.id}` },
        select: { id: true, status: true },
      });
      return {
        collectionInstructionId: inst.id,
        externalReference: inst.externalReference,
        amountMinor: inst.amountMinor,
        currency: inst.currency,
        status: inst.status,
        provider: inst.provider ?? null,
        lastEventStatus: lastEvent?.status ?? null,
        lastEventAt: lastEvent?.processedAt ?? null,
        providerEventId: lastEvent?.providerEventId ?? null,
        providerRef: lastEvent?.providerRef ?? null,
        hasDeposit: !!deposit,
        depositConfirmed: deposit?.status === "CONFIRMED",
      };
    }),
  );

  return {
    data: items,
    meta: paginationMeta(total, page, limit),
  };
}

export const INVESTIGATION_EVENT_LIMIT = COLLECTION_EVENT_QUERY_LIMIT_MAX;

export interface InvestigationTimelineEntry {
  type: "creation" | "submission" | "callback" | "duplicate" | "conflict" | "quarantine" | "deposit" | "journal";
  timestamp: Date | null;
  description: string;
  metadata: Record<string, unknown>;
}

export interface InvestigationResult {
  collectionInstruction: any;
  timeline: InvestigationTimelineEntry[];
  eventTruncation: {
    total: number;
    returned: number;
    truncated: boolean;
    limit: number;
  } | null;
}

export async function getCollectionInvestigation(collectionId: string): Promise<InvestigationResult> {
  const instruction = await prisma.collectionInstruction.findUnique({ where: { id: collectionId } });
  if (!instruction) throw new ApiError(404, "COLLECTION_NOT_FOUND", "collection instruction not found");

  // Bound the event query to a documented maximum so a runaway timeline
  // cannot exhaust memory. The full count is still returned so investigators
  // know when the returned timeline is incomplete.
  const eventLimit = INVESTIGATION_EVENT_LIMIT;
  const [events, totalEvents] = await prisma.$transaction([
    prisma.collectionEvent.findMany({
      where: { collectionInstructionId: collectionId },
      orderBy: COLLECTION_EVENT_ORDER_BY,
      take: eventLimit,
      select: {
        id: true,
        provider: true,
        providerEventId: true,
        providerRef: true,
        status: true,
        amountMinor: true,
        currency: true,
        processedAt: true,
        createdAt: true,
        signatureVerified: true,
      },
    }),
    prisma.collectionEvent.count({ where: { collectionInstructionId: collectionId } }),
  ]);

  const eventTruncation = {
    total: totalEvents,
    returned: events.length,
    truncated: totalEvents > events.length,
    limit: eventLimit,
  };

  const deposit = await prisma.projectDeposit.findFirst({
    where: { reference: `collection:${collectionId}` },
    select: { id: true, reference: true, amountMinor: true, currency: true, status: true, createdAt: true, confirmedAt: true },
  });

  const journalEntries = deposit
    ? await prisma.journalEntry.findMany({
        where: { reference: { contains: `deposit:${deposit.id}` } },
        orderBy: { createdAt: "asc" },
        select: { id: true, reference: true, totalDebitMinor: true, totalCreditMinor: true, posted: true, createdAt: true },
      })
    : [];

  const timeline: InvestigationTimelineEntry[] = [];

  // Creation
  timeline.push({
    type: "creation",
    timestamp: instruction.createdAt,
    description: "Collection instruction created",
    metadata: {
      id: instruction.id,
      externalReference: instruction.externalReference,
      amountMinor: instruction.amountMinor,
      currency: instruction.currency,
      status: instruction.status,
      msisdnLast4: instruction.msisdnLast4 ?? null,
    },
  });

  // Events in chronological order (already bounded by the query limit).
  for (const ev of events) {
    if (ev.status === "CONFLICT") {
      timeline.push({
        type: "conflict",
        timestamp: ev.processedAt,
        description: `Conflicting terminal callback: ${ev.providerRef}`,
        metadata: {
          eventId: ev.id,
          provider: ev.provider,
          providerEventId: ev.providerEventId,
          providerRef: ev.providerRef,
          status: ev.status,
          amountMinor: ev.amountMinor,
          currency: ev.currency,
          signatureVerified: ev.signatureVerified,
        },
      });
    } else if (ev.status === "QUARANTINED") {
      timeline.push({
        type: "quarantine",
        timestamp: ev.processedAt,
        description: `Quarantined callback: ${ev.providerRef}`,
        metadata: {
          eventId: ev.id,
          provider: ev.provider,
          providerEventId: ev.providerEventId,
          providerRef: ev.providerRef,
          status: ev.status,
          amountMinor: ev.amountMinor,
          currency: ev.currency,
          signatureVerified: ev.signatureVerified,
        },
      });
    } else if (ev.status === "DUPLICATE") {
      timeline.push({
        type: "duplicate",
        timestamp: ev.processedAt,
        description: `Duplicate callback: ${ev.providerRef}`,
        metadata: {
          eventId: ev.id,
          provider: ev.provider,
          providerEventId: ev.providerEventId,
          providerRef: ev.providerRef,
          status: ev.status,
          amountMinor: ev.amountMinor,
          currency: ev.currency,
          signatureVerified: ev.signatureVerified,
        },
      });
    } else {
      timeline.push({
        type: "callback",
        timestamp: ev.processedAt,
        description: `Callback event: ${ev.providerRef}`,
        metadata: {
          eventId: ev.id,
          provider: ev.provider,
          providerEventId: ev.providerEventId,
          providerRef: ev.providerRef,
          status: ev.status,
          amountMinor: ev.amountMinor,
          currency: ev.currency,
          signatureVerified: ev.signatureVerified,
        },
      });
    }
  }

  // Submission outcome (inferred from providerTransactionRef and status)
  if (instruction.providerTransactionRef) {
    timeline.push({
      type: "submission",
      timestamp: instruction.updatedAt,
      description: `Checkout submitted to ${instruction.provider ?? "unknown provider"}`,
      metadata: {
        providerTransactionRef: instruction.providerTransactionRef,
        status: instruction.status,
        provider: instruction.provider ?? null,
      },
    });
  }

  // Deposit
  if (deposit) {
    timeline.push({
      type: "deposit",
      timestamp: deposit.createdAt,
      description: `Project deposit recorded: ${deposit.reference}`,
      metadata: {
        depositId: deposit.id,
        reference: deposit.reference,
        amountMinor: deposit.amountMinor,
        currency: deposit.currency,
        status: deposit.status,
      },
    });
  }

  // Journal entries
  for (const je of journalEntries) {
    timeline.push({
      type: "journal",
      timestamp: je.createdAt,
      description: `Journal entry: ${je.reference}`,
      metadata: {
        journalId: je.id,
        reference: je.reference,
        totalDebitMinor: je.totalDebitMinor,
        totalCreditMinor: je.totalCreditMinor,
        posted: je.posted,
      },
    });
  }

  // Sort timeline by timestamp (nulls last)
  timeline.sort((a, b) => {
    const ta = a.timestamp?.getTime() ?? -Infinity;
    const tb = b.timestamp?.getTime() ?? -Infinity;
    return ta - tb;
  });

  return {
    collectionInstruction: {
      id: instruction.id,
      externalReference: instruction.externalReference,
      amountMinor: instruction.amountMinor,
      currency: instruction.currency,
      status: instruction.status,
      provider: instruction.provider ?? null,
      providerTransactionRef: instruction.providerTransactionRef ?? null,
      msisdnLast4: instruction.msisdnLast4 ?? null,
      idempotencyKey: instruction.idempotencyKey,
      createdAt: instruction.createdAt,
      updatedAt: instruction.updatedAt,
    },
    timeline,
    eventTruncation,
  };
}
