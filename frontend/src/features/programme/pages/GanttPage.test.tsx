import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ hasRole: () => true, user: null }),
}));
vi.mock("../api/programmePlanningApi", () => ({
  getProgramme: vi.fn(),
  updateActivity: vi.fn(),
  recalculate: vi.fn(),
}));

import { getProgramme } from "../api/programmePlanningApi";
import GanttPage from "./GanttPage";

const baseProgramme = {
  id: "prog-1",
  startDate: "2026-11-02",
  activities: [
    { id: "a1", name: "Design", durationDays: 3, isMilestone: false, parentId: null, responsibleLabel: "A. Dev" },
  ],
  dependencies: [],
  calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
  scheduledActivities: [
    {
      id: "a1",
      parentId: null,
      es: "2026-11-02",
      ef: "2026-11-04",
      ls: "2026-11-02",
      lf: "2026-11-04",
      durationDays: 3,
      totalFloat: 2,
      freeFloat: 2,
      isMilestone: false,
      isSummary: false,
      isCritical: false,
      start: "2026-11-02",
      finish: "2026-11-04",
      progressPercent: 50,
    },
  ],
};

function renderPage(status: string) {
  getProgramme.mockResolvedValue({ ...baseProgramme, status });
  return render(
    <MemoryRouter initialEntries={["/projects/p1/gantt"]}>
      <Routes>
        <Route path="/projects/:projectId/gantt" element={<GanttPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  getProgramme.mockResolvedValue({ ...baseProgramme, status: "DRAFT" });
});

describe("GanttPage", () => {
  it("loads the programme and renders the Gantt chart", async () => {
    renderPage("DRAFT");
    await waitFor(() => expect(screen.getByRole("heading", { name: /Programme Gantt/ })).toBeInTheDocument());
    expect(screen.getByText("Design")).toBeInTheDocument();
    expect(getProgramme).toHaveBeenCalledWith("p1");
  });

  it("renders navigation links to existing programme workflows", async () => {
    renderPage("DRAFT");
    await waitFor(() => expect(screen.getByRole("heading", { name: /Programme Gantt/ })).toBeInTheDocument());
    expect(screen.getByRole("link", { name: /Programme/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Planning summary/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Calendar/ })).toBeInTheDocument();
  });

  it("offers activity editing for draft programmes", async () => {
    renderPage("DRAFT");
    await waitFor(() => expect(screen.getByRole("heading", { name: /Programme Gantt/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Design/ }));
    await waitFor(() => expect(screen.getByText(/Activity details/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Edit activity/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Propose revision/ })).not.toBeInTheDocument();
  });

  it("routes approved programmes to revisions instead of direct editing", async () => {
    renderPage("APPROVED");
    await waitFor(() => expect(screen.getByRole("heading", { name: /Programme Gantt/ })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Design/ }));
    await waitFor(() => expect(screen.getByText(/Activity details/)).toBeInTheDocument());
    expect(screen.getByRole("button", { name: /Propose revision/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Edit activity/ })).not.toBeInTheDocument();
  });
});
