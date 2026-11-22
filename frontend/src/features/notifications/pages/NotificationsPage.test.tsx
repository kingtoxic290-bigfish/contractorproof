import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsPage } from "./NotificationsPage";

const load = vi.fn();
const markAsRead = vi.fn();
const markAllAsRead = vi.fn();
let state: any;

vi.mock("../hooks/useNotifications", () => ({
  useNotifications: () => state,
}));

const n = (over: any = {}) => ({ id: "11111111-1111-4111-8111-111111111111", type: "COMMUNICATION_RESPONSE", title: "RFI update", message: "A response was posted.", readAt: null, createdAt: "2026-11-05T10:00:00.000Z", projectId: "p1", milestoneId: null, evidenceId: null, category: "COMMUNICATION", targetPath: "/projects/p1/communications/c1", project: { id: "p1", name: "Alpha" }, ...over });

describe("NotificationsPage", () => {
  beforeEach(() => {
    load.mockReset(); markAsRead.mockReset(); markAllAsRead.mockReset();
    state = { loading: false, notifications: [n(), n({ id: "22222222-2222-4222-8222-222222222222", title: "Read one", readAt: "2026-11-05T10:01:00.000Z", category: "PROGRAMME", targetPath: "/revisions/r1/review" })], unreadCount: 1, pagination: null, load, markAsRead, markAllAsRead };
  });

  it("renders inbox with project/category context and unread count", async () => {
    render(<MemoryRouter><NotificationsPage /></MemoryRouter>);
    expect(await screen.findByRole("heading", { name: "Project Inbox" })).toBeInTheDocument();
    expect(screen.getByText(/1 unread notification/i)).toBeInTheDocument();
    expect(screen.getByText("RFI update")).toBeInTheDocument();
    expect(screen.getAllByText(/Project: Alpha/i).length).toBeGreaterThan(0);
  });

  it("applies read/category filters and marks as read", async () => {
    const user = userEvent.setup();
    render(<MemoryRouter><NotificationsPage /></MemoryRouter>);
    await screen.findByText("RFI update");
    await user.selectOptions(screen.getByLabelText("Read filter"), "unread");
    expect(load).toHaveBeenCalled();
    await user.selectOptions(screen.getByLabelText("Category filter"), "COMMUNICATION");
    expect(load).toHaveBeenCalled();
    await user.click(screen.getAllByRole("button", { name: "Mark read" })[0]);
    expect(markAsRead).toHaveBeenCalledWith("11111111-1111-4111-8111-111111111111");
  });
});
