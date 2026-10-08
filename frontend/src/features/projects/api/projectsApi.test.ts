import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../services/api/client";
import { projectRecord } from "../../../tests/fixtures";
import {
  assignProjectContractor,
  createProject,
  getProject,
  listProjects,
  transitionProjectLifecycle,
} from "./projectsApi";

vi.mock("../../../services/api/client", () => ({
  apiRequest: vi.fn(),
}));

const bridge = projectRecord({
  id: "p1",
  name: "Bridge deck",
  contractStatus: "ACTIVE",
});

const road = projectRecord({
  id: "p2",
  name: "Coastal road",
  contractStatus: "DRAFT",
});

describe("projectsApi envelopes", () => {
  beforeEach(() => {
    vi.mocked(apiRequest).mockReset();
  });

  it("unwraps a projects collection envelope", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ projects: [bridge] });

    await expect(listProjects()).resolves.toEqual([bridge]);
    expect(apiRequest).toHaveBeenCalledWith("/projects");
  });

  it("unwraps multiple project records", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ projects: [bridge, road] });

    await expect(listProjects()).resolves.toEqual([bridge, road]);
  });

  it("unwraps an empty projects collection", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ projects: [] });

    await expect(listProjects()).resolves.toEqual([]);
  });

  it("unwraps a project detail envelope", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ project: bridge });

    await expect(getProject("p1")).resolves.toEqual(bridge);
    expect(apiRequest).toHaveBeenCalledWith("/projects/p1");
  });

  it("rejects a raw project array", async () => {
    vi.mocked(apiRequest).mockResolvedValue([bridge]);

    await expect(listProjects()).rejects.toThrow("The project list response is not in a known format.");
  });

  it("keeps null project fields as null", async () => {
    const sparse = projectRecord({ id: "p3", name: "Sparse project" });
    vi.mocked(apiRequest).mockResolvedValue({ project: sparse });

    const project = await getProject("p3");
    expect(project.description).toBeNull();
    expect(project.nestTenderReference).toBeNull();
    expect(project.contractStatus).toBeNull();
    expect(project.contractStartDate).toBeNull();
  });

  it("unwraps a created project from the data envelope", async () => {
    const next = projectRecord({ id: "p3", name: "New bridge" });
    vi.mocked(apiRequest).mockResolvedValue({ data: { project: next }, meta: {} });

    await expect(
      createProject({
        name: "New bridge",
        contractorId: "contractor-1",
        description: "Bridge description",
      }),
    ).resolves.toEqual(next);
    expect(apiRequest).toHaveBeenCalledWith("/projects", {
      method: "POST",
      body: {
        name: "New bridge",
        contractorId: "contractor-1",
        description: "Bridge description",
      },
    });
  });

  it("rejects a malformed project create response", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ data: { project: null }, meta: {} });

    await expect(
      createProject({
        name: "New bridge",
        contractorId: "contractor-1",
      }),
    ).rejects.toThrow("The project creation response is not in a known format.");
  });

  it("assigns a contractor through the project-scoped backend action", async () => {
    const assigned = projectRecord({ id: "p1", name: "Bridge deck", contractorId: "contractor-2", contractorName: "New Contractor" });
    vi.mocked(apiRequest).mockResolvedValue({ data: { project: assigned }, meta: {} });

    await expect(assignProjectContractor("p1", "contractor-2")).resolves.toEqual(assigned);
    expect(apiRequest).toHaveBeenCalledWith("/projects/p1/contractor", {
      method: "PATCH",
      body: { contractorId: "contractor-2" },
    });
  });

  it("posts a lifecycle transition to the existing project endpoint", async () => {
    const historyEntry = {
      id: "history-1",
      projectId: "p1",
      sequence: 1,
      previousStatus: "UNDER_FINAL_REVIEW",
      newStatus: "COMPLETED",
      actorName: "Demo Client",
      actorRole: "CLIENT",
      isBaseline: false,
      reason: null,
      createdAt: "2026-09-24T08:00:00.000Z",
    };
    vi.mocked(apiRequest).mockResolvedValue({
      data: {
        project: { id: "p1", lifecycleStatus: "COMPLETED" },
        historyEntry,
      },
    });

    await expect(transitionProjectLifecycle("p1", "COMPLETED")).resolves.toEqual({
      project: { id: "p1", lifecycleStatus: "COMPLETED" },
      historyEntry,
    });
    expect(apiRequest).toHaveBeenCalledWith("/projects/p1/lifecycle-transitions", {
      method: "POST",
      body: { status: "COMPLETED" },
    });
  });
});
