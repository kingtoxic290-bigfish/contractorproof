import { apiRequest } from "../../../services/api/client";
import { isPlainRecord } from "../../shared/query";
import { isUuid } from "../validation";
import type { PublicNotification, NotificationResponse, UnreadCountResponse } from "../../../types/notifications";

type ApiEnvelope<T> = { data: T };

function unwrapNotificationsData(payload: unknown): unknown {
  if (!isPlainRecord(payload) || !isPlainRecord(payload.data)) {
    return undefined;
  }
  return payload.data.notifications;
}

function unwrapUnreadCountData(payload: unknown): unknown {
  if (!isPlainRecord(payload) || !isPlainRecord(payload.data)) {
    return undefined;
  }
  return payload.data.count;
}

export async function listNotifications(filters: {
  page?: number;
  limit?: number;
} = {}): Promise<NotificationResponse> {
  const params = new URLSearchParams();
  if (filters.page) {
    params.set("page", String(filters.page));
  }
  if (filters.limit) {
    params.set("limit", String(filters.limit));
  }
  const query = params.toString();
  const payload = await apiRequest<ApiEnvelope<{ notifications: PublicNotification[]; pagination: NotificationResponse["pagination"] }>>(
    query ? `/notifications?${query}` : "/notifications",
  );
  const records = unwrapNotificationsData(payload);
  if (!Array.isArray(records)) {
    throw new Error("The notifications list response is not in a known format.");
  }
  const notifications = records.map((record) => ({
    ...record,
    createdAt: record.createdAt,
    readAt: record.readAt,
  }));
  return {
    notifications,
    pagination: payload.data.pagination,
  };
}

export async function getUnreadCount(): Promise<number> {
  const payload = await apiRequest<ApiEnvelope<UnreadCountResponse>>("/notifications/unread-count");
  const count = unwrapUnreadCountData(payload);
  if (typeof count !== "number") {
    throw new Error("The unread count response is not in a known format.");
  }
  return count;
}

export async function markNotificationAsRead(notificationId: string): Promise<PublicNotification> {
  if (!isUuid(notificationId)) {
    throw new Error("A valid notification identifier is required.");
  }
  const payload = await apiRequest<ApiEnvelope<{ notification: PublicNotification }>>(`/notifications/${notificationId}/read`, {
    method: "PATCH",
  });
  const notification = payload.data.notification;
  if (!notification || !notification.id) {
    throw new Error("The mark-read response is not in a known format.");
  }
  return notification;
}

export async function markAllNotificationsAsRead(): Promise<{ updated: number }> {
  const payload = await apiRequest<ApiEnvelope<{ updated: number }>>("/notifications/read-all", {
    method: "PATCH",
  });
  return payload.data;
}
