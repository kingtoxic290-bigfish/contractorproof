import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMilestone, listProjectMilestones } from "../features/milestones/api/milestonesApi";
import {
  assignProjectContractor,
  createProject,
  getProject,
  listProjectLifecycleHistory,
  listProjects,
  transitionProjectLifecycle,
} from "../features/projects/api/projectsApi";
import { authApi } from "../services/api/auth";
import { ApiError } from "../services/api/errors";
import { listContractors } from "../features/contractors/api/contractorsApi";
import { listEvidence } from "../features/evidence/api/evidenceApi";
import { createVerification } from "../features/verification/api/verificationApi";
import { listVerificationHistory } from "../features/verification/api/verificationHistoryApi";
import { contractorRecord, evidenceRecord, milestoneRecord, projectRecord, verificationRecord } from "./fixtures";
import { renderApp, seedSession } from "./renderApp";
import { useEvidence } from "../features/evidence/hooks/useEvidence";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../features/projects/api/projectsApi", () => ({
  listProjects: vi.fn(),
  getProject: vi.fn(),
  createProject: vi.fn(),
  assignProjectContractor: vi.fn(),
  listProjectLifecycleHistory: vi.fn(() => Promise.resolve([])),
  transitionProjectLifecycle: vi.fn(),
}));

vi.mock("../features/invitations/api/invitationsApi", () => ({
  createProjectInvitation: vi.fn(),
  listProjectInvitations: vi.fn().mockResolvedValue([]),
  resendProjectInvitation: vi.fn(),
}));

vi.mock("../features/milestones/api/milestonesApi", () => ({
  listProjectMilestones: vi.fn(),
  getMilestone: vi.fn(),
  listMilestoneHistory: vi.fn(() => Promise.resolve([])),
  transitionMilestone: vi.fn(),
}));

vi.mock("../features/contractors/api/contractorsApi", () => ({
  listContractors: vi.fn(),
  getContractor: vi.fn(),
}));

vi.mock("../features/evidence/api/evidenceApi", () => ({
  listEvidence: vi.fn(),
}));

vi.mock("../features/evidence/hooks/useEvidence", () => ({
  useEvidence: vi.fn(() => ({ status: "success", records: [], error: null, retry: vi.fn() })),
}));

// The milestone execution summary counts recorded review events, and the
// lifecycle panel reads recorded lifecycle transitions. They are mocked here so
// the project page never reaches the network.
vi.mock("../features/verification/api/attestationApi", () => ({
  listAttestations: vi.fn(() => Promise.resolve([])),
  createAttestation: vi.fn(),
}));

vi.mock("../features/verification/api/verificationApi", () => ({
  createVerification: vi.fn(),
}));

vi.mock("../features/verification/api/verificationHistoryApi", () => ({
  listVerificationHistory: vi.fn(() => Promise.resolve([])),
}));

vi.mock("../features/corrections/api/correctionsApi", () => ({
  listCorrections: vi.fn(() => Promise.resolve([])),
}));

vi.mock("../features/disputes/api/disputesApi", () => ({
  listDisputes: vi.fn(() => Promise.resolve([])),
}));

const bridge = projectRecord({
  id: "11111111-1111-4111-8111-111111111111",
  name: "Bridge deck",
  contractStatus: "ACTIVE",
});
const road = projectRecord({
  id: "22222222-2222-4222-8222-222222222222",
  name: "Coastal road",
  contractStatus: "DRAFT",
});
const assignedContractor = contractorRecord({
  id: "contractor-1",
  legalName: "Harbor Works Ltd",
});
const replacementContractor = contractorRecord({
  id: "contractor-2",
  legalName: "Replacement Contractor Ltd",
});

