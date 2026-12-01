import { prisma } from "../repositories/prisma";
import { ApiError } from "../http/errors";
import { AzamPayCollectionAdapter } from "../integrations/azampay/AzamPayCollectionAdapter";
import type { CollectionStatus } from "./collection.service";
import { settleCollectionInstruction } from "./collection.service";

export interface CollectionCallbackEvent {
  providerEventId: string;
  providerRef: string;
  status: "ACCEPTED" | "PENDING" | "CONFIRMED" | "FAILED" | "CANCELLATION_PENDING" | "CANCELLED" | "REVERSED" | "UNKNOWN";
  amountMinor: number;
}

export interface CollectionCallbackResult {
  status: "processed" | "duplicate" | "conflict" | "quarantined";
  instruction?: any;
  event?: any;
  settlement?: { settled: boolean; deposit: any } | null;
  message: string;
}

const FINAL_INSTRUCTION_STATES = new Set(["CONFIRMED", "FAILED", "CANCELLED"]);

async function quarantineEvent(
  tx: any,
  input: {
    provider: string;
    providerEventId: string;
    providerRef: string;
    status: "QUARANTINED";
    amountMinor: number;
    currency?: string;
    instructionId?: string | null;
    signatureVerified?: boolean;
  },
) {
  return tx.collectionEvent.create({
    data: {
      collectionInstructionId: input.instructionId,
      provider: input.provider,
      providerEventId: input.providerEventId,
      providerRef: input.providerRef,
      status: "QUARANTINED",
      amountMinor: input.amountMinor,
      currency: input.currency ?? null,
      processedAt: new Date(),
      signatureVerified: input.signatureVerified ?? false,
    },
  });
}

