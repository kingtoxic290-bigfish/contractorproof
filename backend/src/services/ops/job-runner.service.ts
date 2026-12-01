import crypto from "node:crypto";
import { prisma } from "../../repositories/prisma";

function safeError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/(password|secret|token|consumer_key|authorization)=[^&\s,]+/gi, "$1=[REDACTED]").slice(0, 1000);
}

export async function runDurableJob(input: {
  jobKey: string;
  trigger?: string;
  dedupeKey?: string | null;
  leaseMs?: number;
  fn: (ctx: { runId: string; leaseOwner: string }) => Promise<Record<string, unknown> | void>;
}): Promise<{ status: "SUCCEEDED" | "FAILED" | "SKIPPED"; runId?: string; summary?: Record<string, unknown>; error?: string }> {
  const leaseMs = Math.max(30_000, input.leaseMs ?? 10 * 60_000);
  const leaseOwner = `${process.pid}:${crypto.randomUUID()}`;
  const now = new Date();
  const leaseExpiresAt = new Date(now.getTime() + leaseMs);

  const lockKey = [...input.jobKey].reduce((a, c) => ((a * 33) ^ c.charCodeAt(0)) >>> 0, 5381);
  const locked = await prisma.$queryRaw<{ pg_try_advisory_lock: boolean }[]>`SELECT pg_try_advisory_lock(${lockKey}::int) AS pg_try_advisory_lock`;
  if (!locked?.[0]?.pg_try_advisory_lock) {
    return { status: "SKIPPED", summary: { reason: "lock_not_acquired", jobKey: input.jobKey } };
  }

  let runId: string | undefined;
  try {
    if (input.dedupeKey) {
      const existing = await (prisma as any).operationalJobRun.findUnique({ where: { jobKey_dedupeKey: { jobKey: input.jobKey, dedupeKey: input.dedupeKey } } }).catch(() => null);
      if (existing && existing.status === "SUCCEEDED") {
        return { status: "SKIPPED", runId: existing.id, summary: { reason: "dedupe_succeeded", dedupeKey: input.dedupeKey } };
      }
      if (existing) {
        const stale = existing.status === "RUNNING" && existing.leaseExpiresAt && new Date(existing.leaseExpiresAt) < now;
        if (existing.status === "FAILED" || stale) {
          const updated = await (prisma as any).operationalJobRun.update({ where: { id: existing.id }, data: { status: "RUNNING", startedAt: now, finishedAt: null, leaseOwner, leaseExpiresAt, attempt: (existing.attempt ?? 1) + 1, errorMessage: null, trigger: input.trigger ?? "scheduler" } });
          runId = updated.id;
        } else if (existing.status === "RUNNING") {
          return { status: "SKIPPED", runId: existing.id, summary: { reason: "already_running", dedupeKey: input.dedupeKey } };
        } else {
          runId = existing.id;
        }
      }
    }
    if (!runId) {
      const run = await (prisma as any).operationalJobRun.create({ data: { jobKey: input.jobKey, trigger: input.trigger ?? "scheduler", status: "RUNNING", startedAt: now, leaseOwner, leaseExpiresAt, attempt: 1, dedupeKey: input.dedupeKey ?? null } });
      runId = run.id;
    }
    const summary = (await input.fn({ runId: runId!, leaseOwner })) ?? {};
    await (prisma as any).operationalJobRun.update({ where: { id: runId }, data: { status: "SUCCEEDED", finishedAt: new Date(), leaseOwner: null, leaseExpiresAt: null, summary, errorMessage: null } });
    return { status: "SUCCEEDED", runId, summary };
  } catch (e) {
    const error = safeError(e);
    if (runId) await (prisma as any).operationalJobRun.update({ where: { id: runId }, data: { status: "FAILED", finishedAt: new Date(), leaseOwner: null, leaseExpiresAt: null, errorMessage: error } }).catch(() => null);
    return { status: "FAILED", runId, error };
  } finally {
    await prisma.$queryRaw`SELECT pg_advisory_unlock(${lockKey}::int)`.catch(() => null);
  }
}

export async function getOperationalJobStatus(jobKey?: string) {
  const where = jobKey ? { jobKey } : {};
  const [recent, counts, lastSuccess] = await Promise.all([
    (prisma as any).operationalJobRun.findMany({ where, orderBy: { startedAt: "desc" }, take: 20 }).catch(() => []),
    (prisma as any).operationalJobRun.groupBy({ by: ["jobKey", "status"], where, _count: { _all: true } }).catch(() => []),
    (prisma as any).operationalJobRun.findFirst({ where: { ...where, status: "SUCCEEDED" }, orderBy: { finishedAt: "desc" } }).catch(() => null),
  ]);
  return { recent, counts, lastSuccessfulRun: lastSuccess ? { jobKey: lastSuccess.jobKey, finishedAt: lastSuccess.finishedAt, runId: lastSuccess.id } : null };
}
