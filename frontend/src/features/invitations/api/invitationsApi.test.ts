import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../services/api/client";
import { createProjectInvitation } from "./invitationsApi";

vi.mock("../../../services/api/client", () => ({
  apiRequest: vi.fn(),
}));

describe("createProjectInvitation", () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it("uses the existing project invitation endpoint and returns its invitation", async () => {
    const invitation = { id: "invitation-1", projectId: "project-1", status: "PENDING" };
    vi.mocked(apiRequest).mockResolvedValue({ data: { invitation } });

    await expect(createProjectInvitation("project/1", {
      contractorId: "contractor-1",
      email: "harbor@example.com",
    })).resolves.toEqual(invitation);
    expect(apiRequest).toHaveBeenCalledWith("/invitations/projects/project%2F1/invitations", {
      method: "POST",
      body: { contractorId: "contractor-1", email: "harbor@example.com" },
    });
  });
});