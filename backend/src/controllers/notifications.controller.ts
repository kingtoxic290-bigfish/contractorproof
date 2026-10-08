import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import { notificationService } from "../services/notification.service";
import { prisma } from "../repositories/prisma";

function requireUser(req: Request) {
  if (!req.user) {
    throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  }
  return req.user;
}

export async function listNotifications(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = requireUser(req);
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.max(1, Math.min(100, Number(req.query.limit ?? 20)));
    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([
      notificationService.listForUser(actor.id).then((rows) => rows.slice(skip, skip + limit)),
      prisma.notification.count({ where: { recipientUserId: actor.id } }),
    ]);

    sendData(res, {
      notifications,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getUnreadCount(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = requireUser(req);
    const count = await notificationService.unreadCountForUser(actor.id);
    sendData(res, { count });
  } catch (error) {
    next(error);
  }
}

export async function markNotificationRead(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = requireUser(req);
    const notification = await notificationService.markAsRead(req.params.id, actor.id);
    if (!notification) {
      throw new ApiError(404, "NOTIFICATION_NOT_FOUND", "notification not found");
    }
    sendData(res, { notification });
  } catch (error) {
    next(error);
  }
}

export async function markAllNotificationsRead(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const actor = requireUser(req);
    const result = await notificationService.markAllAsRead(actor.id);
    sendData(res, { updated: result.count });
  } catch (error) {
    next(error);
  }
}
