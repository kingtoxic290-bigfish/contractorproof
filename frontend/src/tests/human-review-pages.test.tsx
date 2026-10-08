import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../services/api/client";
import { authApi } from "../services/api/auth";
import { renderApp, seedSession } from "./renderApp";
import { evidenceRecord } from "./fixtures";

/**
 * Integration coverage for the human review workflow pages.
 *
 * Only the HTTP boundary is mocked, so the real parsers, role gates and pages
 * run against the backend's actual `{ data, meta }` envelope.
 */
vi.mock("../services/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../services/api/client")>();
  return { ...actual, apiRequest: vi.fn() };
});

vi.mock("../services/api/auth", () => ({
  authApi: { me: vi.fn(), login: vi.fn(), register: vi.fn() },
}));

const projectId = "11111111-1111-4111-8111-111111111111";
const milestoneId = "22222222-2222-4222-8222-222222222222";
const eventId = "33333333-3333-4333-8333-333333333333";
const versionId = "44444444-4444-4444-8444-444444444444";
const evidenceId = "55555555-5555-4555-8555-555555555555";

function verificationPassports(proofId: string | null = eventId) {
  return [{
    contractor: { id: "contractor-1", legalName: "Demo Contractor" },
    project: {
      id: projectId,
      contractorId: "contractor-1",
      name: "Bridge project",
      contractStatus: "ACTIVE",
      createdAt: "2026-10-01T10:00:00.000Z",
    },
    milestones: [{
      id: milestoneId,
      name: "Foundation",
      status: "PENDING_VERIFICATION",
      createdAt: "2026-10-01T10:00:00.000Z",
      evidence: [{
        id: "evidence-1",
        milestoneId,
        status: "PENDING_VERIFICATION",
        createdAt: "2026-10-01T10:00:00.000Z",
        versions: [{
          id: versionId,
          versionNumber: 1,
          sha256: "a".repeat(64),
          createdAt: "2026-10-01T10:00:00.000Z",
          verificationStatus: "MATCH",
          verifications: [{
            id: "verification-1",
            status: "MATCH",
            source: "INTERNAL",
            createdAt: "2026-10-01T10:00:00.000Z",
          }],
        }],
        attestations: [],
      }],
    }],
    blockchainProofs: proofId ? [{
      id: proofId,
      eventType: "VERIFICATION",
      referenceId: versionId,
      txHash: "0xabc123",
      blockNumber: 7,
      confirmationState: "CONFIRMED",
      confirmed: true,
      createdAt: "2026-10-01T10:00:00.000Z",
    }] : [],
  }];
}

const correctionRecord = {
  id: "correction-1",
  milestoneId,
  originalEventId: "event-1",
  originalProof: {
    id: "event-1",
    eventType: "VERIFICATION",
    referenceId: null,
    txHash: "0xabc123",
    blockNumber: 7,
    confirmationState: "CONFIRMED",
    confirmed: true,
  },
  originalEvidenceVersion: null,
  evidenceId: "evidence-1",
  correctedEvidence: null,
  actorId: "user-client",
  reason: "Photo does not show the completed pour.",
  status: "OPEN",
  blockchainProof: null,
  resolutions: [],
  createdAt: "2026-10-01T10:00:00.000Z",
};

const disputeRecord = {
  id: "dispute-1",
  milestoneId,
  evidenceId: "evidence-1",
  raisedById: "user-client",
  status: "OPEN",
  reason: "The result does not match the site condition.",
  originalEventId: "event-1",
  createdAt: "2026-10-01T10:00:00.000Z",
  updatedAt: "2026-10-01T10:00:00.000Z",
  blockchainProof: null,
  originalProof: {
    id: "event-1",
    eventType: "VERIFICATION",
    referenceId: null,
    txHash: "0xabc123",
    blockNumber: 7,
    confirmationState: "CONFIRMED",
    confirmed: true,
  },
  resolutionProof: null,
  resolutions: [],
};

function route(role: string, payload: Record<string, unknown>) {
  vi.mocked(authApi.me).mockResolvedValue({
    id: `user-${role}`,
    email: `${role.toLowerCase()}@example.com`,
    fullName: `Demo ${role}`,
    role,
  } as never);

  vi.mocked(apiRequest).mockImplementation(async (path: string) => {
    if (path === "/auth/me") {
      return { user: { id: `user-${role}`, email: `${role.toLowerCase()}@example.com`, fullName: `Demo ${role}`, role } } as never;
    }
    if (path.startsWith("/corrections")) return { data: payload, meta: {} } as never;
    if (path.startsWith("/disputes")) return { data: payload, meta: {} } as never;
    if (path === "/passports") return { data: { passports: verificationPassports() }, meta: {} } as never;
    if (path.startsWith("/evidence")) {
      return {
        data: { evidence: [evidenceRecord({ id: "evidence-1", fileName: "site-photo.jpg", milestoneId })] },
        meta: {},
      } as never;
    }
    return {} as never;
  });
}

