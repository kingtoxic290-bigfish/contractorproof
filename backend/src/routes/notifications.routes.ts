import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import {
  getUnreadCount,
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "../controllers/notifications.controller";

export const notificationsRouter = Router();

notificationsRouter.use(authenticate);
notificationsRouter.get("/", listNotifications);
notificationsRouter.get("/unread-count", getUnreadCount);
notificationsRouter.patch("/:id/read", markNotificationRead);
notificationsRouter.patch("/read-all", markAllNotificationsRead);
