import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function read(rel: string) { return fs.readFileSync(path.join(process.cwd(), rel), "utf8"); }

describe("operational reliability safeguards", () => {
  it("background sweep uses durable job runner, overlap prevention, and graceful stop hook", () => {
    const sweep = read("src/services/post-handover/sweep.service.ts");
    expect(sweep).toContain("runDurableJob");
    expect(sweep).toContain("post_handover_notification_sweep");
    expect(sweep).toContain("dedupeKey");
    expect(sweep).toContain("stopPostHandoverSweep");
    expect(sweep).toMatch(/running\s*=\s*false/);
    const runner = read("src/services/ops/job-runner.service.ts");
    expect(runner).toContain("pg_try_advisory_lock");
    expect(runner).toContain("pg_advisory_unlock");
    expect(runner).toContain("operationalJobRun");
    expect(runner).toContain("leaseExpiresAt");
  });

  it("provider timeout is treated as uncertain and requires reconciliation (no blind fail/retry)", () => {
    const payment = read("src/services/payment.service.ts");
    expect(payment).toContain("provider outcome uncertain");
    expect(payment).toContain('status: "UNKNOWN"');
    expect(payment).toContain('state: "PENDING"');
    expect(payment).toContain("reconciliationRequired: true");
    expect(payment).toContain("PROVIDER_TIMEOUT");
    expect(payment).not.toContain('timeoutError = new ApiError(504, "PROVIDER_TIMEOUT", "PROVIDER_TIMEOUT: provider outcome uncertain - do not blindly retry");\n      await tx.paymentAttempt.update({ where: { id: attempt.id }, data: { status: "FAILED"');
  });

  it("webhooks use captured raw body/signature verification and durable dedupe path", () => {
    const app = read("src/app.ts");
    expect(app).toContain("rawBody");
    expect(app).toContain("verify");
    const webhook = read("src/controllers/paymentWebhook.controller.ts");
    expect(webhook).toContain("rawBody(req)");
    expect(webhook).toContain("verifyWebhookSignature");
    expect(webhook).toContain("reconcileByProviderEvent");
    const recon = read("src/services/paymentReconciliation.service.ts");
    expect(recon).toContain("provider_providerEventId");
    expect(recon).toContain('duplicate');
  });

  it("exposes liveness/readiness and ADMIN-only ops status with correlation-safe error logging", () => {
    const health = read("src/controllers/health.controller.ts");
    expect(health).toContain("liveness");
    expect(health).toContain("getReadiness");
    expect(health).toContain("SELECT 1");
    const routes = read("src/routes/ops.routes.ts");
    expect(routes).toContain('authorize("ADMIN")');
    expect(routes).toContain("/status");
    const err = read("src/middleware/errorHandler.ts");
    expect(err).toContain("requestId");
    expect(err).toContain("redactOperational");
    expect(err).toContain("api_error");
  });

  it("payment initiation/submission keep idempotency and transactional claim behavior", () => {
    const payment = read("src/services/payment.service.ts");
    expect(payment).toContain("idempotencyKey");
    expect(payment).toContain("IDEMPOTENCY_MISMATCH");
    expect(payment).toContain("FOR UPDATE");
    expect(payment).toContain("updateMany");
    expect(payment).toContain('DISPUTE_HOLD');
  });
});
