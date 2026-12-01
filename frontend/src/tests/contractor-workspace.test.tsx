import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { ContractorWorkspacePage } from "../features/contractor-workspace/pages/ContractorWorkspacePage";
import { ProjectWorkspacePage } from "../features/projects/pages/ProjectWorkspacePage";

const authState: any = { status: "AUTHENTICATED", user: { id: "u1", role: "CONTRACTOR", fullName: "C" }, hasRole: (...r:string[])=>r.includes(authState.user.role), login: vi.fn(), logout: vi.fn() };
vi.mock("../hooks/useAuth", () => ({ useAuth: () => authState }));

const listProjects = vi.fn();
const getProject = vi.fn();
const loadDashboard = vi.fn();

vi.mock("../features/projects/api/projectsApi", () => ({ listProjects: (...a:any[])=>listProjects(...a), getProject: (...a:any[])=>getProject(...a) }));
vi.mock("../pages/dashboardApi", () => ({ loadDashboard: (...a:any[])=>loadDashboard(...a) }));
vi.mock("react-router-dom", async () => {
  const actual: any = await vi.importActual("react-router-dom");
  return { ...actual, useParams: () => ({ projectId: "p1" }) };
});

describe("Contractor workspace", () => {
  beforeEach(() => { vi.clearAllMocks(); authState.user = { id: "u1", role: "CONTRACTOR", fullName: "C" }; });

  it("shows assigned projects dashboard and navigation to project workspace", async () => {
    listProjects.mockResolvedValue([{ id: "p1", name: "Site A", lifecycleStatus: "ACTIVE" } as any]);
    loadDashboard.mockResolvedValue([{ project: { id: "p1" }, milestones: [{ status: "VERIFIED" }, { status: "IN_PROGRESS" }] } as any]);
    render(<MemoryRouter><ContractorWorkspacePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText("Site A")).toBeInTheDocument());
    expect(screen.getByText(/Open workspace/i)).toBeInTheDocument();
    expect(screen.getByText(/50% \(verified milestones\)/i)).toBeInTheDocument();
  });

  it("shows empty state when no projects assigned", async () => {
    listProjects.mockResolvedValue([]);
    loadDashboard.mockResolvedValue([]);
    render(<MemoryRouter><ContractorWorkspacePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/No projects have been assigned/i)).toBeInTheDocument());
  });

  it("project workspace shows module navigation and back link", async () => {
    getProject.mockResolvedValue({ id: "p1", name: "Site A", lifecycleStatus: "ACTIVE" } as any);
    render(<MemoryRouter initialEntries={["/projects/p1"]}><ProjectWorkspacePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/Project Workspace — Site A/)).toBeInTheDocument());
    expect(screen.getByText(/BOQ and estimates/)).toBeInTheDocument();
    expect(screen.getByText(/Procurement and materials/)).toBeInTheDocument();
    expect(screen.getByText(/Workforce and assignments/)).toBeInTheDocument();
    expect(screen.getByText(/Programme, Gantt and revisions/)).toBeInTheDocument();
    expect(screen.getByText(/Payments and payment history/)).toBeInTheDocument();
  });

  it("shows access/error state for denied project load", async () => {
    getProject.mockRejectedValue(new Error("FORBIDDEN"));
    render(<MemoryRouter initialEntries={["/projects/p1"]}><ProjectWorkspacePage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByText(/FORBIDDEN/)).toBeInTheDocument());
  });
});