describe("human review workflow pages", () => {
  beforeEach(() => {
    seedSession();
    vi.mocked(apiRequest).mockReset();
  });

  it("shows a client their corrections with status, reason and timestamps", async () => {
    route("CLIENT", { corrections: [correctionRecord] });
    renderApp(`/corrections?projectId=${projectId}&milestoneId=${milestoneId}`);

    expect(await screen.findByText("Photo does not show the completed pour.")).toBeInTheDocument();
    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.getByText("Raised 2026-10-01T10:00:00.000Z")).toBeInTheDocument();
    // The original blockchain proof is shown as context, not edited.
    expect(screen.getByText(/VERIFICATION · CONFIRMED · block 7/)).toBeInTheDocument();
  });

  it("does not offer correction review actions to a client", async () => {
    route("CLIENT", { corrections: [correctionRecord] });
    renderApp(`/corrections?projectId=${projectId}`);

    await screen.findByText("Photo does not show the completed pour.");

    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
  });

  it("offers review actions to an auditor", async () => {
    route("AUDITOR", { corrections: [correctionRecord] });
    renderApp(`/corrections?projectId=${projectId}`);

    await screen.findByText("Photo does not show the completed pour.");

    expect(screen.getByRole("button", { name: "Start review" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Approve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request correction" })).not.toBeInTheDocument();
  });

  it("lets a contractor see corrections on their own work", async () => {
    route("CONTRACTOR", { corrections: [correctionRecord] });
    renderApp(`/corrections?projectId=${projectId}`);

    expect(await screen.findByText("Photo does not show the completed pour.")).toBeInTheDocument();
    // A contractor may request but not resolve.
    expect(screen.getByRole("button", { name: "Request correction" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("shows disputes with factual status and resolution context", async () => {
    route("CLIENT", { disputes: [disputeRecord] });
    renderApp(`/disputes?projectId=${projectId}&milestoneId=${milestoneId}`);

    expect(await screen.findByText("The result does not match the site condition.")).toBeInTheDocument();
    expect(screen.getByText("OPEN")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Resolve" })).not.toBeInTheDocument();
  });

  it("offers dispute resolution to a procurement officer", async () => {
    route("PROCUREMENT_OFFICER", { disputes: [disputeRecord] });
    renderApp(`/disputes?projectId=${projectId}`);

    await screen.findByText("The result does not match the site condition.");

    expect(screen.getByRole("button", { name: "Resolve" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reject" })).toBeInTheDocument();
  });

  it("never renders a technical MATCH/MISMATCH control on the dispute page", async () => {
    route("ADMIN", { disputes: [disputeRecord] });
    renderApp(`/disputes?projectId=${projectId}`);

    await screen.findByText("The result does not match the site condition.");

    expect(screen.queryByRole("button", { name: /match/i })).not.toBeInTheDocument();
    expect(screen.queryByText(/MISMATCH/)).not.toBeInTheDocument();
  });

  it("requests a correction through the form", async () => {
    const user = userEvent.setup();
    route("CLIENT", { corrections: [] });
    vi.mocked(apiRequest).mockImplementation(async (path: string, init?: { body?: unknown; method?: string }) => {
      if (path === "/auth/me") {
        return { user: { id: "user-CLIENT", email: "client@example.com", fullName: "Demo CLIENT", role: "CLIENT" } } as never;
      }
      if (path === "/corrections" && init?.method === "POST") {
        return { data: { correction: correctionRecord }, meta: {} } as never;
      }
      if (path.startsWith("/corrections")) return { data: { corrections: [] }, meta: {} } as never;
      if (path === "/passports") return { data: { passports: verificationPassports(undefined) }, meta: {} } as never;
      if (path.startsWith("/evidence")) {
        return {
          data: { evidence: [evidenceRecord({ id: "evidence-1", fileName: "site-photo.jpg", milestoneId })] },
          meta: {},
        } as never;
      }
      return {} as never;
    });

    renderApp("/corrections");
    await screen.findByRole("button", { name: "Request correction" });

    await user.type(screen.getByLabelText("Milestone identifier"), milestoneId);
    expect(await screen.findByText("site-photo.jpg")).toBeInTheDocument();
    expect(screen.getByRole("radio")).toBeChecked();
    expect(screen.queryByLabelText("Blockchain event to correct")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "Photo does not show the completed pour.");
    await user.click(screen.getByRole("button", { name: "Request correction" }));

    expect(await screen.findByText(/Correction requested\. Status: OPEN/)).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith("/corrections", {
      method: "POST",
      body: {
        milestoneId,
        originalEventId: eventId,
        reason: "Photo does not show the completed pour.",
        evidenceId: "evidence-1",
      },
    });
  });

  it("shows a clear empty state when no verification proof is eligible", async () => {
    const user = userEvent.setup();
    route("CLIENT", { corrections: [] });
    vi.mocked(apiRequest).mockImplementation(async (path: string) => {
      if (path === "/auth/me") {
        return { user: { id: "user-CLIENT", email: "client@example.com", fullName: "Demo CLIENT", role: "CLIENT" } } as never;
      }
      if (path.startsWith("/corrections")) return { data: { corrections: [] }, meta: {} } as never;
      if (path === "/passports") return { data: { passports: verificationPassports(null) }, meta: {} } as never;
      if (path.startsWith("/evidence")) {
        return { data: { evidence: [evidenceRecord({ id: "evidence-1", fileName: "site-photo.jpg", milestoneId })] }, meta: {} } as never;
      }
      return {} as never;
    });
    renderApp(`/corrections?milestoneId=${milestoneId}`);

    expect(await screen.findByText("No verified record is available for correction for this milestone.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "Missing site context");
    await user.click(screen.getByRole("button", { name: "Request correction" }));
    expect(await screen.findByText("No verified record is available for correction for this milestone.")).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalledWith("/corrections", expect.objectContaining({ method: "POST" }));
  });

  it("uses milestone review context to select a correction record without asking for identifiers", async () => {
    const user = userEvent.setup();
    route("CLIENT", { corrections: [] });
    vi.mocked(apiRequest).mockImplementation(async (path: string, init?: { body?: unknown; method?: string }) => {
      if (path === "/auth/me") {
        return { user: { id: "user-CLIENT", email: "client@example.com", fullName: "Demo CLIENT", role: "CLIENT" } } as never;
      }
      if (path === "/corrections" && init?.method === "POST") {
        return { data: { correction: correctionRecord }, meta: {} } as never;
      }
      if (path.startsWith("/corrections")) return { data: { corrections: [] }, meta: {} } as never;
      if (path === "/passports") return { data: { passports: verificationPassports() }, meta: {} } as never;
      if (path.startsWith("/evidence")) {
        return { data: { evidence: [evidenceRecord({ id: "evidence-1", fileName: "site-photo.jpg", milestoneId })] }, meta: {} } as never;
      }
      return {} as never;
    });

    renderApp(`/corrections?projectId=${projectId}&milestoneId=${milestoneId}&evidenceId=evidence-1&originalEventId=${eventId}`);

    expect(await screen.findByText("site-photo.jpg")).toBeInTheDocument();
    expect(screen.getByRole("radio")).toBeChecked();
    expect(screen.queryByLabelText("Milestone identifier")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Blockchain event to correct")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "The photo needs a wider view.");
    await user.click(screen.getByRole("button", { name: "Request correction" }));

    expect(await screen.findByText(/Correction requested/)).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith("/corrections", {
      method: "POST",
      body: {
        milestoneId,
        originalEventId: eventId,
        reason: "The photo needs a wider view.",
        evidenceId: "evidence-1",
      },
    });
  });

  it("uses review context for a dispute while asking only for the reason", async () => {
    const user = userEvent.setup();
    route("CLIENT", { disputes: [] });
    vi.mocked(apiRequest).mockImplementation(async (path: string, init?: { body?: unknown; method?: string }) => {
      if (path === "/auth/me") {
        return { user: { id: "user-CLIENT", email: "client@example.com", fullName: "Demo CLIENT", role: "CLIENT" } } as never;
      }
      if (path === "/disputes" && init?.method === "POST") {
        return { data: { dispute: disputeRecord }, meta: {} } as never;
      }
      if (path.startsWith("/disputes")) return { data: { disputes: [] }, meta: {} } as never;
      return {} as never;
    });

    renderApp(`/disputes?projectId=${projectId}&milestoneId=${milestoneId}&evidenceId=${evidenceId}&originalEventId=${eventId}`);

    expect(await screen.findByText("This dispute will be linked to the milestone and evidence from your review. Enter the reason for your dispute below.")).toBeInTheDocument();
    expect(screen.queryByLabelText("Milestone identifier")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Evidence identifier (optional)")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Blockchain event identifier (optional)")).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "The submitted record conflicts with the site inspection.");
    await user.click(screen.getByRole("button", { name: "Raise dispute" }));

    expect(await screen.findByText(/Dispute raised/)).toBeInTheDocument();
    expect(apiRequest).toHaveBeenCalledWith("/disputes", {
      method: "POST",
      body: {
        milestoneId,
        reason: "The submitted record conflicts with the site inspection.",
        evidenceId,
        originalEventId: eventId,
      },
    });
  });

  it("keeps reason validation when a verification record is selected", async () => {
    const user = userEvent.setup();
    route("CLIENT", { corrections: [] });
    renderApp(`/corrections?milestoneId=${milestoneId}`);

    expect(await screen.findByText("site-photo.jpg")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Request correction" }));
    expect(await screen.findByText("A reason is required.")).toBeInTheDocument();
    expect(apiRequest).not.toHaveBeenCalledWith("/corrections", expect.objectContaining({ method: "POST" }));
  });
});