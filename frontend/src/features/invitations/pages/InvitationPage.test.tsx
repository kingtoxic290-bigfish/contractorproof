import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, afterEach } from "vitest";
import { renderApp } from "../../../tests/renderApp";

afterEach(() => {
  vi.restoreAllMocks();
});

function setupMockFetch(data: Record<string, unknown>) {
  global.fetch = vi.fn(() => {
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ data }),
    } as Response);
  });
}

describe("InvitationPage", () => {
  it("renders valid invitation details and action buttons", async () => {
    setupMockFetch({
      invitation: {
        id: "inv-1",
        projectId: "project-1",
        projectName: "Test Project",
        contractorLegalName: "Test Contractor",
        contractorCrbRegistrationNumber: "CRB-001",
        invitedByName: "Test Client",
        email: "contractor@example.com",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      canAccept: true,
      canReject: true,
      isExpired: false,
      isInvalid: false,
      hasAccount: true,
    });

    renderApp("/invitations/test-token");

    await waitFor(() => {
      expect(screen.getByText("Project Invitation")).toBeDefined();
    });

    expect(screen.getByText("Test Project")).toBeDefined();
    expect(screen.getByText("Test Client")).toBeDefined();
    expect(screen.getByText("Test Contractor")).toBeDefined();
    expect(screen.getByText(/CRB-001/)).toBeDefined();
    expect(screen.getByRole("button", { name: "Accept Invitation" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Reject Invitation" })).toBeDefined();
  });

  it("renders expired invitation state", async () => {
    setupMockFetch({
      invitation: {
        id: "inv-1",
        projectName: "Test Project",
        contractorLegalName: "Test Contractor",
        contractorCrbRegistrationNumber: null,
        invitedByName: "Test Client",
        email: "contractor@example.com",
        status: "EXPIRED",
        expiresAt: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      },
      canAccept: false,
      canReject: false,
      isExpired: true,
      isInvalid: false,
      hasAccount: false,
    });

    renderApp("/invitations/expired-token");

    await waitFor(() => {
      expect(screen.getByText("Invitation Expired")).toBeDefined();
    });

    expect(screen.getByText(/expired on/)).toBeDefined();
  });

  it("renders account creation form when user has no account after accept", async () => {
    const resolution = {
      invitation: {
        id: "inv-1",
        projectName: "Test Project",
        contractorLegalName: "Test Contractor",
        contractorCrbRegistrationNumber: null,
        invitedByName: "Test Client",
        email: "contractor@example.com",
        status: "PENDING",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      canAccept: true,
      canReject: true,
      isExpired: false,
      isInvalid: false,
      hasAccount: false,
    };

    global.fetch = vi.fn((url: string | URL) => {
      const urlString = typeof url === "string" ? url : url.toString();
      if (urlString.includes("/accept")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({ data: { ...resolution, needsAccount: true } }),
        } as Response);
      }
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({ data: resolution }),
      } as Response);
    });

    renderApp("/invitations/new-account-token");

    await waitFor(() => {
      expect(screen.getByText("Project Invitation")).toBeDefined();
    });

    await userEvent.click(screen.getByRole("button", { name: "Accept Invitation" }));

    await waitFor(() => {
      expect(screen.getByText("Create ContractorProof Account")).toBeDefined();
    });

    expect(screen.getByDisplayValue("contractor@example.com")).toBeDefined();
    expect(screen.getByLabelText("Password")).toBeDefined();
    expect(screen.getByLabelText("Confirm Password")).toBeDefined();
  });

  it("shows accepted state for already accepted invitation", async () => {
    setupMockFetch({
      invitation: {
        id: "inv-1",
        projectId: "project-1",
        projectName: "Test Project",
        contractorLegalName: "Test Contractor",
        contractorCrbRegistrationNumber: null,
        invitedByName: "Test Client",
        email: "contractor@example.com",
        status: "ACCEPTED",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      canAccept: false,
      canReject: false,
      isExpired: false,
      isInvalid: false,
      hasAccount: true,
    });

    renderApp("/invitations/accepted-token");

    await waitFor(() => {
      expect(screen.getByText("Invitation Accepted")).toBeDefined();
    });

    expect(screen.getByText("Test Project")).toBeDefined();
    expect(screen.getByRole("link", { name: "Continue to project" })).toHaveAttribute(
      "href",
      "/projects/project-1",
    );
  });

  it("shows rejected state for already rejected invitation", async () => {
    setupMockFetch({
      invitation: {
        id: "inv-1",
        projectName: "Test Project",
        contractorLegalName: "Test Contractor",
        contractorCrbRegistrationNumber: null,
        invitedByName: "Test Client",
        email: "contractor@example.com",
        status: "REJECTED",
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      },
      canAccept: false,
      canReject: false,
      isExpired: false,
      isInvalid: false,
      hasAccount: false,
    });

    renderApp("/invitations/rejected-token");

    await waitFor(() => {
      expect(screen.getByText("Invitation Rejected")).toBeDefined();
    });

    expect(screen.getByText("Test Project")).toBeDefined();
  });
});
