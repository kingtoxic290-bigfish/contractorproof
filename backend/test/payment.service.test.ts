import { afterEach, describe, expect, it } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { createPaymentInstruction, approvePaymentInstruction, transitionPaymentInstruction } from "../src/services/payment.service";
import { registerContractor, seedProjectWithPolicy, cleanupQaUsers } from "./qa/fixtures";

describe("payment service foundation", () => {
  afterEach(cleanupQaUsers);

  it("rejects invalid state transition", async () => {
    await expect(transitionPaymentInstruction("00000000-0000-0000-0000-000000000000", "APPROVED")).rejects.toThrow();
  });

  it("requires milestone verified for instruction", async () => {
    const owner = await registerContractor();
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    await expect(
      createPaymentInstruction({
        projectId: project.id,
        milestoneId: milestone.id,
        contractorId: owner.contractorId,
        clientId: owner.userId,
        amountMinor: 100,
        currency: "TZS",
        idempotencyKey: `k-${Date.now()}`,
        requestFingerprint: "fp1",
      }),
    ).rejects.toThrow();
  });
});
