import { useState, useCallback } from "react";
import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead } from "../api/notificationsApi";
import type { PublicNotification } from "../../../types/notifications";

export function useNotifications() {
  const [loading, setLoading] = useState(false);
  const [notifications, setNotifications] = useState<(PublicNotification & { project?: { id: string; name: string } | null; milestone?: { id: string; name: string } | null; evidence?: { id: string; fileName: string } | null })[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);

  const load = useCallback(async (page = 1, limit = 20) => {
    setLoading(true);
    try {
      const [list, count] = await Promise.all([
        listNotifications({ page, limit }),
        import("../api/notificationsApi").then((m) => m.getUnreadCount()),
      ]);
      setNotifications(list.notifications);
      setUnreadCount(count);
      setPagination(list.pagination);
    } finally {
      setLoading(false);
    }
  }, []);

  const markAsRead = useCallback(async (notificationId: string) => {
    await markNotificationAsRead(notificationId);
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, readAt: new Date().toISOString() } : n)),
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));
  }, []);

  const markAllAsRead = useCallback(async () => {
    await markAllNotificationsAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
    setUnreadCount(0);
  }, []);

  return { loading, notifications, unreadCount, pagination, load, markAsRead, markAllAsRead };
}
