import { prisma } from "./prisma";
import { isNotificationType } from "../types/notifications";
import { HttpError } from "../middleware/errorHandler";

export type CreateNotificationInput = {
  recipientUserId: string;
  type: string;
  title: string;
  message: string;
  projectId?: string | null;
  milestoneId?: string | null;
  evidenceId?: string | null;
};

export async function createNotification(input: CreateNotificationInput) {
  const { recipientUserId, type, title, message, projectId, milestoneId, evidenceId } = input;

  if (!isNotificationType(type)) {
    throw new HttpError(400, "notification type is invalid");
  }

  if (!recipientUserId) {
    throw new HttpError(400, "recipientUserId is required");
  }

  const recipient = await prisma.user.findUnique({
    where: { id: recipientUserId },
    select: { id: true },
  });
  if (!recipient) {
    throw new HttpError(404, "recipient not found");
  }

  let resolvedProjectId: string | null = null;
  let resolvedMilestoneId: string | null = null;
  let resolvedEvidenceId: string | null = null;

  if (projectId) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      select: { id: true },
    });
    if (!project) {
      throw new HttpError(404, "project not found");
    }
    resolvedProjectId = projectId;
  }

  if (milestoneId) {
    const milestone = await prisma.milestone.findUnique({
      where: { id: milestoneId },
      select: { id: true },
    });
    if (!milestone) {
      throw new HttpError(404, "milestone not found");
    }
    resolvedMilestoneId = milestoneId;
  }

  if (evidenceId) {
    const evidence = await prisma.evidence.findUnique({
      where: { id: evidenceId },
      select: { id: true },
    });
    if (!evidence) {
      throw new HttpError(404, "evidence not found");
    }
    resolvedEvidenceId = evidenceId;
  }

  const notification = await prisma.notification.create({
    data: {
      recipientUserId,
      type,
      title: title.trim(),
      message: message.trim(),
      projectId: resolvedProjectId,
      milestoneId: resolvedMilestoneId,
      evidenceId: resolvedEvidenceId,
    },
    include: {
      Project: { select: { id: true, name: true } },
      Milestone: { select: { id: true, name: true } },
      Evidence: { select: { id: true, fileName: true } },
    },
  });

  return notification;
}

export async function findRecipientNotifications(recipientUserId: string) {
  return prisma.notification.findMany({
    where: { recipientUserId },
    include: {
      Project: { select: { id: true, name: true } },
      Milestone: { select: { id: true, name: true } },
      Evidence: { select: { id: true, fileName: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
}

export async function findRecipientUnreadCount(recipientUserId: string) {
  return prisma.notification.count({
    where: { recipientUserId, readAt: null },
  });
}

export async function markNotificationAsRead(notificationId: string, recipientUserId: string) {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });
  if (!notification) {
    return null;
  }
  if (notification.recipientUserId !== recipientUserId) {
    return null;
  }
  return prisma.notification.update({
    where: { id: notificationId },
    data: { readAt: new Date() },
    include: {
      Project: { select: { id: true, name: true } },
      Milestone: { select: { id: true, name: true } },
      Evidence: { select: { id: true, fileName: true } },
    },
  });
}

export async function markAllRecipientNotificationsAsRead(recipientUserId: string) {
  return prisma.notification.updateMany({
    where: { recipientUserId, readAt: null },
    data: { readAt: new Date() },
  });
}

export async function recordEmailOutcome(notificationId: string, input: { status: string; provider?: string; error?: string }) {
  const notification = await prisma.notification.findUnique({
    where: { id: notificationId },
  });
  if (!notification) {
    return null;
  }
  return prisma.notification.update({
    where: { id: notificationId },
    data: {
      emailStatus: input.status as any,
      emailProvider: input.provider || null,
      emailError: input.error || null,
      emailSentAt: input.status === "SENT" ? new Date() : null,
    },
    include: {
      Project: { select: { id: true, name: true } },
      Milestone: { select: { id: true, name: true } },
      Evidence: { select: { id: true, fileName: true } },
    },
  }) as Promise<any>;
}
