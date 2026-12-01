import {
  createNotification,
  findRecipientNotifications,
  findRecipientUnreadCount,
  markAllRecipientNotificationsAsRead,
  markNotificationAsRead,
  recordEmailOutcome,
} from "../repositories/notification.repository";
import type { CreateNotificationInput } from "../repositories/notification.repository";

export const notificationService = {
  async create(input: CreateNotificationInput) {
    return createNotification(input);
  },

  async listForUser(recipientUserId: string) {
    return findRecipientNotifications(recipientUserId);
  },

  async unreadCountForUser(recipientUserId: string) {
    return findRecipientUnreadCount(recipientUserId);
  },

  async markAsRead(notificationId: string, recipientUserId: string) {
    return markNotificationAsRead(notificationId, recipientUserId);
  },

  async markAllAsRead(recipientUserId: string) {
    return markAllRecipientNotificationsAsRead(recipientUserId);
  },

  async recordEmailOutcome(notificationId: string, input: { status: string; provider?: string; error?: string }) {
    return recordEmailOutcome(notificationId, input) as Promise<any>;
  },
};