describe("projects", () => {
  beforeEach(() => {
    seedSession();
    vi.mocked(listContractors).mockResolvedValue([assignedContractor]);
    vi.mocked(listEvidence).mockResolvedValue([]);
    vi.mocked(createVerification).mockReset();
    vi.mocked(createVerification).mockResolvedValue(verificationRecord({
      status: "MATCH",
      proof: {
        id: "verification-proof",
        eventType: "VERIFICATION",
        txHash: "0xconfirmed",
        blockNumber: 1,
        evidenceHash: "a".repeat(64),
      },
    }));
    vi.mocked(listVerificationHistory).mockResolvedValue([]);
    vi.mocked(useEvidence).mockImplementation(() => ({
      status: "empty",
      records: [],
      error: null,
      retry: vi.fn(),
    }) as ReturnType<typeof useEvidence>);
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-2",
      email: "auditor@example.com",
      fullName: "Demo Auditor",
      role: "AUDITOR",
    });
  });

  it("shows a loading state", async () => {
    vi.mocked(listProjects).mockReturnValue(new Promise(() => undefined));
    renderApp("/projects");
    expect(await screen.findByText("Loading project information...")).toBeInTheDocument();
  });

  it("renders one project and exact status text", async () => {
    vi.mocked(listProjects).mockResolvedValue([bridge]);
    renderApp("/projects");
    expect(await screen.findByText("Bridge deck")).toBeInTheDocument();
    expect(screen.getAllByText("ACTIVE").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Not provided").length).toBeGreaterThan(0);
    expect(screen.queryByText(/98%/)).not.toBeInTheDocument();
  });

  it("renders multiple projects", async () => {
    vi.mocked(listProjects).mockResolvedValue([bridge, road]);
    renderApp("/projects");
    expect(await screen.findByText("Bridge deck")).toBeInTheDocument();
    expect(screen.getByText("Coastal road")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "View project" })).toHaveLength(2);
  });

  it("shows an empty state", async () => {
    vi.mocked(listProjects).mockResolvedValue([]);
    renderApp("/projects");
    expect(await screen.findByText("No projects available for review.")).toBeInTheDocument();
  });

  it("shows an API error", async () => {
    vi.mocked(listProjects).mockRejectedValue(new ApiError(500, "internal server error"));
    renderApp("/projects");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("handles unauthorized access", async () => {
    vi.mocked(listProjects).mockRejectedValue(new ApiError(401, "missing bearer token"));
    renderApp("/projects");
    expect(await screen.findByText("You need to sign in to view this information.")).toBeInTheDocument();
  });

  it("renders project detail fields from the API", async () => {
    vi.mocked(getProject).mockResolvedValue(bridge);
    vi.mocked(listProjectMilestones).mockResolvedValue([]);
    renderApp("/projects/11111111-1111-4111-8111-111111111111");
    expect((await screen.findAllByText("Bridge deck")).length).toBeGreaterThan(0);
    expect(await screen.findByText("No milestones available.")).toBeInTheDocument();
    expect(screen.getAllByText("Not provided").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "View Project Passport" })).toHaveAttribute("href", "/passports/11111111-1111-4111-8111-111111111111");
    expect(screen.queryByText("No invitations have been sent for this project.")).not.toBeInTheDocument();
  });

  it("shows the assigned client to contractors and hides project-management controls", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "assigned-contractor-user",
      email: "contractor@example.com",
      fullName: "Assigned Contractor",
      role: "CONTRACTOR",
    });
    vi.mocked(getProject).mockResolvedValue({ ...bridge, clientName: "City Client" });
    vi.mocked(listProjectMilestones).mockResolvedValue([]);
    renderApp("/projects/11111111-1111-4111-8111-111111111111");

    expect((await screen.findAllByText("City Client")).length).toBeGreaterThan(0);
    expect(screen.getByText(/This project was assigned to your contractor account/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Manage milestones" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create Project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Invitations" })).not.toBeInTheDocument();
  });

  it("shows the existing invite action to the owning client for an assigned contractor", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({ ...bridge, clientId: "client-1" });
    vi.mocked(listProjectMilestones).mockResolvedValue([]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Invitations" })).toBeInTheDocument();
    expect(await screen.findByLabelText("Contractor account email")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Invite Contractor" })).toBeDisabled();
  });

  it("does not offer assignment confirmation for an already assigned project", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(listContractors).mockResolvedValue([assignedContractor, replacementContractor]);
    vi.mocked(getProject).mockResolvedValue(bridge);
    renderApp("/projects/11111111-1111-4111-8111-111111111111");

    expect((await screen.findAllByText(/✓ Assigned/)).length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Assign Contractor" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Contractor")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm Assignment" })).not.toBeInTheDocument();
    expect(assignProjectContractor).not.toHaveBeenCalled();
    expect(screen.getAllByRole("link", { name: "View Contractor Passport" })).toHaveLength(1);
    expect(screen.getAllByRole("link", { name: "View Project Passport" })).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /View assigned contractor Passport/i })).not.toBeInTheDocument();
  });

  it("keeps assignment available when a project has no assigned contractor", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(listContractors).mockResolvedValue([assignedContractor]);
    vi.mocked(getProject).mockResolvedValue({ ...bridge, contractorId: "", contractorName: "" });

    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Assign Contractor" })).toBeInTheDocument();
    expect(screen.getByLabelText("Contractor")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm Assignment" })).toBeInTheDocument();
  });

  it("puts the current milestone and submitted evidence at the center of project detail", async () => {
    const milestone = milestoneRecord({
      id: "33333333-3333-4333-8333-333333333333",
      name: "Frontend development",
      status: "PENDING_VERIFICATION",
      projectId: bridge.id,
    });
    const submittedEvidence = evidenceRecord({
      id: "55555555-5555-4555-8555-555555555555",
      milestoneId: milestone.id,
      fileName: "ABDU LI KASSIMU KIMOLO.docx",
      status: "PENDING_VERIFICATION",
    });
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({ ...bridge, clientId: "client-1", lifecycleStatus: "IN_PROGRESS" });
    vi.mocked(listProjectMilestones).mockResolvedValue([milestone]);
    vi.mocked(useEvidence).mockImplementation(() => ({
      status: "success",
      records: [submittedEvidence],
      error: null,
      retry: vi.fn(),
    }) as ReturnType<typeof useEvidence>);

    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Project progress" })).toBeInTheDocument();
    expect(screen.getByText("0 of 1 milestones verified")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Current milestone" })).toHaveTextContent("Frontend development");
    expect(screen.getAllByText(/ABDU LI KASSIMU KIMOLO\.docx/).length).toBeGreaterThan(0);
    expect(screen.getByText("1 evidence record")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review Evidence" })).toHaveAttribute(
      "href",
      `/milestones/${milestone.id}/review`,
    );
    expect(screen.getByRole("region", { name: "Next action" })).toHaveTextContent("Review the submitted evidence and its integrity result.");
    for (const identifier of [milestone.id, submittedEvidence.id]) {
      const renderedIdentifiers = screen.queryAllByText(identifier);
      expect(renderedIdentifiers.every((node) => node.closest("details")?.open === false)).toBe(true);
    }
  });

  it("surfaces the project story before technical audit details", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({ ...bridge, clientId: "client-1", lifecycleStatus: "IN_PROGRESS" });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({
        id: "33333333-3333-4333-8333-333333333333",
        name: "Frontend development",
        status: "IN_PROGRESS",
        projectId: bridge.id,
      }),
    ]);

    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Project story" })).toBeInTheDocument();
    const projectStory = screen.getByRole("region", { name: "Project story" });
    expect(within(projectStory).getByRole("heading", { name: "Project progress" })).toBeInTheDocument();
    expect(within(projectStory).getByRole("region", { name: "Current milestone" })).toBeInTheDocument();
    expect(within(projectStory).getByRole("region", { name: "Next action" })).toBeInTheDocument();
    const technicalDetails = screen.getAllByText("Technical details & audit history")[0];
    expect(projectStory.compareDocumentPosition(technicalDetails) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("loads project milestones with exact status text", async () => {
    vi.mocked(getProject).mockResolvedValue(bridge);
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "11111111-1111-4111-8111-111111111111", name: "Foundation", status: "FAILED", projectId: "11111111-1111-4111-8111-111111111111" }),
    ]);
    renderApp("/projects/11111111-1111-4111-8111-111111111111");
    expect((await screen.findAllByText("Foundation")).length).toBeGreaterThan(0);
    // Scoped to this milestone's own card. Elsewhere on the page the lifecycle
    // panel labels its execution-readiness counts, which legitimately uses the
    // word "Verified" without describing this milestone.
    const milestoneList = screen.getByRole("region", { name: "Milestones" });
    const milestone = within(milestoneList).getAllByText("FAILED")[0].closest("li");
    expect(milestone).not.toBeNull();
    const card = within(milestone as HTMLElement);
    expect(card.getAllByText("FAILED").length).toBeGreaterThan(0);
    expect(card.queryByText("Verified")).not.toBeInTheDocument();
    expect(card.queryByText("Complete")).not.toBeInTheDocument();
  });

  it("creates a project from the backend-backed form", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-3",
      email: "contractor@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(createProject).mockResolvedValue({
      ...bridge,
      id: "33333333-3333-4333-8333-333333333333",
      name: "New bridge",
    });
    renderApp("/projects/new");

    await screen.findByLabelText("Project name");
    await user.type(screen.getByLabelText("Project name"), "New bridge");
    await user.type(screen.getByLabelText("Description"), "Bridge description");
    await user.selectOptions(screen.getByLabelText("Assigned Contractor"), "contractor-1");
    await user.click(screen.getByRole("button", { name: "Create Project and Assign Contractor" }));

    expect(await screen.findByText("Project created and assigned to Harbor Works Ltd.")).toBeInTheDocument();
    expect(vi.mocked(createProject)).toHaveBeenCalledWith({
      name: "New bridge",
      contractorId: "contractor-1",
      description: "Bridge description",
    });
  });

  it("shows a validation error when the project name is missing", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-3",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CLIENT",
    });
    renderApp("/projects/new");

    await screen.findByRole("button", { name: "Create Project and Assign Contractor" });
    await user.click(screen.getByRole("button", { name: "Create Project and Assign Contractor" }));

    expect(await screen.findByText("Project name is required.")).toBeInTheDocument();
  });

  it("does not expose project creation to a contractor", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-4",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    renderApp("/projects");

    expect(await screen.findByRole("heading", { name: "My Assigned Projects" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create Project" })).not.toBeInTheDocument();
  });

  it("blocks a contractor who navigates directly to project creation", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-5",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    renderApp("/projects/new");

    expect(await screen.findByRole("heading", { name: "Access denied" })).toBeInTheDocument();
    expect(screen.queryByLabelText("Project name")).not.toBeInTheDocument();
  });

  it("shows a not-found state for a missing project", async () => {
    vi.mocked(getProject).mockRejectedValue(new ApiError(404, "project not found"));
    vi.mocked(listProjectMilestones).mockRejectedValue(new ApiError(404, "project not found"));
    renderApp("/projects/missing");
    expect((await screen.findAllByText("The requested record was not found.")).length).toBeGreaterThan(0);
  });

  it("shows a complete project action when all milestones are verified and the caller is the owner", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "UNDER_FINAL_REVIEW",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    vi.mocked(transitionProjectLifecycle).mockResolvedValue({
      project: { id: bridge.id, lifecycleStatus: "COMPLETED" },
      historyEntry: {
        id: "history-1",
        projectId: bridge.id,
        sequence: 1,
        previousStatus: "UNDER_FINAL_REVIEW",
        newStatus: "COMPLETED",
        actorName: "Demo Client",
        actorRole: "CLIENT",
        isBaseline: false,
        reason: null,
        createdAt: "2026-09-24T08:00:00.000Z",
      },
    });
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("button", { name: "Complete project" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Complete project" }));
    expect(vi.mocked(transitionProjectLifecycle)).toHaveBeenCalledWith(bridge.id, "COMPLETED", undefined);
    expect(await screen.findByText("Project completed. Recorded state: Completed.")).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Project completed" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Project Completed ✓" })).toBeInTheDocument();
    expect(screen.getByText("Completed 24 Sept 2026, 11:00")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete project" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Finish execution" })).not.toBeInTheDocument();
    expect(vi.mocked(getProject).mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(vi.mocked(listProjectLifecycleHistory).mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole("link", { name: "View Contractor Passport" })).toHaveAttribute(
      "href",
      `/contractors/${bridge.contractorId}/passport`,
    );
  });

  it("shows the backend transition error and keeps the project active when completion fails", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "UNDER_FINAL_REVIEW",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    vi.mocked(transitionProjectLifecycle).mockRejectedValue(new Error("Project completion was rejected."));

    renderApp(`/projects/${bridge.id}`);

    await user.click(await screen.findByRole("button", { name: "Complete project" }));

    expect(await screen.findByText("Project completion was rejected.")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Project completed" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Complete project" })).toBeInTheDocument();
  });

  it("hides the complete project action when milestones are not all verified", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "UNDER_FINAL_REVIEW",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "PENDING_VERIFICATION", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByText("Project lifecycle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete project" })).not.toBeInTheDocument();
  });

  it("hides the complete project action for a non-owner client", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "other-client",
      email: "other@example.com",
      fullName: "Other Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "UNDER_FINAL_REVIEW",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByText("Project lifecycle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete project" })).not.toBeInTheDocument();
  });

  it("shows the final-review action from execution complete when readiness and owner checks pass", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "EXECUTION_COMPLETE",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Next action" })).toBeInTheDocument();
    expect(screen.getAllByText("Submit for final review").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Submit for final review" })).toHaveAttribute(
      "href",
      `/projects/${bridge.id}#project-lifecycle`,
    );
    expect(screen.getByRole("button", { name: "Submit for final review" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Submit for final review" }));
    expect(transitionProjectLifecycle).toHaveBeenCalledWith(bridge.id, "UNDER_FINAL_REVIEW", undefined);
  });

  it("exposes the existing lifecycle path from project start through completion", async () => {
    const user = userEvent.setup();
    vi.mocked(transitionProjectLifecycle).mockReset();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "CREATED",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    const statuses = ["IN_PROGRESS", "EXECUTION_COMPLETE", "UNDER_FINAL_REVIEW", "COMPLETED"] as const;
    for (const [index, lifecycleStatus] of statuses.entries()) {
      vi.mocked(transitionProjectLifecycle).mockResolvedValueOnce({
        project: { id: bridge.id, lifecycleStatus },
        historyEntry: {
          id: `history-${index}`,
          projectId: bridge.id,
          sequence: index + 1,
          previousStatus: index === 0 ? "CREATED" : statuses[index - 1],
          newStatus: lifecycleStatus,
          actorName: "Demo Client",
          actorRole: "CLIENT",
          isBaseline: false,
          reason: null,
          createdAt: "2026-09-24T08:00:00.000Z",
        },
      });
    }

    renderApp(`/projects/${bridge.id}`);

    await user.click(await screen.findByRole("button", { name: "Start project" }));
    await user.click(await screen.findByRole("button", { name: "Finish execution" }));
    await user.click(await screen.findByRole("button", { name: "Submit for final review" }));
    await user.click(await screen.findByRole("button", { name: "Complete project" }));

    expect(transitionProjectLifecycle).toHaveBeenNthCalledWith(1, bridge.id, "IN_PROGRESS", undefined);
    expect(transitionProjectLifecycle).toHaveBeenNthCalledWith(2, bridge.id, "EXECUTION_COMPLETE", undefined);
    expect(transitionProjectLifecycle).toHaveBeenNthCalledWith(3, bridge.id, "UNDER_FINAL_REVIEW", undefined);
    expect(transitionProjectLifecycle).toHaveBeenNthCalledWith(4, bridge.id, "COMPLETED", undefined);
    expect(await screen.findByRole("link", { name: "View Contractor Passport" })).toHaveAttribute(
      "href",
      `/contractors/${bridge.contractorId}/passport`,
    );
  });

  it("routes the review next step to the first pending-evidence milestone in project order", async () => {
    const user = userEvent.setup();
    const firstMilestone = milestoneRecord({
      id: "33333333-3333-4333-8333-333333333333",
      name: "First submission",
      status: "PENDING_VERIFICATION",
      projectId: bridge.id,
    });
    const secondMilestone = milestoneRecord({
      id: "44444444-4444-4444-8444-444444444444",
      name: "Second submission",
      status: "PENDING_VERIFICATION",
      projectId: bridge.id,
    });
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({ ...bridge, clientId: "client-1" });
    vi.mocked(listProjectMilestones).mockResolvedValue([firstMilestone, secondMilestone]);
    vi.mocked(getMilestone).mockResolvedValue(firstMilestone);
    vi.mocked(useEvidence).mockImplementation(() => ({
      status: "success",
      records: [
        evidenceRecord({ id: "e2", fileName: "second.jpg", milestoneId: secondMilestone.id }),
        evidenceRecord({ id: "e1", fileName: "first.jpg", milestoneId: firstMilestone.id }),
      ],
      error: null,
      retry: vi.fn(),
    }) as ReturnType<typeof useEvidence>);
    renderApp(`/projects/${bridge.id}`);

    const nextStep = await screen.findByRole("region", { name: "Next action" });
    const reviewLink = within(nextStep).getByRole("link", { name: "Review Evidence" });
    expect(reviewLink).toHaveAttribute("href", `/milestones/${firstMilestone.id}/review`);
    await user.click(reviewLink);

    expect(await screen.findByRole("heading", { name: "Milestone Verification" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "First submission" })).toBeInTheDocument();
    expect(getMilestone).toHaveBeenCalledWith(firstMilestone.id);
  });

  it("links to the first incomplete milestone when no evidence is awaiting review", async () => {
    const milestone = milestoneRecord({
      id: "55555555-5555-4555-8555-555555555555",
      name: "Foundation",
      status: "IN_PROGRESS",
      projectId: bridge.id,
    });
    vi.mocked(getProject).mockResolvedValue(bridge);
    vi.mocked(listProjectMilestones).mockResolvedValue([milestone]);
    renderApp(`/projects/${bridge.id}`);

    const nextAction = await screen.findByRole("region", { name: "Next action" });
    expect(nextAction).toHaveTextContent("Waiting for contractor evidence.");
    expect(within(nextAction).queryByRole("link", { name: "Continue milestone" })).not.toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Current milestone" })).toHaveTextContent("Foundation");
  });

  it("offers another milestone or execution completion when all current milestones are verified", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "IN_PROGRESS",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Next action" })).toBeInTheDocument();
    expect(screen.getByText("Add another milestone or finish execution")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create next milestone" })).toHaveAttribute(
      "href",
      `/projects/${bridge.id}/milestones/new`,
    );
    expect(screen.getByRole("link", { name: "Finish execution" })).toHaveAttribute(
      "href",
      `/projects/${bridge.id}#project-lifecycle`,
    );
    expect(screen.queryByRole("link", { name: "Review Evidence" })).not.toBeInTheDocument();
    expect(screen.getByText("1 of 1 milestones verified")).toBeInTheDocument();
  });

  it("does not let stale pending evidence override a verified milestone", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "IN_PROGRESS",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    vi.mocked(useEvidence).mockImplementation((milestoneId) => ({
      status: "success",
      records: milestoneId
        ? [evidenceRecord({ id: "old-evidence", milestoneId, status: "PENDING_VERIFICATION" })]
        : [evidenceRecord({ id: "old-evidence", milestoneId: "m1", status: "PENDING_VERIFICATION" })],
      error: null,
      retry: vi.fn(),
    }) as ReturnType<typeof useEvidence>);

    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Next action" })).toBeInTheDocument();
    expect(screen.getByText("Add another milestone or finish execution")).toBeInTheDocument();
    const nextStep = screen.getByRole("region", { name: "Next action" });
    expect(within(nextStep).queryByRole("link", { name: "Review Evidence" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review Evidence" })).not.toBeInTheDocument();
  });

  it("does not offer a new milestone while an existing pending milestone remains", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "IN_PROGRESS",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
      milestoneRecord({ id: "m2", name: "Steel frame", status: "PENDING", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Next action" })).toBeInTheDocument();
    expect(screen.getAllByText("Continue milestone").length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Create next milestone" })).not.toBeInTheDocument();
  });

  it("links the under-final-review next step to the existing lifecycle action", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "UNDER_FINAL_REVIEW",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("heading", { name: "Next action" })).toBeInTheDocument();
    expect(screen.getAllByText("Complete project").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Complete project" })).toHaveAttribute(
      "href",
      `/projects/${bridge.id}#project-lifecycle`,
    );
    expect(screen.getByRole("button", { name: "Complete project" })).toBeInTheDocument();
  });

  it("shows completed status and contractor passport navigation for a completed project", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "COMPLETED",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByRole("region", { name: "Project completed" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Project Completed ✓" })).toBeInTheDocument();
    expect(screen.getByText(/All project milestones have been verified. This completed project is part of the contractor's Passport history./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View Contractor Passport" })).toHaveAttribute(
      "href",
      `/contractors/${bridge.contractorId}/passport`,
    );
    expect(screen.queryByText("Invitations")).not.toBeInTheDocument();
    expect(screen.getAllByText("Contractor").length).toBeGreaterThan(0);
    expect(screen.queryByRole("heading", { name: "Assign Contractor" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Add milestone|Create milestone|Create next milestone/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Assign contractor|Confirm assignment|Finish execution|Complete project/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Record progress" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Review submission" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Corrections" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Disputes" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Project ready for completion/i)).not.toBeInTheDocument();
  });

  it("does not show a completion action for an already completed project", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-1",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    vi.mocked(getProject).mockResolvedValue({
      ...bridge,
      lifecycleStatus: "COMPLETED",
      clientId: "client-1",
    });
    vi.mocked(listProjectMilestones).mockResolvedValue([
      milestoneRecord({ id: "m1", name: "Foundation", status: "VERIFIED", projectId: bridge.id }),
    ]);
    renderApp(`/projects/${bridge.id}`);

    expect(await screen.findByText("Project lifecycle")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Complete project" })).not.toBeInTheDocument();
  });
});