export async function processCollectionCallback(
  adapter: AzamPayCollectionAdapter,
  input: { rawBody: string; signature: string; provider: string },
): Promise<CollectionCallbackResult> {
  const { rawBody, signature, provider } = input;

  // 1. Verify RSA callback signature before trusting any callback content.
  // The result is recorded on every persisted event so investigation metadata
  // can distinguish "callback received" from "callback verified". Historical
  // events created before this flag existed default to false and are never
  // retroactively upgraded: the persistence model simply did not record it.
  const signatureOk = await adapter.verifyWebhookSignatureAsync(rawBody, signature);
  if (!signatureOk) {
    throw new ApiError(401, "INVALID_SIGNATURE", "collection callback signature verification failed");
  }
  const signatureVerified = true;

  // 2. Parse and normalize the provider callback.
  let event: CollectionCallbackEvent;
  try {
    const parsed = adapter.parseWebhook(rawBody) as CollectionCallbackEvent;
    if (!parsed.providerEventId || !parsed.providerRef) {
      throw new ApiError(400, "INVALID_CALLBACK", "callback missing provider reference or event id");
    }
    event = parsed;
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(400, "INVALID_CALLBACK", `unable to parse collection callback: ${String(e?.message ?? e)}`);
  }

  // 3. Correlate the external reference to a collection instruction.
  const instruction = await prisma.collectionInstruction.findUnique({
    where: { externalReference: event.providerRef },
  });
  if (!instruction) {
    // No instruction correlates to this provider reference: quarantine and reject.
    await prisma.$transaction(async (tx) => {
      try {
        await quarantineEvent(tx, {
          provider,
          providerEventId: event.providerEventId,
          providerRef: event.providerRef,
          status: "QUARANTINED",
          amountMinor: event.amountMinor,
          instructionId: null,
          signatureVerified,
        });
      } catch {
        // Dedup on the quarantine row itself: ignore unique constraint collisions.
      }
    });
    throw new ApiError(404, "COLLECTION_NOT_FOUND", "no collection instruction correlates to this provider reference");
  }

  // 4. Validate amount and currency against the instruction.
  if (event.amountMinor !== instruction.amountMinor) {
    await prisma.$transaction(async (tx) => {
      try {
        await quarantineEvent(tx, {
          provider,
          providerEventId: event.providerEventId,
          providerRef: event.providerRef,
          status: "QUARANTINED",
          amountMinor: event.amountMinor,
          currency: instruction.currency,
          instructionId: instruction.id,
          signatureVerified,
        });
      } catch {
        // Ignore unique constraint collisions on duplicate quarantine attempts.
      }
    });
    throw new ApiError(409, "AMOUNT_MISMATCH", "provider event amount does not match collection instruction amount");
  }

  return prisma.$transaction(async (tx) => {
    // 5. Deduplicate provider events by (provider, providerEventId).
    let collectionEvent: any;
    const existingEvent = await tx.collectionEvent.findFirst({
      where: { provider, providerEventId: event.providerEventId },
    });
    if (existingEvent) {
      if (existingEvent.status === "PROCESSED" || existingEvent.status === "DUPLICATE") {
        return { status: "duplicate", instruction, event: existingEvent, settlement: null, message: "duplicate provider event already processed" };
      }
      // A prior attempt crashed mid-processing (event left RECEIVED): reprocess
      // idempotently; settlement is anchored on the deposit reference.
      collectionEvent = existingEvent;
    } else {
      try {
        collectionEvent = await tx.collectionEvent.create({
          data: {
            collectionInstructionId: instruction.id,
            provider,
            providerEventId: event.providerEventId,
            providerRef: event.providerRef,
            status: "RECEIVED",
            amountMinor: event.amountMinor,
            currency: instruction.currency,
            processedAt: new Date(),
            signatureVerified,
          },
        });
      } catch (e: any) {
        if (e?.code !== "P2002") throw e;
        // Concurrent creation: transaction aborted by the unique violation; re-query
        // outside the transaction to locate the winning row.
        const winner = await prisma.collectionEvent.findFirst({
          where: { provider, providerEventId: event.providerEventId },
        });
        if (!winner) throw e;
        if (winner.status === "PROCESSED" || winner.status === "DUPLICATE") {
          return { status: "duplicate", instruction, event: winner, settlement: null, message: "duplicate provider event already processed" };
        }
        collectionEvent = winner;
      }
    }

    const current = await tx.collectionInstruction.findUnique({ where: { id: instruction.id } });
    if (!current) {
      throw new ApiError(404, "COLLECTION_NOT_FOUND", "collection instruction not found");
    }

    // 6. Protect terminal states: never re-settle or reverse a concluded instruction.
    const isTerminal = FINAL_INSTRUCTION_STATES.has(current.status as CollectionStatus);
    if (event.status === "CONFIRMED" && (current.status === "FAILED" || current.status === "CANCELLED")) {
      // Contradictory terminal callback: a later CONFIRMED cannot override an already-recorded FAILED/CANCELLED.
      // Record the conflict for investigation without reversing the existing terminal outcome.
      await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "CONFLICT", processedAt: new Date() } });
      return { status: "conflict", instruction: current, event: { ...collectionEvent, status: "CONFLICT" }, settlement: null, message: "conflicting terminal event: CONFIRMED cannot override existing FAILED/CANCELLED" };
    }
    if (event.status === "FAILED" && current.status === "CONFIRMED") {
      // Contradictory terminal callback: a later FAILED cannot reverse an already-confirmed collection.
      // Record the conflict for investigation without reversing settled funding.
      await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "CONFLICT", processedAt: new Date() } });
      return { status: "conflict", instruction: current, event: { ...collectionEvent, status: "CONFLICT" }, settlement: null, message: "conflicting terminal event: FAILED cannot reverse existing CONFIRMED" };
    }
    if (isTerminal && event.status === current.status) {
      await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "DUPLICATE", processedAt: new Date() } });
      return { status: "duplicate", instruction: current, event: { ...collectionEvent, status: "DUPLICATE" }, settlement: null, message: "provider event already applied to this collection" };
    }

    // 7. Apply verified final outcomes.
    let settlement: { settled: boolean; deposit: any } | null = null;
    if (event.status === "CONFIRMED") {
      const canConfirm = current.status === "PENDING" || current.status === "SUBMITTED" || current.status === "PROVIDER_PENDING" || current.status === "UNKNOWN" || current.status === "CONFIRMED";
      if (!canConfirm) {
        await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "CONFLICT", processedAt: new Date() } });
        throw new ApiError(409, "INVALID_COLLECTION_TRANSITION", `cannot confirm collection from ${current.status}`);
      }
      // Settlement is anchored on the deposit reference so duplicate callbacks cannot credit funding twice.
      settlement = await settleCollectionInstruction({
        id: current.id,
        projectId: current.projectId,
        amountMinor: current.amountMinor,
        currency: current.currency,
        clientId: current.clientId,
      });
      if (current.status !== "CONFIRMED") {
        await tx.collectionInstruction.update({ where: { id: current.id }, data: { status: "CONFIRMED", updatedAt: new Date() } });
      }
      await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "PROCESSED", processedAt: new Date() } });
      return {
        status: current.status === "CONFIRMED" ? "duplicate" : "processed",
        instruction: { ...current, status: "CONFIRMED" },
        event: { ...collectionEvent, status: "PROCESSED" },
        settlement,
        message: current.status === "CONFIRMED" ? "collection already settled; duplicate callback ignored" : "collection confirmed and funding settled",
      };
    }

    if (event.status === "FAILED") {
      const canFail = current.status === "PENDING" || current.status === "SUBMITTED" || current.status === "PROVIDER_PENDING" || current.status === "UNKNOWN";
      if (!canFail) {
        await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "CONFLICT", processedAt: new Date() } });
        throw new ApiError(409, "INVALID_COLLECTION_TRANSITION", `cannot fail collection from ${current.status}`);
      }
      await tx.collectionInstruction.update({ where: { id: current.id }, data: { status: "FAILED", updatedAt: new Date() } });
      await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "PROCESSED", processedAt: new Date() } });
      return {
        status: "processed",
        instruction: { ...current, status: "FAILED" },
        event: { ...collectionEvent, status: "PROCESSED" },
        settlement: null,
        message: "collection failed; no funding settled",
      };
    }

    // 8. Non-final outcomes (PENDING/ACCEPTED/UNKNOWN): record and await final callback.
    if (current.status !== "PROVIDER_PENDING") {
      await tx.collectionInstruction.update({ where: { id: current.id }, data: { status: "PROVIDER_PENDING", updatedAt: new Date() } });
    }
    await tx.collectionEvent.update({ where: { id: collectionEvent.id }, data: { status: "PROCESSED", processedAt: new Date() } });
    return {
      status: "processed",
      instruction: { ...current, status: "PROVIDER_PENDING" },
      event: { ...collectionEvent, status: "PROCESSED" },
      settlement: null,
      message: "collection event received; awaiting final outcome",
    };
  });
}
