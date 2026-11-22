import { apiRequest } from "../../../services/api/client";
import { isPlainRecord } from "../../shared/query";
import { isUuid } from "../validation";
import type { PublicNotification, NotificationResponse, UnreadCountResponse } from "../../../types/notifications";

type ApiEnvelope<T> = { data: T };

function unwrapNotificationsData(payload: unknown): unknown {
  if (!isPlainRecord(payload) || !isPlainRecord(payload.data)) return undefined;
  return (payload.data as any).notifications;
}
function unwrapUnreadCountData(payload: unknown): unknown {
  if (!isPlainRecord(payload) || !isPlainRecord(payload.data)) return undefined;
  return (payload.data as any).count;
}

export async function listNotifications(filters: { page?: number; limit?: number; read?: "read"|"unread"; category?: string; projectId?: string; type?: string } = {}): Promise<NotificationResponse> {
  const params = new URLSearchParams();
  if (filters.page) params.set("page", String(filters.page));
  if (filters.limit) params.set("limit", String(filters.limit));
  if (filters.read) params.set("read", filters.read);
  if (filters.category) params.set("category", filters.category);
  if (filters.projectId) params.set("projectId", filters.projectId);
  if (filters.type) params.set("type", filters.type);
  const query = params.toString();
  const payload = await apiRequest<ApiEnvelope<{ notifications: PublicNotification[]; pagination: NotificationResponse["pagination"] }>>(query ? `/notifications?${query}` : "/notifications");
  const records = unwrapNotificationsData(payload);
  if (!Array.isArray(records)) throw new Error("The notifications list response is not in a known format.");
  return { notifications: records as any, pagination: (payload.data as any).pagination };
}

export async function getUnreadCount(): Promise<number> {
  const payload = await apiRequest<ApiEnvelope<UnreadCountResponse>>("/notifications/unread-count");
  const count = unwrapUnreadCountData(payload);
  if (typeof count !== "number") throw new Error("The unread count response is not in a known format.");
  return count;
}

export async function markNotificationAsRead(notificationId: string): Promise<PublicNotification> {
  if (!isUuid(notificationId)) throw new Error("A valid notification identifier is required.");
  const payload = await apiRequest<ApiEnvelope<{ notification: PublicNotification }>>(`/notifications/${notificationId}/read`, { method: "PATCH" });
  const notification = (payload.data as any).notification;
  if (!notification || !notification.id) throw new Error("The mark-read response is not in a known format.");
  return notification;
}

export async function markAllNotificationsAsRead(): Promise<{ updated: number }> {
  const payload = await apiRequest<ApiEnvelope<{ updated: number }>>("/notifications/read-all", { method: "PATCH" });
  return (payload.data as any);
}
