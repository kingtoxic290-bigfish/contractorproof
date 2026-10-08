import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../services/api/auth";
import { ApiError } from "../services/api/errors";
import { loadDashboard } from "../pages/dashboardApi";
import { renderApp, seedSession } from "./renderApp";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../pages/dashboardApi", () => ({
  loadDashboard: vi.fn(),
}));

const createdAt = "2026-09-20T09:30:00.000Z";

function passport(statuses: string[] = ["MATCH", "MISMATCH", "PENDING", "UNAVAILABLE"]) {
  return {
    contractor: { id: "contractor-1", legalName: "Harbor Works Ltd" },
    project: {
      id: "project-1",
      contractorId: "contractor-1",
      name: "Harbor access road",
      contractStatus: "ACTIVE",
      createdAt,
    },
    milestones: [
      {
        id: "milestone-1",
        name: "Groundworks",
        status: "PENDING",
        createdAt,
        evidence: [
          {
            id: "evidence-1",
            milestoneId: "milestone-1",
            status: "PENDING_VERIFICATION",
            createdAt,
            versions: [
              {
                id: "version-1",
                versionNumber: 1,
                sha256: "a".repeat(64),
                createdAt,
                verificationStatus: statuses[statuses.length - 1] ?? null,
                verifications: statuses.map((status, index) => ({
                  id: `verification-${index}`,
                  status,
                  source: "UPLOAD",
                  createdAt: new Date(Date.parse(createdAt) + index * 1000).toISOString(),
                })),
              },
            ],
            attestations: [{ id: "attestation-1", decision: "APPROVED", createdAt }],
          },
        ],
      },
    ],
    blockchainProofs: [
      {
        id: "proof-confirmed",
        eventType: "VERIFICATION",
        referenceId: "version-1",
        txHash: "0x1234",
        blockNumber: 12,
        confirmationState: "CONFIRMED",
        confirmed: true,
        createdAt,
      },
      {
        id: "proof-pending",
        eventType: "ATTESTATION",
        referenceId: "attestation-1",
        txHash: null,
        blockNumber: null,
        confirmationState: "PENDING",
        confirmed: false,
        createdAt,
      },
    ],
  };
}

describe("verification dashboard", () => {
  beforeEach(() => {
    seedSession();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "auditor-1",
      email: "auditor@example.com",
      fullName: "Demo Auditor",
      role: "AUDITOR",
    });
    vi.mocked(loadDashboard).mockReset();
  });

  it("renders real counts, project fields, verification states, activity and proof state", async () => {
    vi.mocked(loadDashboard).mockResolvedValue([passport()]);
    renderApp("/dashboard");

    expect((await screen.findAllByText("Harbor access road")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Harbor Works Ltd").length).toBeGreaterThan(0);
    expect(screen.getByText("Contract status: ACTIVE")).toBeInTheDocument();
    expect(screen.getByText("Groundworks")).toBeInTheDocument();
    expect(screen.getAllByText("MATCH").length).toBeGreaterThan(0);
    expect(screen.getAllByText("MISMATCH").length).toBeGreaterThan(0);
    expect(screen.getAllByText("PENDING").length).toBeGreaterThan(0);
    expect(screen.getAllByText("UNAVAILABLE").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Confirmed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Evidence evidence-1").length).toBeGreaterThan(0);
    expect(screen.getByText("4", { selector: "p" })).toBeInTheDocument();
    expect(screen.queryByText(/trust score|reputation|fraudulent|safe contractor/i)).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Open Project" })).toHaveLength(1);
    for (const link of screen.getAllByRole("link", { name: "Open Project" })) {
      expect(link).toHaveAttribute("href", "/projects/project-1");
    }
  });

  it("shows a genuine zero-data state only when the API returns an empty list", async () => {
    vi.mocked(loadDashboard).mockResolvedValue([]);
    renderApp("/dashboard");

    expect(await screen.findByText("No projects available.")).toBeInTheDocument();
    expect(screen.getByText("No projects are accessible to this account.")).toBeInTheDocument();
    expect(screen.getAllByText("0", { selector: "p" })).toHaveLength(5);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("gives contractors an assigned-work empty state and no create action", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "contractor-user",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    vi.mocked(loadDashboard).mockResolvedValue([]);
    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Contractor Work Dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("No projects have been assigned to you yet.")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Create Project/i })).not.toBeInTheDocument();
  });

  it("starts clients at contractor discovery while keeping project creation available", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-user",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(loadDashboard).mockResolvedValue([]);
    renderApp("/dashboard");

    expect(await screen.findByRole("heading", { name: "Project Management Dashboard" })).toBeInTheDocument();
    expect(await screen.findByText("No projects yet.")).toBeInTheDocument();
    expect(screen.getByText(/Search by contractor name or CRB Registration Number, review the Contractor Passport/)).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Search using the contractor's name or CRB Registration Number." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Search" })).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: /Create Project/i }).some((link) => link.getAttribute("href") === "/projects/new")).toBe(true);
  });

  it("does not show stale pending evidence as a client task after a milestone is verified", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-user",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    const verifiedPassport = passport();
    verifiedPassport.milestones[0].status = "VERIFIED";
    vi.mocked(loadDashboard).mockResolvedValue([verifiedPassport]);

    renderApp("/dashboard");

    await screen.findByRole("heading", { name: "Project Management Dashboard" });
    await screen.findByText("Harbor access road");
    expect(screen.queryByRole("heading", { name: "Action required" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review Evidence" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open Project" })).toHaveAttribute("href", "/projects/project-1");
  });

  it("shows an error rather than zero metrics when the API fails", async () => {
    vi.mocked(loadDashboard).mockRejectedValue(new ApiError(500, "internal server error"));
    renderApp("/dashboard");

    expect(await screen.findByRole("alert")).toHaveTextContent("could not load dashboard records");
    expect(screen.queryByText("No projects available.")).not.toBeInTheDocument();
    expect(screen.queryByText("0", { selector: "p" })).not.toBeInTheDocument();
  });

  it("keeps forbidden users authenticated and explains the authorization state", async () => {
    vi.mocked(loadDashboard).mockRejectedValue(new ApiError(403, "insufficient permission"));
    renderApp("/dashboard");

    expect(await screen.findByRole("alert")).toHaveTextContent("does not have access to dashboard records");
    expect(screen.queryByRole("heading", { name: "Sign in" })).not.toBeInTheDocument();
  });

  it("shows an explicit expired-session message for unauthorized responses", async () => {
    vi.mocked(loadDashboard).mockRejectedValue(new ApiError(401, "unauthenticated"));
    renderApp("/dashboard");

    expect(await screen.findByText("Your sign-in session has expired. Sign in again to load dashboard records.")).toBeInTheDocument();
  });
});