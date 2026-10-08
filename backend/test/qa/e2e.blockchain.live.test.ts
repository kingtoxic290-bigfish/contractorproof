import { randomUUID } from "crypto";
import { BlockchainEventType, Role } from "@prisma/client";
import request from "supertest";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { BlockchainService } from "../../src/blockchain/BlockchainService";
import { BLOCKCHAIN_ERROR_CODES } from "../../src/blockchain/errors";
import {
  blockchainEventRepository,
  buildLogicalKey,
} from "../../src/repositories/blockchainEvent.repository";
import { prisma } from "../../src/repositories/prisma";
import { setBlockchainReceiptReaderFactory } from "../../src/services/blockchainHistory.service";
import { setProofBlockchainWriterFactory } from "../../src/services/proof.service";
import { sha256Buffer } from "../../src/utils/hash";
import {
  assertNoSecrets,
  cleanupQaUsers,
  independentSha256,
  privileged,
  registerContractor,
  seedProjectWithPolicy,
  uploadEvidence,
} from "./fixtures";
import {
  deployContractorProofRegistry,
  ensureLocalHardhat,
  HARDHAT_CHAIN_ID,
  HARDHAT_RPC_URL,
  HARDHAT_TEST_PRIVATE_KEY,
  stopQaHardhat,
} from "./hardhat";

const HASH_A = sha256Buffer(Buffer.from("blockchain-service-bytes"));

/**
 * All live JSON-RPC writes for account #0 live in this single file so parallel
 * Vitest workers cannot race nonces against the same Hardhat signer.
 */
