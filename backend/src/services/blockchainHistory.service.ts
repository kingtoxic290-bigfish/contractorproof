import { BlockchainEventType, type BlockchainEvent } from "@prisma/client";
import { BlockchainService } from "../blockchain/BlockchainService";
import { blockchainEventRepository } from "../repositories/blockchainEvent.repository";
import type { PublicUser } from "../types";
import {
  assertCanReadProject,
  blockchainEventListWhere,
} from "./access.service";

type ReceiptReader = Pick<BlockchainService, "getSuccessfulTransactionReceipt"> &
  /** Optional so existing injected test readers stay valid. */
  Partial<Pick<BlockchainService, "findRecordedVerification">>;

let createReceiptReader: (() => ReceiptReader) | null = null;

/** Test seam for receipt reconciliation; production uses the configured adapter. */
export function setBlockchainReceiptReaderFactory(factory?: () => ReceiptReader): void {
  createReceiptReader = factory ?? null;
}

function receiptReader(): ReceiptReader {
  return (createReceiptReader ?? (() => new BlockchainService()))();
}

function confirmed(event: { txHash: string | null; blockNumber: number | null }): boolean {
  return Boolean(event.txHash && event.blockNumber != null && event.blockNumber > 0);
}

function toView(event: {
  id: string;
  projectId: string;
  eventType: BlockchainEventType;
  referenceId: string | null;
  txHash: string | null;
  blockNumber: number | null;
  createdAt: Date;
  recordedAt: Date;
}) {
  const isConfirmed = confirmed(event);
  return {
    id: event.id,
    projectId: event.projectId,
    eventType: event.eventType,
    referenceId: event.referenceId,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    confirmationState: isConfirmed ? "CONFIRMED" : "PENDING",
    createdAt: event.createdAt.toISOString(),
    recordedAt: event.recordedAt.toISOString(),
  };
}

/**
 * Recover a pending row that has no transaction hash at all. This is the state
 * production actually produces when a transaction mined and the process died
 * before confirm(): the chain holds the event, the database does not know its
 * hash, so a receipt lookup is impossible.
 *
 * The stable row id is the on-chain eventId, so it is the only recovery key.
 * milestoneId is not persisted on BlockchainEvent and is therefore not
 * re-checked here; eventId, projectId, evidenceHash and actorId are. Fails
 * closed by returning the row unchanged whenever any of those is absent or no
 * confirmed matching event exists.
 */
async function recoverFromEventId(event: BlockchainEvent): Promise<BlockchainEvent> {
  if (event.eventType !== BlockchainEventType.VERIFICATION) return event;
  if (!event.evidenceHash || !event.actorId) return event;
  // Call through the instance: the method needs the service's provider.
  const chain = receiptReader();
  if (!chain.findRecordedVerification) return event;

  const recovered = await chain.findRecordedVerification({
    eventId: event.id,
    projectId: event.projectId,
    evidenceHash: event.evidenceHash,
    actorId: event.actorId,
  });
  if (!recovered) return event;
  if (!recovered.txHash || recovered.blockNumber <= 0) return event;

  return blockchainEventRepository.confirm(event.id, {
    txHash: recovered.txHash,
    blockNumber: recovered.blockNumber,
    evidenceHash: event.evidenceHash,
  });
}

export const blockchainHistoryService = {
  async list(actor: PublicUser, filters: { projectId?: string } = {}) {
    if (filters.projectId) {
      await assertCanReadProject(actor, filters.projectId);
    }
    const events = await blockchainEventRepository.list(blockchainEventListWhere(actor, filters));
    return events.map(toView);
  },

  async reconcile(actor: PublicUser, eventId: string) {
    const event = await blockchainEventRepository.findById(eventId);
    if (!event) {
      return null;
    }
    await assertCanReadProject(actor, event.projectId);

    // A confirmed row is authoritative already; never overwrite or resubmit it.
    if (confirmed(event)) {
      return toView(event);
    }

    // No hash means there is nothing to look up by receipt. This is the state a
    // crash between mining and confirm() leaves behind, so recover it from the
    // stable on-chain eventId rather than reporting it unrecoverable.
    if (!event.txHash) {
      try {
        return toView(await recoverFromEventId(event));
      } catch {
        // A provider failure does not establish that the transaction failed.
        return toView(event);
      }
    }

    try {
      const receipt = await receiptReader().getSuccessfulTransactionReceipt(event.txHash);
      if (!receipt) {
        return toView(event);
      }
      const updated = await blockchainEventRepository.confirm(event.id, {
        txHash: receipt.txHash,
        blockNumber: receipt.blockNumber,
      });
      return toView(updated);
    } catch {
      // A provider failure does not establish that the transaction failed.
      return toView(event);
    }
  },
};
