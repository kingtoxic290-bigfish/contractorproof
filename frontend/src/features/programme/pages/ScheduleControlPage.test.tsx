import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { describe, expect, it, vi, beforeEach } from "vitest";

vi.mock("../../../hooks/useAuth", () => ({
  useAuth: () => ({ hasRole: () => true, user: null }),
}));
vi.mock("../api/programmePlanningApi", () => ({
  getProgramme: vi.fn(),
  compareBaseline: vi.fn(),
}));

import { getProgramme, compareBaseline } from "../api/programmePlanningApi";
import ScheduleControlPage from "./ScheduleControlPage";

const programme = {
  id: "prog-1",
  status: "APPROVED",
  startDate: "2026-01-05",
  activities: [
    { id: "a1", name: "Excavation", parentId: null, durationDays: 5, isMilestone: false },
    { id: "a2", name: "Foundations", parentId: null, durationDays: 3, isMilestone: false },
  ],
  baselines: [],
  currentApprovedBaselineId: "base-1",
  currentApprovedBaseline: { id: "base-1" },
};

const comparison = {
  programmeId: "prog-1",
  baselineId: "base-1",
  baselineName: "Approved baseline",
  baselineCreatedAt: "2026-01-04T00:00:00Z",
  baselineStart: "2026-01-05",
  baselineFinish: "2026-01-14",
  currentStart: "2026-01-05",
  currentFinish: "2026-01-16",
  forecastStart: "2026-01-05",
  forecastFinish: "2026-01-16",
  overallFinishVarianceCalendarDays: 2,
  overallFinishVarianceWorkingDays: 2,
  delayedMilestones: 1,
  criticalActivitiesAffected: 1,
  activitySummary: { total: 2, ahead: 0, onTrack: 0, delayed: 1, notStarted: 0, inProgress: 0, completed: 1 },
  calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
  activities: [
    {
      stableActivityId: "a1",
      name: "Excavation",
      isMilestone: false,
      isSummary: false,
      baselineStart: "2026-01-05",
      baselineFinish: "2026-01-11",
      baselineDurationDays: 5,
      currentStart: "2026-01-05",
      currentFinish: "2026-01-11",
      forecastStart: "2026-01-05",
      forecastFinish: "2026-01-11",
      actualStart: "2026-01-05",
      actualFinish: "2026-01-11",
      startVarianceCalendarDays: 0,
      startVarianceWorkingDays: 0,
      finishVarianceCalendarDays: 0,
      finishVarianceWorkingDays: 0,
      durationVarianceDays: 0,
      actualStartVarianceCalendarDays: 0,
      actualFinishVarianceCalendarDays: 0,
      status: "on-track",
      executionStatus: "COMPLETED",
      percentComplete: 100,
      baselineCritical: true,
      currentCritical: true,
      currentTotalFloat: 0,
      currentFreeFloat: 0,
      scheduleChanged: false,
    },
    {
      stableActivityId: "a2",
      name: "Foundations",
      isMilestone: false,
      isSummary: false,
      baselineStart: "2026-01-12",
      baselineFinish: "2026-01-14",
      baselineDurationDays: 3,
      currentStart: "2026-01-12",
      currentFinish: "2026-01-16",
      forecastStart: "2026-01-12",
      forecastFinish: "2026-01-16",
      actualStart: "2026-01-13",
      actualFinish: "2026-01-16",
      startVarianceCalendarDays: 0,
      startVarianceWorkingDays: 0,
      finishVarianceCalendarDays: 2,
      finishVarianceWorkingDays: 2,
      durationVarianceDays: 0,
      actualStartVarianceCalendarDays: 1,
      actualFinishVarianceCalendarDays: 2,
      status: "delayed",
      executionStatus: "COMPLETED",
      percentComplete: 100,
      baselineCritical: true,
      currentCritical: true,
      currentTotalFloat: 0,
      currentFreeFloat: 0,
      scheduleChanged: true,
    },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/projects/p1/schedule-control?baselineId=base-1"]}>
      <Routes>
        <Route path="/projects/:projectId/schedule-control" element={<ScheduleControlPage />} />
      </Routes>
    </MemoryRouter>
  );
}

beforeEach(() => {
  getProgramme.mockResolvedValue(programme);
  compareBaseline.mockResolvedValue(comparison);
});

describe("ScheduleControlPage", () => {
  it("loads programme and comparison, showing baseline vs current finish and variance", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Current forecast finish")).toBeInTheDocument());
    expect(screen.getAllByText("2026-01-05").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2026-01-14").length).toBeGreaterThan(0);
    expect(screen.getAllByText("2026-01-16").length).toBeGreaterThan(0);
    expect(getProgramme).toHaveBeenCalledWith("p1");
    expect(compareBaseline).toHaveBeenCalledWith("prog-1", "base-1");
  });

  it("shows activity-level variance table with baseline, current, actual and status", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Current forecast finish")).toBeInTheDocument());
    expect(screen.getAllByText("Excavation").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Foundations").length).toBeGreaterThan(0);
    expect(screen.getAllByText("+2/+2").length).toBeGreaterThan(0);
    expect(screen.getAllByText(/delayed/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/on-track/i).length).toBeGreaterThan(0);
  });

  it("shows project-level summary counts and delayed milestones", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Delayed milestones")).toBeInTheDocument());
    expect(screen.getAllByText("1").length).toBeGreaterThan(0);
    expect(screen.getByText("Critical activities affected")).toBeInTheDocument();
  });

  it("renders the baseline vs current Gantt comparison", async () => {
    renderPage();
    await waitFor(() => expect(screen.getByText("Baseline vs current Gantt comparison")).toBeInTheDocument());
    expect(screen.getByText(/Solid bars/)).toBeInTheDocument();
  });

  it("renders permission boundary notice for non-approved programme", async () => {
    getProgramme.mockResolvedValue({ ...programme, status: "DRAFT" });
    renderPage();
    await waitFor(() => expect(screen.getByRole("heading", { name: /Schedule control/ })).toBeInTheDocument());
    expect(screen.getByText(/requires an approved programme/)).toBeInTheDocument();
  });
});
