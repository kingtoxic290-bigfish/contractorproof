import { readFileSync } from "fs";
import path from "path";
import request from "supertest";
import { BlockchainEventType, Role } from "@prisma/client";
import { afterEach, describe, expect, it } from "vitest";
import { app } from "../../src/app";
import { prisma } from "../../src/repositories/prisma";
import {
  assertNoSecrets,
  cleanupQaUsers,
  privileged,
  registerContractor,
  seedProjectWithPolicy,
  uploadEvidence,
} from "./fixtures";

describe("passport and internal verification", () => {
  afterEach(cleanupQaUsers);

  it("returns authenticated derived list/detail envelopes without inventing missing projects", async () => {
    const auditor = await privileged(Role.AUDITOR);
    const list = await request(app)
      .get("/api/v1/passports")
      .set("Authorization", `Bearer ${auditor.token}`);
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.data.passports)).toBe(true);
    expect(list.body).toHaveProperty("meta");
    assertNoSecrets(list.body);

    const detail = await request(app)
      .get("/api/v1/passports/11111111-1111-4111-8111-111111111111")
      .set("Authorization", `Bearer ${auditor.token}`);
    expect(detail.status).toBe(404);
    assertNoSecrets(detail.body);

    const anonymous = await request(app).get("/api/v1/passports");
    expect(anonymous.status).toBe(401);
  });

  it("internal verification enforces authentication, input validation, and access control", async () => {
    const owner = await registerContractor();
    const auditor = await privileged(Role.AUDITOR);
    const stranger = await registerContractor("Stranger");
    const { project, milestone } = await seedProjectWithPolicy(owner.contractorId);
    const bytes = Buffer.from("passport-bytes");
    const upload = await uploadEvidence(owner.token, milestone.id, bytes, "public.txt");
    const versionId = upload.body.data.evidence.currentVersionId as string;
    await prisma.blockchainEvent.create({
      data: {
        projectId: project.id,
        eventType: BlockchainEventType.VERIFICATION,
        logicalKey: `${BlockchainEventType.VERIFICATION}:${project.id}:${versionId}`,
        referenceId: versionId,
        evidenceHash: upload.body.data.evidence.sha256,
        txHash: `0x${"cd".repeat(32)}`,
        blockNumber: 12,
      },
    });

    const unauthenticated = await request(app)
      .post("/api/v1/verification")
      .field("evidenceVersionId", versionId)
      .attach("file", bytes, "public.txt");
    expect(unauthenticated.status).toBe(401);

    const missing = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .attach("file", bytes, "public.txt");
    expect(missing.status).toBe(400);

    const malformed = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceVersionId", "not-a-uuid")
      .attach("file", bytes, "public.txt");
    expect(malformed.status).toBe(400);

    const unknown = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceVersionId", "11111111-1111-4111-8111-111111111111")
      .attach("file", bytes, "public.txt");
    expect(unknown.status).toBe(404);
    assertNoSecrets(unknown.body);

    const forbidden = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${stranger.token}`)
      .field("evidenceId", upload.body.data.evidence.id)
      .attach("file", bytes, "public.txt");
    expect(forbidden.status).toBe(403);
    assertNoSecrets(forbidden.body, [owner.email, stranger.email]);

    const match = await request(app)
      .post("/api/v1/verification")
      .set("Authorization", `Bearer ${auditor.token}`)
      .field("evidenceVersionId", versionId)
      .attach("file", bytes, "public.txt");
    expect(match.status).toBe(200);
    expect(match.body.data.verification.status).toBe("MATCH");
    expect(match.body.data.verification.source).toBe("INTERNAL");
    assertNoSecrets(match.body, [owner.email]);
  });

  it("frontend passport and verification clients do not invent trust or security scores", () => {
    const frontendRoot = path.resolve(__dirname, "../../../frontend/src");
    const passportsApi = readFileSync(
      path.join(frontendRoot, "features/passports/api/passportsApi.ts"),
      "utf8",
    );
    const verificationTypes = readFileSync(
      path.join(frontendRoot, "features/verification/types.ts"),
      "utf8",
    );
    expect(passportsApi).toMatch(/apiRequest<unknown>\("\/passports"\)/);
    expect(passportsApi).toMatch(/apiRequest<unknown>\(`\/passports\/\$\{encodeURIComponent\(projectId\)\}`\)/);
    expect(passportsApi).not.toMatch(/trustScore|securityScore|99\.8%|100% verified/);
    expect(verificationTypes).toMatch(/MATCH.*MISMATCH.*PENDING.*UNAVAILABLE/s);
    expect(verificationTypes).not.toMatch(/trustScore|securityScore|VERIFIED/);

    const pages = [
      readFileSync(path.join(frontendRoot, "features/passports/pages/PassportsPage.tsx"), "utf8"),
      readFileSync(
        path.join(frontendRoot, "features/passports/pages/PassportDetailPage.tsx"),
        "utf8",
      ),
      readFileSync(path.join(frontendRoot, "features/passports/types.ts"), "utf8"),
    ].join("\n");
    expect(pages).not.toMatch(/trustScore|securityScore|complianceScore|99\.8%|100% verified|files safe/);
    expect(pages).not.toMatch(/MISMATCH\s*→\s*MATCH|PENDING\s*→\s*CONFIRMED/);
  });
});
