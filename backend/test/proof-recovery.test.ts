import { BlockchainEventType, Role } from "@prisma/client";
import request from "supertest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app";
import { BLOCKCHAIN_ERROR_CODES, BlockchainError } from "../src/blockchain/errors";
import { blockchainEventRepository } from "../src/repositories/blockchainEvent.repository";
import { prisma } from "../src/repositories/prisma";
import { setProofBlockchainWriterFactory } from "../src/services/proof.service";
import {
  assertNoSecrets,
  cleanupQaUsers,
  privileged,
  registerContractor,
  seedProjectWithPolicy,
  uploadEvidence,
} from "./qa/fixtures";

/**
 * C1 crash recovery: a transaction mined but the process died before
 * blockchainEventRepository.confirm() ran. The registry then reports
 * "event already recorded", which used to surface as a permanent 502.
 *
 * These tests use an injected writer so the recovery branch can be driven
 * deterministically. The real-chain half of the same path is covered by
 * test/qa/e2e.blockchain.live.test.ts.
 */
const RECOVERED_TX = `0x${"9a".repeat(32)}`;
const RECOVERED_BLOCK = 77;

describe("pending BlockchainEvent recovery from an already-recorded chain event", () => {
  afterEach(async () => {
    setProofBlockchainWriterFactory();
    await cleanupQaUsers();
  });

  async function scenario() {
    const owner = await registerContractor("Recovery Owner");
    const auditor = await privileged(Role.AUDITOR, "Recovery Auditor");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    const bytes = Buffer.from("crash-recovery-evidence-bytes");
    const upload = await uploadEvidence(owner.token, milestone.id, bytes, "recovery.txt");
    expect(upload.status).toBe(201);
    const version = upload.body.data.evidence.currentVersion;
    return { owner, auditor, project, milestone, bytes, version };
  }

  function writer(overrides: {
    recordProof: () => Promise<never> | Promise<{
      txHash: string;
      blockNumber: number;
      evidenceHash: string;
      eventId: string;
      contractAddress: string;
    }>;
    findRecordedVerification?: (input: { eventId: string }) => Promise<{
      txHash: string;
      blockNumber: number;
      evidenceHash: string;
    } | null>;
  }) {
    const recordProof = vi.fn(overrides.recordProof);
    const findRecordedVerification = vi.fn(
      overrides.findRecordedVerification ?? (async () => null),
    );
    setProofBlockchainWriterFactory(() => ({
      isConfigured: () => true,
      canWrite: () => true,
      projectIsRegistered: async () => true,
      registerProject: async () => ({
        txHash: `0x${"11".repeat(32)}`,
        blockNumber: 1,
        evidenceHash: "",
        eventId: "project",
        contractAddress: "0x0000000000000000000000000000000000000001",
      }),
      recordProof,
      recordAttestation: async () => {
        throw new Error("unused");
      },
      recordCorrection: async () => {
        throw new Error("unused");
      },
      recordDispute: async () => {
        throw new Error("unused");
      },
      recordResolution: async () => {
        throw new Error("unused");
      },
      recordVariation: async () => {
        throw new Error("unused");
      },
      findRecordedVerification,
    }));
    return { recordProof, findRecordedVerification };
  }

  /** Reproduce the production crash state: row exists, txHash is null. */
  async function pendingRow(projectId: string, versionId: string, evidenceHash: string, actorId: string) {
    const { event } = await blockchainEventRepository.createPending({
      projectId,
      eventType: BlockchainEventType.VERIFICATION,
      referenceId: versionId,
      evidenceHash,
      actorId,
    });
    expect(event.txHash).toBeNull();
    expect(event.blockNumber).toBeNull();
    return event;
  }

  const duplicate = () =>
    Promise.reject(
      new BlockchainError(
        BLOCKCHAIN_ERROR_CODES.DUPLICATE_PROOF,
        "proof event already recorded",
      ),
    );

  it("confirms an existing pending row from the chain event instead of failing forever", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const pending = await pendingRow(project.id, version.id, version.sha256, auditor.userId);

    const { recordProof, findRecordedVerification } = writer({
      recordProof: duplicate,
      findRecordedVerification: async () => ({
        txHash: RECOVERED_TX,
        blockNumber: RECOVERED_BLOCK,
        evidenceHash: version.sha256,
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(200);
    expect(response.body.data.verification.status).toBe("MATCH");
    expect(response.body.data.proof).toMatchObject({
      id: pending.id,
      eventType: "VERIFICATION",
      txHash: RECOVERED_TX,
      blockNumber: RECOVERED_BLOCK,
      evidenceHash: version.sha256,
    });
    assertNoSecrets(response.body);

    // Recovery must look the event up by the row's own stable id, not resubmit.
    expect(findRecordedVerification).toHaveBeenCalledTimes(1);
    expect(findRecordedVerification.mock.calls[0][0]).toMatchObject({
      eventId: pending.id,
      projectId: project.id,
      milestoneId: expect.any(String),
      evidenceHash: version.sha256,
      actorId: auditor.userId,
    });
    expect(recordProof).toHaveBeenCalledTimes(1);

    const stored = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stored?.txHash).toBe(RECOVERED_TX);
    expect(stored?.blockNumber).toBe(RECOVERED_BLOCK);
    expect(stored?.evidenceHash).toBe(version.sha256);
  });

  it("does not confirm when the chain holds no matching event", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const pending = await pendingRow(project.id, version.id, version.sha256, auditor.userId);

    const { findRecordedVerification } = writer({
      recordProof: duplicate,
      findRecordedVerification: async () => null,
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe(BLOCKCHAIN_ERROR_CODES.DUPLICATE_PROOF);
    expect(response.body.data).toBeUndefined();
    expect(findRecordedVerification).toHaveBeenCalledTimes(1);

    const stored = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stored?.txHash).toBeNull();
    expect(stored?.blockNumber).toBeNull();
  });

  it("does not confirm when the recovered evidence hash does not match", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const pending = await pendingRow(project.id, version.id, version.sha256, auditor.userId);

    writer({
      recordProof: duplicate,
      findRecordedVerification: async () => ({
        txHash: RECOVERED_TX,
        blockNumber: RECOVERED_BLOCK,
        evidenceHash: "cd".repeat(32),
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe(BLOCKCHAIN_ERROR_CODES.EVENT_MISMATCH);

    const stored = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stored?.txHash).toBeNull();
    expect(stored?.blockNumber).toBeNull();
  });

  it("keeps normal verification working and does not attempt recovery", async () => {
    const { auditor, bytes, version } = await scenario();
    const { recordProof, findRecordedVerification } = writer({
      recordProof: async (input) => ({
        txHash: `0x${"22".repeat(32)}`,
        blockNumber: 2,
        evidenceHash: input.evidenceHash,
        eventId: input.eventId,
        contractAddress: "0x0000000000000000000000000000000000000001",
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(200);
    expect(response.body.data.proof.txHash).toBe(`0x${"22".repeat(32)}`);
    expect(response.body.data.proof.blockNumber).toBe(2);
    expect(recordProof).toHaveBeenCalledTimes(1);
    expect(findRecordedVerification).not.toHaveBeenCalled();
  });

  it("never resubmits or reconciles an already confirmed row", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const pending = await pendingRow(project.id, version.id, version.sha256, auditor.userId);
    await blockchainEventRepository.confirm(pending.id, {
      txHash: `0x${"22".repeat(32)}`,
      blockNumber: 2,
      evidenceHash: version.sha256,
    });

    const { recordProof, findRecordedVerification } = writer({
      recordProof: duplicate,
      findRecordedVerification: async () => ({
        txHash: RECOVERED_TX,
        blockNumber: RECOVERED_BLOCK,
        evidenceHash: version.sha256,
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(200);
    expect(response.body.data.proof.txHash).toBe(`0x${"22".repeat(32)}`);
    expect(response.body.data.proof.blockNumber).toBe(2);
    expect(recordProof).not.toHaveBeenCalled();
    expect(findRecordedVerification).not.toHaveBeenCalled();
  });

  it("leaves MISMATCH unchained and never attempts recovery", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const { recordProof, findRecordedVerification } = writer({
      recordProof: duplicate,
      findRecordedVerification: async () => ({
        txHash: RECOVERED_TX,
        blockNumber: RECOVERED_BLOCK,
        evidenceHash: version.sha256,
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", Buffer.from("different bytes entirely"), "tampered.txt");

    expect(response.status).toBe(200);
    expect(response.body.data.verification.status).toBe("MISMATCH");
    expect(response.body.data.proof).toBeNull();
    expect(recordProof).not.toHaveBeenCalled();
    expect(findRecordedVerification).not.toHaveBeenCalled();
    expect(
      await prisma.blockchainEvent.count({ where: { projectId: project.id } }),
    ).toBe(0);
  });

  it("stays fail-closed when a non-duplicate chain failure occurs", async () => {
    const { auditor, project, bytes, version } = await scenario();
    const pending = await pendingRow(project.id, version.id, version.sha256, auditor.userId);

    const { findRecordedVerification } = writer({
      recordProof: () =>
        Promise.reject(
          new BlockchainError(
            BLOCKCHAIN_ERROR_CODES.TRANSACTION_FAILED,
            "blockchain transaction failed",
          ),
        ),
      findRecordedVerification: async () => ({
        txHash: RECOVERED_TX,
        blockNumber: RECOVERED_BLOCK,
        evidenceHash: version.sha256,
      }),
    });

    const response = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceId", version.evidenceId)
      .attach("file", bytes, "recovery.txt");

    expect(response.status).toBe(502);
    expect(response.body.error.code).toBe(BLOCKCHAIN_ERROR_CODES.TRANSACTION_FAILED);
    // Recovery is reserved for an on-chain duplicate only.
    expect(findRecordedVerification).not.toHaveBeenCalled();

    const stored = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stored?.txHash).toBeNull();
    expect(stored?.blockNumber).toBeNull();
  });
});
