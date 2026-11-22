import { useState, useEffect, useRef } from "react";
import { Bell, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { listNotifications, markAllNotificationsAsRead, markNotificationAsRead, getUnreadCount } from "../api/notificationsApi";
import type { PublicNotification } from "../../../types/notifications";
import { formatRelativeTime } from "../../../utils/format";

function destination(n: PublicNotification & { project?: any; milestone?: any }) {
  if ((n as any).targetPath) return (n as any).targetPath as string;
  if (n.projectId) return `/projects/${n.projectId}`;
  if (n.milestoneId) return `/milestones/${n.milestoneId}`;
  return "/notifications";
}

export function NotificationBell() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<(PublicNotification & { project?: { id: string; name: string } | null; milestone?: { id: string; name: string } | null; evidence?: { id: string; fileName: string } | null })[]>([]);
  const panelRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const load = async () => {
    setLoading(true);
    try {
      const [list, count] = await Promise.all([listNotifications({ limit: 20 }), getUnreadCount()]);
      setNotifications(list.notifications);
      setUnreadCount(count);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { if (open) void load(); }, [open]);
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  const handleMarkAsRead = async (notificationId: string) => {
    await markNotificationAsRead(notificationId);
    setNotifications((prev) => prev.map((n) => (n.id === notificationId ? { ...n, readAt: new Date().toISOString() } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
  };

  const handleMarkAllAsRead = async () => {
    await markAllNotificationsAsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, readAt: new Date().toISOString() })));
    setUnreadCount(0);
  };

  return (
    <div className="relative">
      <button type="button" className="relative inline-flex h-9 w-9 items-center justify-center rounded-md border border-stone-300 bg-white text-stone-800 hover:bg-stone-50" aria-label={t("notifications.title")} onClick={() => setOpen((prev) => !prev)}>
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unreadCount > 0 ? <span className="absolute -right-1 -top-1 inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-red-700 px-1 text-[0.65rem] font-bold leading-none text-white">{unreadCount > 99 ? "99+" : unreadCount}</span> : null}
      </button>
      {open ? (
        <div ref={panelRef} className="absolute right-0 z-30 mt-2 w-96 max-h-[28rem] overflow-y-auto rounded-md border border-stone-200 bg-white shadow-lg">
          <div className="flex items-center justify-between border-b border-stone-200 px-3 py-2">
            <p className="text-sm font-semibold text-stone-900">{t("notifications.title")}</p>
            <div className="flex items-center gap-2">
              <button type="button" className="text-xs font-medium text-ms-primary hover:underline" onClick={() => { setOpen(false); navigate("/notifications"); }}>{t("notifications.openInbox")}</button>
              {unreadCount > 0 ? <button type="button" className="text-xs font-medium text-ms-primary hover:underline" onClick={handleMarkAllAsRead}>{t("notifications.markAllRead")}</button> : null}
              <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-md text-stone-500 hover:bg-stone-100" onClick={() => setOpen(false)} aria-label={t("notifications.close")}><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
            </div>
          </div>
          {loading ? <div className="px-3 py-4 text-sm text-stone-500">{t("notifications.loading")}</div> : notifications.length === 0 ? <div className="px-3 py-4 text-sm text-stone-500">{t("notifications.noNotifications")}</div> : (
            <ul className="divide-y divide-stone-100">{notifications.map((notification) => (
              <li key={notification.id} className={`cursor-pointer px-3 py-2.5 hover:bg-stone-50 ${!notification.readAt ? "bg-blue-50/40" : ""}`}>
                <div className="flex items-start justify-between gap-2" onClick={() => { navigate(destination(notification as any)); setOpen(false); }}>
                  <div className="min-w-0">
                    <p className={`truncate text-sm ${!notification.readAt ? "font-semibold text-stone-900" : "text-stone-700"}`}>{notification.title}</p>
                    <p className="mt-0.5 line-clamp-2 text-xs text-stone-500">{notification.message}</p>
                    <p className="mt-1 text-[0.65rem] text-stone-400">{notification.project?.name ? `${notification.project.name} · ` : ""}{notification.category ? `${notification.category} · ` : ""}{formatRelativeTime(notification.createdAt)}</p>
                  </div>
                  {!notification.readAt ? <button type="button" className="shrink-0 text-xs font-medium text-ms-primary hover:underline" onClick={(event) => { event.stopPropagation(); void handleMarkAsRead(notification.id); }}>Read</button> : null}
                </div>
              </li>
            ))}</ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
