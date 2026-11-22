import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ hasRole: () => true, user: null }),
}));

vi.mock("../api/resourceApi", () => ({
  listEquipment: vi.fn(),
  createEquipment: vi.fn(),
  listTeams: vi.fn(),
  createTeam: vi.fn(),
  addTeamMember: vi.fn(),
  allocateResource: vi.fn(),
  listAllocationsForActivity: vi.fn(),
  listAllocationsForResource: vi.fn(),
  updateResourceAllocation: vi.fn(),
  removeResourceAllocation: vi.fn(),
  getResourceAvailability: vi.fn(),
  setResourceCalendar: vi.fn(),
  createResourceUnavailability: vi.fn(),
  detectOverAllocations: vi.fn(),
  getResourceShortages: vi.fn(),
  identifyLevelingConflicts: vi.fn(),
  calculateResourceCosts: vi.fn(),
  getResourceLoading: vi.fn(),
}));

vi.mock("../api/workforceApi", () => ({
  listWorkers: vi.fn(),
}));

vi.mock("../../../services/api/client", () => ({
  apiRequest: vi.fn(),
}));

import { listEquipment, createEquipment, listTeams, createTeam, addTeamMember } from "../api/resourceApi";
import { allocateResource, listAllocationsForActivity, removeResourceAllocation } from "../api/resourceApi";
import { getResourceAvailability, detectOverAllocations, getResourceShortages, identifyLevelingConflicts, calculateResourceCosts, getResourceLoading } from "../api/resourceApi";
import { listWorkers } from "../api/workforceApi";
import { apiRequest } from "../../../services/api/client";
import { ResourceRegisterPage } from "./ResourceRegisterPage";
import { ActivityResourceAllocationPage } from "./ActivityResourceAllocationPage";
import { ResourceAvailabilityPage } from "./ResourceAvailabilityPage";
import { OverAllocationPage } from "./OverAllocationPage";

const mockApiRequest = apiRequest as any;

describe("Resource register page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockApiRequest.mockResolvedValue({ data: { contractor: { id: "c-1" } } });
  });

  it("renders equipment and teams sections", async () => {
    (listEquipment as any).mockResolvedValue({ data: { equipment: [] } });
    (listTeams as any).mockResolvedValue({ data: { teams: [] } });
    render(
      <MemoryRouter initialEntries={["/projects/p1/resources"]}>
        <Routes><Route path="/projects/:projectId/resources" element={<ResourceRegisterPage />} /></Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText("Resource Register")).toBeInTheDocument());
    expect(screen.getByText("Equipment")).toBeInTheDocument();
    expect(screen.getByText("Workforce Teams")).toBeInTheDocument();
  });
});

describe("Activity resource allocation page", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockApiRequest.mockResolvedValue({ data: { contractor: { id: "c-1" } } });
  });

  it("renders activity selector and allocation form", async () => {
    (listWorkers as any).mockResolvedValue({ data: { workers: [] } });
    (listEquipment as any).mockResolvedValue({ data: { equipment: [] } });
    (listTeams as any).mockResolvedValue({ data: { teams: [] } });
    render(
      <MemoryRouter initialEntries={["/projects/p1/resources/allocate"]}>
        <Routes><Route path="/projects/:projectId/resources/allocate" element={<ActivityResourceAllocationPage />} /></Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Activity Resource Allocation" })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Select activity" })).toBeInTheDocument();
    expect(screen.getByText("Allocate resource")).toBeInTheDocument();
  });
});

describe("Resource availability page", () => {
  it("renders availability checker", async () => {
    mockApiRequest.mockResolvedValue({ data: { contractor: { id: "c-1" } } });
    (listWorkers as any).mockResolvedValue({ data: { workers: [] } });
    (listEquipment as any).mockResolvedValue({ data: { equipment: [] } });
    (listTeams as any).mockResolvedValue({ data: { teams: [] } });
    render(
      <MemoryRouter initialEntries={["/projects/p1/resources/availability"]}>
        <Routes><Route path="/projects/:projectId/resources/availability" element={<ResourceAvailabilityPage />} /></Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByRole("heading", { name: "Resource Availability" })).toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Select resource" })).toBeInTheDocument();
    expect(screen.getByText("Check availability")).toBeInTheDocument();
  });
});

describe("Over-allocation page", () => {
  it("renders over-allocation checker", async () => {
    mockApiRequest.mockResolvedValue({ data: { contractor: { id: "c-1" } } });
    (detectOverAllocations as any).mockResolvedValue({ data: { overAllocations: { conflicts: [], checkedRange: { start: "2026-01-01", end: "2026-01-31" } } } });
    render(
      <MemoryRouter initialEntries={["/projects/p1/resources/over-allocation"]}>
        <Routes><Route path="/projects/:projectId/resources/over-allocation" element={<OverAllocationPage />} /></Routes>
      </MemoryRouter>
    );
    await waitFor(() => expect(screen.getByText("Over-Allocation Detection")).toBeInTheDocument());
  });
});
