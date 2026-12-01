import { prisma } from "../../repositories/prisma";
import { getOperationalJobStatus } from "./job-runner.service";

function safeCount(p: Promise<number>) { return p.catch(() => -1); }

export async function getOperationalStatus() {
  const dbOk = await prisma.$queryRaw`SELECT 1`.then(() => true).catch(() => false);
  const [jobs, failedWebhooks, pendingReconciliations, processingReconciliations, notificationDeliveryFailures, pendingEmailNotifications] = await Promise.all([
    getOperationalJobStatus().catch(() => ({ recent: [], counts: [], lastSuccessfulRun: null })),
    safeCount((prisma as any).paymentReconciliation.count({ where: { status: "FAILED" } })),
    safeCount((prisma as any).paymentReconciliation.count({ where: { status: "RECEIVED" } })),
    safeCount((prisma as any).paymentReconciliation.count({ where: { status: "PROCESSING" } })),
    safeCount((prisma as any).notification.count({ where: { emailStatus: "FAILED" } })),
    safeCount((prisma as any).notification.count({ where: { emailStatus: "PENDING" } })),
  ]);
  return {
    service: "contractorproof-api",
    timestamp: new Date().toISOString(),
    database: { ok: dbOk },
    backgroundJobs: jobs,
    payments: { failedWebhookReconciliations: failedWebhooks, pendingReconciliations, processingReconciliations },
    notifications: { deliveryFailures: notificationDeliveryFailures, pendingEmailDeliveries: pendingEmailNotifications },
  };
}
