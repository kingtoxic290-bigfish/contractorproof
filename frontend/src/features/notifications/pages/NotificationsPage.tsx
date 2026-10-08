import { useEffect, useState } from "react";
import { formatRelativeTime } from "../../../utils/format";
import { useNavigate } from "react-router-dom";
import { useNotifications } from "../hooks/useNotifications";
import { isUuid } from "../validation";

export function NotificationsPage() {
  const { loading, notifications, unreadCount, load, markAsRead, markAllAsRead } = useNotifications();
  const [showUnreadOnly, setShowUnreadOnly] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    load(1, 50);
  }, [load]);

  const displayed = showUnreadOnly ? notifications.filter((n) => !n.readAt) : notifications;

  const handleClick = (notification: (typeof notifications)[number]) => {
    if (notification.projectId) {
      navigate(`/projects/${notification.projectId}`);
    } else if (notification.milestoneId) {
      navigate(`/milestones/${notification.milestoneId}`);
    } else if (notification.evidenceId) {
      navigate("/evidence");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-serif text-2xl text-stone-900">Notifications</h1>
          <p className="mt-1 text-sm text-stone-500">
            {unreadCount > 0 ? `You have ${unreadCount} unread notification${unreadCount !== 1 ? "s" : ""}` : "No unread notifications"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={showUnreadOnly}
              onChange={(e) => setShowUnreadOnly(e.target.checked)}
              className="rounded border-stone-300 text-[#0f3d3a] focus:ring-[#0f3d3a]"
            />
            Unread only
          </label>
          {unreadCount > 0 ? (
            <button
              type="button"
              className="rounded-md border border-stone-300 bg-white px-3 py-1.5 text-sm font-medium text-stone-800 hover:bg-stone-50"
              onClick={markAllAsRead}
            >
              Mark all read
            </button>
          ) : null}
        </div>
      </div>

      {loading ? (
        <div className="py-8 text-center text-sm text-stone-500">Loading...</div>
      ) : displayed.length === 0 ? (
        <div className="py-8 text-center text-sm text-stone-500">No notifications to show</div>
      ) : (
        <ul className="space-y-2">
          {displayed.map((notification) => (
            <li
              key={notification.id}
              className={`cursor-pointer rounded-md border border-stone-200 bg-white p-4 hover:bg-stone-50 ${
                !notification.readAt ? "border-l-4 border-l-blue-600" : ""
              }`}
              onClick={() => handleClick(notification)}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p
                    className={`text-sm ${
                      !notification.readAt ? "font-semibold text-stone-900" : "font-medium text-stone-700"
                    }`}
                  >
                    {notification.title}
                  </p>
                  <p className="mt-1 text-sm text-stone-500">{notification.message}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-stone-400">
                    <span>{formatRelativeTime(notification.createdAt)}</span>
                    {notification.project ? (
                      <span className="truncate">
                        Project: {notification.project.name}
                        {isUuid(notification.project.id) ? "" : ` (${notification.project.id})`}
                      </span>
                    ) : null}
                    {notification.milestone ? (
                      <span className="truncate">
                        Milestone: {notification.milestone.name}
                        {isUuid(notification.milestone.id) ? "" : ` (${notification.milestone.id})`}
                      </span>
                    ) : null}
                    {notification.evidence ? (
                      <span className="truncate">Evidence: {notification.evidence.fileName}</span>
                    ) : null}
                  </div>
                </div>
                {!notification.readAt ? (
                  <button
                    type="button"
                    className="shrink-0 rounded-md border border-stone-300 bg-white px-2.5 py-1 text-xs font-medium text-[#0f3d3a] hover:bg-stone-50"
                    onClick={(e) => {
                      e.stopPropagation();
                      markAsRead(notification.id);
                    }}
                  >
                    Mark read
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
