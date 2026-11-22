import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatRelativeTime } from "../../../utils/format";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../hooks/useNotifications";

function destination(n: any) {
  if (n?.targetPath) return n.targetPath as string;
  if (n?.projectId) return `/projects/${n.projectId}`;
  if (n?.milestoneId) return `/milestones/${n.milestoneId}`;
  return "/notifications";
}

export function NotificationsPage() {
  const { t } = useTranslation();
  const { loading, notifications, unreadCount, load, markAsRead, markAllAsRead } = useNotifications();
  const [readFilter, setReadFilter] = useState<""|"read"|"unread">("");
  const [category, setCategory] = useState("");
  const navigate = useNavigate();

  useEffect(() => { void load({ page: 1, limit: 50, read: readFilter || undefined, category: category || undefined }); }, [load, readFilter, category]);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="font-serif text-2xl text-stone-900">{t("notifications.projectInbox")}</h1>
          <p className="mt-1 text-sm text-stone-500">{unreadCount > 0 ? t("notifications.unreadCount", { count: unreadCount, plural: unreadCount !== 1 ? "s" : "" }) : t("notifications.noUnreadNotifications")}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select aria-label={t("notifications.readFilter")} className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm" value={readFilter} onChange={(e)=>setReadFilter(e.target.value as any)}>
            <option value="">{t("notifications.all")}</option><option value="unread">{t("notifications.unread")}</option><option value="read">{t("notifications.read")}</option>
          </select>
          <select aria-label={t("notifications.categoryFilter")} className="rounded-md border border-stone-300 bg-white px-2 py-1.5 text-sm" value={category} onChange={(e)=>setCategory(e.target.value)}>
            <option value="">{t("notifications.allCategories")}</option><option value="COMMUNICATION">{t("notifications.categoryCommunications")}</option><option value="PROGRAMME">{t("notifications.categoryProgramme")}</option><option value="SITE_OPERATIONS">{t("notifications.categorySiteOperations")}</option><option value="PAYMENT">{t("notifications.categoryPayments")}</option>
          </select>
          {unreadCount > 0 ? <button type="button" className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-50" onClick={markAllAsRead}>{t("notifications.markAllReadBtn")}</button> : null}
        </div>
      </div>

      {loading ? <div className="py-8 text-center text-sm text-stone-500">{t("notifications.loadingNotifications")}</div> : notifications.length === 0 ? <div className="py-8 text-center text-sm text-stone-500">{t("notifications.noNotificationsToShow")}</div> : (
        <ul className="space-y-2">{notifications.map((notification) => (
          <li key={notification.id} className={`cursor-pointer rounded-md border border-stone-200 bg-white p-4 hover:bg-stone-50 ${!notification.readAt ? "border-l-4 border-l-blue-600" : ""}`} onClick={() => navigate(destination(notification))}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className={`text-sm ${!notification.readAt ? "font-semibold text-stone-900" : "font-medium text-stone-700"}`}>{notification.title}</p>
                <p className="mt-1 text-sm text-stone-500">{notification.message}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
                  <span>{formatRelativeTime(notification.createdAt)}</span>
                  {notification.project ? <span className="truncate">{t("notifications.projectLabel")} {notification.project.name}</span> : null}
                  {notification.category ? <span>{notification.category}</span> : null}
                </div>
              </div>
              {!notification.readAt ? <button type="button" className="shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-ms-primary hover:bg-stone-50" onClick={(e) => { e.stopPropagation(); void markAsRead(notification.id); }}>{t("notifications.markRead")}</button> : null}
            </div>
          </li>
        ))}</ul>
      )}
    </div>
  );
}