describe.sequential("E2E-029 live Hardhat BlockchainService", () => {
  let live = false;
  let contractAddress = "";

  beforeAll(async () => {
    live = await ensureLocalHardhat();
    if (live) {
      const deployed = await deployContractorProofRegistry();
      contractAddress = deployed.address;
    }
  }, 45_000);

  afterAll(() => {
    // Global setup owns the long-lived node; only stop if this file spawned one.
    stopQaHardhat();
  });

  afterEach(cleanupQaUsers);

  function service() {
    return new BlockchainService({
      rpcUrl: HARDHAT_RPC_URL,
      contractAddress,
      privateKey: HARDHAT_TEST_PRIVATE_KEY,
      chainId: HARDHAT_CHAIN_ID,
      confirmations: 1,
    });
  }

  it("registerProject + recordVerification + recordAttestation on one cached signer", async () => {
    if (!live) {
      expect.fail(
        "local Hardhat RPC was not available (ensureLocalHardhat failed to start or connect)",
      );
    }
    const chain = service();
    const projectId = randomUUID();
    const contractorId = randomUUID();
    const milestoneId = randomUUID();
    const actorId = randomUUID();
    const verificationEventId = randomUUID();
    const attestationEventId = randomUUID();

    const registered = await chain.registerProject({ projectId, contractorId });
    expect(registered.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(registered.blockNumber).toBeGreaterThan(0);
    expect(await chain.projectIsRegistered(projectId)).toBe(true);

    const verification = await chain.recordVerification({
      eventId: verificationEventId,
      projectId,
      milestoneId,
      evidenceHash: HASH_A,
      actorId,
    });
    expect(verification.evidenceHash).toBe(HASH_A);
    expect(verification.eventId).toBe(verificationEventId);
    expect(await chain.eventExists(verificationEventId)).toBe(true);

    const attestation = await chain.recordAttestation({
      eventId: attestationEventId,
      projectId,
      evidenceHash: HASH_A,
      actorId,
      approved: true,
    });
    expect(attestation.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(await chain.eventExists(attestationEventId)).toBe(true);

    const variationEventId = randomUUID();
    const variation = await chain.recordVariation({
      eventId: variationEventId,
      previousEventId: attestationEventId,
      variationReference: randomUUID(),
      actorId,
    });
    expect(variation.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(variation.blockNumber).toBeGreaterThan(0);
    expect(await chain.eventExists(variationEventId)).toBe(true);

    const correctionEventId = randomUUID();
    const correction = await chain.recordCorrection({
      eventId: correctionEventId,
      previousEventId: verificationEventId,
      evidenceHash: HASH_A,
      actorId,
    });
    expect(correction.evidenceHash).toBe(HASH_A);
    expect(correction.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(correction.blockNumber).toBeGreaterThan(0);
    expect(await chain.eventExists(correctionEventId)).toBe(true);

    const disputeEventId = randomUUID();
    const dispute = await chain.recordDispute({
      eventId: disputeEventId,
      previousEventId: verificationEventId,
      actorId,
    });
    expect(dispute.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(dispute.blockNumber).toBeGreaterThan(0);
    expect(await chain.eventExists(disputeEventId)).toBe(true);

    const resolutionEventId = randomUUID();
    const resolution = await chain.recordResolution({
      eventId: resolutionEventId,
      disputeEventId,
      actorId,
    });
    expect(resolution.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(resolution.blockNumber).toBeGreaterThan(0);
    expect(await chain.eventExists(resolutionEventId)).toBe(true);

    await expect(chain.recordVerification({
      eventId: verificationEventId,
      projectId,
      milestoneId,
      evidenceHash: HASH_A,
      actorId,
    })).rejects.toMatchObject({ code: BLOCKCHAIN_ERROR_CODES.DUPLICATE_PROOF });
  });

  it("deploys, records a real proof, and persists CONFIRMED BlockchainEvent fields idempotently", async () => {
    if (!live) {
      expect.fail(
        "local Hardhat RPC was not available (ensureLocalHardhat failed to start or connect)",
      );
    }
    const owner = await registerContractor("Live Chain Owner");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    const bytes = Buffer.from("live-hardhat-evidence-bytes");
    const expectedHash = independentSha256(bytes);
    const upload = await uploadEvidence(owner.token, milestone.id, bytes, "live.txt");
    expect(upload.status).toBe(201);
    expect(upload.body.data.evidence.sha256).toBe(expectedHash);

    const chain = service();
    const registered = await chain.registerProject({
      projectId: project.id,
      contractorId: owner.contractorId,
    });
    expect(registered.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(await chain.projectIsRegistered(project.id)).toBe(true);

    const eventId = randomUUID();
    const proof = await chain.recordProof({
      eventId,
      projectId: project.id,
      milestoneId: milestone.id,
      evidenceHash: expectedHash,
      actorId: owner.userId,
    });

    expect(proof.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(proof.blockNumber).toBeGreaterThan(0);
    expect(proof.evidenceHash).toBe(expectedHash);
    expect(await chain.eventExists(eventId)).toBe(true);

    const versionId = upload.body.data.evidence.currentVersionId as string;
    const { event: pending, created } = await blockchainEventRepository.createPending({
      projectId: project.id,
      eventType: BlockchainEventType.VERIFICATION,
      referenceId: versionId,
      evidenceHash: expectedHash,
      actorId: owner.userId,
    });
    expect(created).toBe(true);
    expect(pending.logicalKey).toBe(
      buildLogicalKey(BlockchainEventType.VERIFICATION, project.id, versionId),
    );
    expect(pending.txHash).toBeNull();

    const confirmed = await blockchainEventRepository.confirm(pending.id, {
      txHash: proof.txHash,
      blockNumber: proof.blockNumber,
      evidenceHash: proof.evidenceHash,
    });
    expect(confirmed.txHash).toBe(proof.txHash);
    expect(confirmed.blockNumber).toBe(proof.blockNumber);

    const retry = await blockchainEventRepository.createPending({
      projectId: project.id,
      eventType: BlockchainEventType.VERIFICATION,
      referenceId: versionId,
      evidenceHash: expectedHash,
      actorId: owner.userId,
    });
    expect(retry.created).toBe(false);
    expect(retry.event.id).toBe(pending.id);

    await expect(
      chain.recordProof({
        eventId,
        projectId: project.id,
        milestoneId: milestone.id,
        evidenceHash: expectedHash,
        actorId: owner.userId,
      }),
    ).rejects.toMatchObject({ code: BLOCKCHAIN_ERROR_CODES.DUPLICATE_PROOF });

    expect(
      await prisma.blockchainEvent.count({
        where: {
          projectId: project.id,
          eventType: BlockchainEventType.VERIFICATION,
          referenceId: versionId,
        },
      }),
    ).toBe(1);
  });

  it("recovers a mined-but-unconfirmed proof by its stable eventId instead of failing forever", async () => {
    if (!live) {
      expect.fail(
        "local Hardhat RPC was not available (ensureLocalHardhat failed to start or connect)",
      );
    }
    const owner = await registerContractor("Crash Recovery Owner");
    const auditor = await privileged(Role.AUDITOR, "Crash Recovery Auditor");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    const bytes = Buffer.from("crash-recovery-live-bytes");
    const expectedHash = independentSha256(bytes);
    const upload = await uploadEvidence(owner.token, milestone.id, bytes, "recovery.txt");
    expect(upload.status).toBe(201);
    const versionId = upload.body.data.evidence.currentVersionId as string;

    const chain = service();
    await chain.registerProject({ projectId: project.id, contractorId: owner.contractorId });

    // Reproduce the production crash state: the pending row exists, the
    // transaction mines, and confirm() never runs.
    const { event: pending } = await blockchainEventRepository.createPending({
      projectId: project.id,
      eventType: BlockchainEventType.VERIFICATION,
      referenceId: versionId,
      evidenceHash: expectedHash,
      actorId: auditor.userId,
    });
    expect(pending.txHash).toBeNull();

    const mined = await chain.recordProof({
      eventId: pending.id,
      projectId: project.id,
      milestoneId: milestone.id,
      evidenceHash: expectedHash,
      actorId: auditor.userId,
    });
    expect(mined.txHash).toMatch(/^0x[0-9a-f]{64}$/i);
    expect(mined.blockNumber).toBeGreaterThan(0);

    // Read-only recovery finds the mined event without submitting anything.
    const recovered = await chain.findRecordedVerification({
      eventId: pending.id,
      projectId: project.id,
      milestoneId: milestone.id,
      evidenceHash: expectedHash,
      actorId: auditor.userId,
    });
    expect(recovered).toEqual({
      txHash: mined.txHash,
      blockNumber: mined.blockNumber,
      evidenceHash: expectedHash,
    });

    // The full application path now confirms the pending row instead of 502ing.
    setProofBlockchainWriterFactory(() => chain);
    try {
      const response = await request(app)
        .post("/api/v1/verification")
        .set("Authorization", `Bearer ${auditor.token}`)
        .field("evidenceVersionId", versionId)
        .attach("file", bytes, "recovery.txt");

      expect(response.status).toBe(200);
      expect(response.body.data.verification.status).toBe("MATCH");
      expect(response.body.data.proof).toMatchObject({
        id: pending.id,
        eventType: "VERIFICATION",
        txHash: mined.txHash,
        blockNumber: mined.blockNumber,
        evidenceHash: expectedHash,
      });
      assertNoSecrets(response.body);
    } finally {
      setProofBlockchainWriterFactory();
    }

    const stored = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stored?.txHash).toBe(mined.txHash);
    expect(stored?.blockNumber).toBe(mined.blockNumber);

    // Reconciliation of the same row is now idempotent and stays CONFIRMED.
    setBlockchainReceiptReaderFactory(() => chain);
    try {
      const first = await request(app)
        .post(`/api/v1/blockchain/${pending.id}/reconcile`)
        .set("Authorization", `Bearer ${owner.token}`);
      expect(first.status).toBe(200);
      expect(first.body.data.event).toMatchObject({
        confirmationState: "CONFIRMED",
        txHash: mined.txHash,
        blockNumber: mined.blockNumber,
      });
    } finally {
      setBlockchainReceiptReaderFactory();
    }

    expect(
      await prisma.blockchainEvent.count({
        where: {
          projectId: project.id,
          eventType: BlockchainEventType.VERIFICATION,
          referenceId: versionId,
        },
      }),
    ).toBe(1);
  });

  it("never confirms a pending row whose on-chain event is absent or does not match", async () => {
    if (!live) {
      expect.fail(
        "local Hardhat RPC was not available (ensureLocalHardhat failed to start or connect)",
      );
    }
    const owner = await registerContractor("No Recovery Owner");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    const bytes = Buffer.from("no-recovery-live-bytes");
    const expectedHash = independentSha256(bytes);
    const upload = await uploadEvidence(owner.token, milestone.id, bytes, "no-recovery.txt");
    expect(upload.status).toBe(201);
    const versionId = upload.body.data.evidence.currentVersionId as string;

    const chain = service();
    await chain.registerProject({ projectId: project.id, contractorId: owner.contractorId });

    const { event: pending } = await blockchainEventRepository.createPending({
      projectId: project.id,
      eventType: BlockchainEventType.VERIFICATION,
      referenceId: versionId,
      evidenceHash: expectedHash,
      actorId: owner.userId,
    });

    // Nothing was ever submitted for this eventId.
    expect(
      await chain.findRecordedVerification({
        eventId: pending.id,
        projectId: project.id,
        milestoneId: milestone.id,
        evidenceHash: expectedHash,
        actorId: owner.userId,
      }),
    ).toBeNull();

    // Reconciliation of an event that never reached the chain stays PENDING.
    setBlockchainReceiptReaderFactory(() => chain);
    try {
      const response = await request(app)
        .post(`/api/v1/blockchain/${pending.id}/reconcile`)
        .set("Authorization", `Bearer ${owner.token}`);
      expect(response.status).toBe(200);
      expect(response.body.data.event).toMatchObject({
        confirmationState: "PENDING",
        txHash: null,
        blockNumber: null,
      });
    } finally {
      setBlockchainReceiptReaderFactory();
    }

    const stillPending = await prisma.blockchainEvent.findUnique({ where: { id: pending.id } });
    expect(stillPending?.txHash).toBeNull();
    expect(stillPending?.blockNumber).toBeNull();

    // Now mine a real event and prove every mismatched argument fails closed.
    const mined = await chain.recordProof({
      eventId: pending.id,
      projectId: project.id,
      milestoneId: milestone.id,
      evidenceHash: expectedHash,
      actorId: owner.userId,
    });
    expect(mined.blockNumber).toBeGreaterThan(0);

    const wrong = [
      { label: "milestoneId", value: randomUUID() },
      { label: "evidenceHash", value: "ab".repeat(32) },
      { label: "actorId", value: randomUUID() },
      { label: "projectId", value: randomUUID() },
    ];
    for (const mismatch of wrong) {
      const result = await chain.findRecordedVerification({
        eventId: pending.id,
        projectId: project.id,
        milestoneId: milestone.id,
        evidenceHash: expectedHash,
        actorId: owner.userId,
        ...(mismatch.label === "milestoneId" ? { milestoneId: mismatch.value } : {}),
        ...(mismatch.label === "projectId" ? { projectId: mismatch.value } : {}),
        ...(mismatch.label === "evidenceHash" ? { evidenceHash: mismatch.value } : {}),
        ...(mismatch.label === "actorId" ? { actorId: mismatch.value } : {}),
      });
      expect(result, `mismatched ${mismatch.label} must not recover`).toBeNull();
    }

    // The exact original arguments still recover.
    expect(
      await chain.findRecordedVerification({
        eventId: pending.id,
        projectId: project.id,
        milestoneId: milestone.id,
        evidenceHash: expectedHash,
        actorId: owner.userId,
      }),
    ).toEqual({
      txHash: mined.txHash,
      blockNumber: mined.blockNumber,
      evidenceHash: expectedHash,
    });
  });

  it("rejects a wrong chain id, empty contract code, and an unauthorized signer", async () => {
    if (!live) {
      expect.fail(
        "local Hardhat RPC was not available (ensureLocalHardhat failed to start or connect)",
      );
    }
    const wrongNetwork = new BlockchainService({
      rpcUrl: HARDHAT_RPC_URL,
      contractAddress,
      privateKey: HARDHAT_TEST_PRIVATE_KEY,
      chainId: 1,
      confirmations: 1,
    });
    await expect(wrongNetwork.assertReadyForWrites()).rejects.toMatchObject({
      code: BLOCKCHAIN_ERROR_CODES.WRONG_NETWORK,
    });

    const { JsonRpcProvider } = await import("ethers");
    const rpc = new JsonRpcProvider(HARDHAT_RPC_URL, {
      chainId: HARDHAT_CHAIN_ID,
      name: "hardhat",
    });
    const eoa = await rpc.getSigner(1);
    const wrongContract = new BlockchainService({
      rpcUrl: HARDHAT_RPC_URL,
      contractAddress: await eoa.getAddress(),
      privateKey: HARDHAT_TEST_PRIVATE_KEY,
      chainId: HARDHAT_CHAIN_ID,
      confirmations: 1,
    });
    await expect(wrongContract.assertReadyForWrites()).rejects.toMatchObject({
      code: BLOCKCHAIN_ERROR_CODES.WRONG_CONTRACT,
    });

    const outsiderKey = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
    const outsider = new BlockchainService({
      rpcUrl: HARDHAT_RPC_URL,
      contractAddress,
      privateKey: outsiderKey,
      chainId: HARDHAT_CHAIN_ID,
      confirmations: 1,
    });
    await expect(
      outsider.registerProject({
        projectId: randomUUID(),
        contractorId: randomUUID(),
      }),
    ).rejects.toMatchObject({ code: BLOCKCHAIN_ERROR_CODES.SIGNER_UNAVAILABLE });
  });
});
