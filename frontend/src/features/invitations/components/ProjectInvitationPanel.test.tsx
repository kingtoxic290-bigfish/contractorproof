import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectInvitationPanel } from "./ProjectInvitationPanel";
import { createProjectInvitation, listProjectInvitations } from "../api/invitationsApi";

vi.mock("../api/invitationsApi", () => ({
  createProjectInvitation: vi.fn(),
  listProjectInvitations: vi.fn(),
  resendProjectInvitation: vi.fn(),
}));

const invitation = {
  id: "invitation-1",
  projectId: "project-1",
  projectName: "Bridge deck",
  contractorId: "contractor-1",
  contractorLegalName: "Harbor Works Ltd",
  contractorCrbRegistrationNumber: "CRB-204",
  invitedByUserId: "client-1",
  invitedByName: "Demo Client",
  email: "harbor@example.com",
  status: "PENDING" as const,
  expiresAt: "2027-01-01T00:00:00.000Z",
  acceptedAt: null,
  rejectedAt: null,
  createdAt: "2026-10-07T00:00:00.000Z",
  updatedAt: "2026-10-07T00:00:00.000Z",
};

function renderPanel() {
  return render(
    <MemoryRouter>
      <ProjectInvitationPanel
        projectId="project-1"
        contractorId="contractor-1"
        contractorName="Harbor Works Ltd"
      />
    </MemoryRouter>,
  );
}

describe("ProjectInvitationPanel", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listProjectInvitations).mockResolvedValue([]);
    vi.mocked(createProjectInvitation).mockResolvedValue(invitation);
  });

  it("creates an invitation through the existing API and links back to the project", async () => {
    const user = userEvent.setup();
    renderPanel();

    await user.type(await screen.findByLabelText("Contractor account email"), "harbor@example.com");
    await user.click(screen.getByRole("button", { name: "Invite Contractor" }));

    expect(createProjectInvitation).toHaveBeenCalledWith("project-1", {
      contractorId: "contractor-1",
      email: "harbor@example.com",
    });
    expect(await screen.findByRole("status")).toHaveTextContent("Invitation sent to harbor@example.com.");
    expect(screen.getByRole("link", { name: "Continue to project" })).toHaveAttribute("href", "/projects/project-1");
  });

  it("does not send another invitation while one is pending", async () => {
    vi.mocked(listProjectInvitations).mockResolvedValue([invitation]);
    const user = userEvent.setup();
    renderPanel();

    await user.type(await screen.findByLabelText("Contractor account email"), "harbor@example.com");
    await user.click(screen.getByRole("button", { name: "Invite Contractor" }));

    expect(await screen.findByRole("status")).toHaveTextContent("An active invitation already exists");
    expect(createProjectInvitation).not.toHaveBeenCalled();
  });
});