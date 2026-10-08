import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../services/api/client";
import {
  listNotifications,
  markAllNotificationsAsRead,
  markNotificationAsRead,
} from "./notificationsApi";

vi.mock("../../../services/api/client", () => ({
  apiRequest: vi.fn(),
}));

const notification = {
  id: "nn-1",
  type: "PROJECT_INVITATION",
  title: "New invitation",
  message: "You have a new project invitation.",
  readAt: null,
  createdAt: "2026-10-06T12:00:00.000Z",
  projectId: null,
  milestoneId: null,
  evidenceId: null,
};

describe("notificationsApi envelopes", () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset();
  });

  it("unwraps a notifications list envelope", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      data: { notifications: [notification], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } },
      meta: {},
    });

    const result = await listNotifications();
    expect(result.notifications).toHaveLength(1);
    expect(result.notifications[0].id).toBe("nn-1");
    expect(apiRequest).toHaveBeenCalledWith("/notifications");
  });

  it("forwards pagination query params", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      data: { notifications: [], pagination: { page: 2, limit: 10, total: 0, totalPages: 0 } },
      meta: {},
    });

    await listNotifications({ page: 2, limit: 10 });
    expect(apiRequest).toHaveBeenCalledWith("/notifications?page=2&limit=10");
  });

  it("unwraps unread count", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ data: { count: 3 }, meta: {} });

    const { getUnreadCount } = await import("./notificationsApi");
    const count = await getUnreadCount();
    expect(count).toBe(3);
  });

  it("marks a notification as read", async () => {
    vi.mocked(apiRequest).mockResolvedValue({
      data: { notification: { ...notification, readAt: "2026-10-06T12:01:00.000Z" } },
      meta: {},
    });

    const result = await markNotificationAsRead("11111111-1111-4111-8111-111111111111");
    expect(result.readAt).not.toBeNull();
    expect(apiRequest).toHaveBeenCalledWith("/notifications/11111111-1111-4111-8111-111111111111/read", { method: "PATCH" });
  });

  it("marks all notifications as read", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ data: { updated: 2 }, meta: {} });

    const result = await markAllNotificationsAsRead();
    expect(result.updated).toBe(2);
    expect(apiRequest).toHaveBeenCalledWith("/notifications/read-all", { method: "PATCH" });
  });

  it("rejects malformed notification identifiers", async () => {
    await expect(markNotificationAsRead("not-a-uuid")).rejects.toThrow("A valid notification identifier is required.");
    expect(apiRequest).not.toHaveBeenCalled();
  });
});
