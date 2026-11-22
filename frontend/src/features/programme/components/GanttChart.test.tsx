import { render, screen, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import GanttChart from "./GanttChart";

let container: Element;

const onSelect = vi.fn();

const scheduled = (over: Record<string, any> = {}) => ({
  id: over.id ?? "x",
  parentId: over.parentId ?? null,
  es: "2026-11-02",
  ef: "2026-11-02",
  ls: "2026-11-02",
  lf: "2026-11-02",
  durationDays: 1,
  totalFloat: 0,
  freeFloat: 0,
  isMilestone: false,
  isSummary: false,
  isCritical: false,
  start: "2026-11-02",
  finish: "2026-11-02",
  progressPercent: null,
  ...over,
});

const activity = (over: Record<string, any> = {}) => ({
  id: over.id ?? "x",
  name: over.name ?? "Activity",
  durationDays: 1,
  isMilestone: false,
  parentId: null,
  ...over,
});

const programme = (over: Record<string, any> = {}) => ({
  id: "p1",
  status: "DRAFT",
  startDate: "2026-11-02",
  activities: [] as any[],
  scheduledActivities: [] as any[],
  dependencies: [] as any[],
  calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
  ...over,
});

function renderGantt(over: Record<string, any> = {}) {
  const { baselineScheduledActivities, showBaseline, ...rest } = over;
  const result = render(<GanttChart programme={programme(rest)} selectedActivityId={null} onActivitySelect={onSelect} baselineScheduledActivities={baselineScheduledActivities} showBaseline={showBaseline} />);
  container = result.container as Element;
  return result;
}

function svgWidth(): number {
  return Number(container.querySelector("svg")?.getAttribute("width") ?? 0);
}

function containerHasRectWithFill(fill: string): boolean {
  return Array.from(container.querySelectorAll("rect")).some((r) => r.getAttribute("fill") === fill);
}

function containerHasPolygon(): boolean {
  return container.querySelector("polygon") !== null;
}

function dependencyPaths(): SVGPathElement[] {
  return Array.from(container.querySelectorAll("svg > g > path"));
}

describe("GanttChart", () => {
  it("renders activities with start, finish, duration and float columns", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Design" }), activity({ id: "a2", name: "Build" })],
      scheduledActivities: [
        scheduled({ id: "a1", start: "2026-11-02", finish: "2026-11-04", durationDays: 3, totalFloat: 2 }),
        scheduled({ id: "a2", start: "2026-11-05", finish: "2026-11-08", durationDays: 4, totalFloat: 0 }),
      ],
    });
    expect(screen.getByText(/Design/)).toBeInTheDocument();
    expect(screen.getByText(/Build/)).toBeInTheDocument();
    expect(screen.getByText("2026-11-02")).toBeInTheDocument();
    expect(screen.getByText("3d")).toBeInTheDocument();
    expect(screen.getByText("2d")).toBeInTheDocument();
  });

  it("renders WBS hierarchy with indented child activities", () => {
    renderGantt({
      activities: [
        activity({ id: "s1", name: "Section", parentId: null }),
        activity({ id: "c1", name: "Child", parentId: "s1" }),
      ],
      scheduledActivities: [
        scheduled({ id: "s1", isSummary: true }),
        scheduled({ id: "c1", parentId: "s1" }),
      ],
    });
    expect(screen.getByText(/Section/)).toBeInTheDocument();
    expect(screen.queryByText(/Child/)).not.toBeInTheDocument();
  });

  it("expands and collapses WBS levels", () => {
    renderGantt({
      activities: [
        activity({ id: "s1", name: "Section", parentId: null }),
        activity({ id: "c1", name: "Child", parentId: "s1" }),
      ],
      scheduledActivities: [
        scheduled({ id: "s1", isSummary: true }),
        scheduled({ id: "c1", parentId: "s1" }),
      ],
    });
    const collapsed = screen.getAllByText("▸");
    expect(collapsed.length).toBe(1);
    fireEvent.click(collapsed[0]);
    expect(screen.getByText(/Child/)).toBeInTheDocument();
    const expanded = screen.getAllByText("▾");
    expect(expanded.length).toBe(1);
    fireEvent.click(expanded[0]);
    expect(screen.queryByText(/Child/)).not.toBeInTheDocument();
  });

  it("renders milestone tasks as diamond symbols", () => {
    renderGantt({
      activities: [activity({ id: "m1", name: "Milestone", isMilestone: true, parentId: null })],
      scheduledActivities: [scheduled({ id: "m1", isMilestone: true, isCritical: false, start: "2026-11-02", finish: "2026-11-02" })],
    });
    expect(containerHasPolygon()).toBe(true);
    expect(screen.getAllByText(/Milestone/).length).toBeGreaterThan(0);
  });

  it("renders summary-task bars", () => {
    renderGantt({
      activities: [activity({ id: "s1", name: "Section", parentId: null })],
      scheduledActivities: [scheduled({ id: "s1", isSummary: true, isCritical: false, start: "2026-11-02", finish: "2026-11-06", durationDays: 5 })],
    });
    expect(screen.getByText(/Section/)).toBeInTheDocument();
    expect(containerHasRectWithFill("#475569")).toBe(true);
  });

  it("highlights critical-path activities in red", () => {
    renderGantt({
      activities: [activity({ id: "c1", name: "Critical", parentId: null })],
      scheduledActivities: [scheduled({ id: "c1", isCritical: true, totalFloat: 0, freeFloat: 0, start: "2026-11-02", finish: "2026-11-04", durationDays: 3 })],
    });
    expect(containerHasRectWithFill("#ef4444")).toBe(true);
    expect(screen.getByText("0d")).toBeInTheDocument();
  });

  it("displays float values", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Float activity", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1", totalFloat: 7, freeFloat: 3, start: "2026-11-02", finish: "2026-11-04" })],
    });
    expect(screen.getByText("7d")).toBeInTheDocument();
  });

  it("renders dependency connectors for FS, SS, FF and SF", () => {
    renderGantt({
      activities: [
        activity({ id: "s1", name: "Section", parentId: null }),
        activity({ id: "a1", name: "A", parentId: "s1" }),
        activity({ id: "a2", name: "B", parentId: "s1" }),
        activity({ id: "a3", name: "C", parentId: "s1" }),
        activity({ id: "a4", name: "D", parentId: "s1" }),
      ],
      scheduledActivities: [
        scheduled({ id: "s1", isSummary: true }),
        scheduled({ id: "a1", parentId: "s1" }),
        scheduled({ id: "a2", parentId: "s1" }),
        scheduled({ id: "a3", parentId: "s1" }),
        scheduled({ id: "a4", parentId: "s1" }),
      ],
      dependencies: [
        { predecessorId: "a1", successorId: "a2", type: "FS" },
        { predecessorId: "a2", successorId: "a3", type: "SS" },
        { predecessorId: "a3", successorId: "a4", type: "FF" },
        { predecessorId: "a4", successorId: "a1", type: "SF" },
      ],
    });
    expect(screen.queryAllByText(/^(A|B|C|D)$/).length).toBe(0);
    fireEvent.click(screen.getAllByText("▸")[0]);
    expect(dependencyPaths().length).toBe(4);
  });

  it("shows a today marker", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Now", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1" })],
    });
    expect(container.querySelector('line[stroke="#0ea5e9"]')).not.toBeNull();
  });

  it("renders working-day and non-working-day calendar strips", () => {
    renderGantt({
      calendar: { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [{ date: "2026-11-03" }], exceptions: [] },
      activities: [activity({ id: "a1", name: "Now", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1" })],
    });
    expect(containerHasRectWithFill("#ffffff")).toBe(true);
    expect(containerHasRectWithFill("#e2e8f0")).toBe(true);
  });

  it("scales the timeline when zooming", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Z", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1" })],
    });
    const weekWidth = svgWidth();
    fireEvent.click(screen.getByText("Day"));
    const dayWidth = svgWidth();
    expect(dayWidth).toBeGreaterThan(weekWidth);
  });

  it("selects an activity and reports its id", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Pick me", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1" })],
    });
    fireEvent.click(screen.getByRole("button", { name: /Pick me/ }));
    expect(onSelect).toHaveBeenCalledWith("a1");
  });

  it("renders an empty programme gracefully", () => {
    renderGantt({ activities: [], scheduledActivities: [], dependencies: [] });
    expect(screen.getByText(/No activities in this programme/)).toBeInTheDocument();
  });

  it("renders a large programme without crashing", () => {
    const activities = Array.from({ length: 200 }, (_, i) =>
      activity({ id: `a${i}`, name: `Activity ${i}`, parentId: null }),
    );
    const built = activities.map((a) => scheduled({ id: a.id, start: "2026-11-02", finish: "2026-11-04" }));
    renderGantt({ activities, scheduledActivities: built });
    expect(screen.getByText("Activity 0")).toBeInTheDocument();
    expect(screen.getByText("Activity 199")).toBeInTheDocument();
  });

  it("shows progress indicators where data supports them", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Progress", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1", progressPercent: 60, start: "2026-11-02", finish: "2026-11-06", durationDays: 5 })],
    });
    expect(screen.getByText("60%")).toBeInTheDocument();
    expect(containerHasRectWithFill("#16a34a")).toBe(true);
  });

  it("renders baseline bars as outline strokes alongside current bars", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Work", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1", start: "2026-11-02", finish: "2026-11-06", durationDays: 5 })],
      baselineScheduledActivities: [scheduled({ id: "a1", start: "2026-11-01", finish: "2026-11-04", durationDays: 4 })],
      showBaseline: true,
    });
    expect(containerHasRectWithStroke("#94a3b8")).toBe(true);
  });

  it("renders baseline milestone as outline diamond", () => {
    renderGantt({
      activities: [activity({ id: "m1", name: "Mile", isMilestone: true, parentId: null })],
      scheduledActivities: [scheduled({ id: "m1", isMilestone: true, start: "2026-11-02", finish: "2026-11-02" })],
      baselineScheduledActivities: [scheduled({ id: "m1", isMilestone: true, start: "2026-11-01", finish: "2026-11-01" })],
      showBaseline: true,
    });
    expect(containerHasPolygonWithStroke("#94a3b8")).toBe(true);
  });

  it("hides baseline bars when toggled off", () => {
    renderGantt({
      activities: [activity({ id: "a1", name: "Work", parentId: null })],
      scheduledActivities: [scheduled({ id: "a1", start: "2026-11-02", finish: "2026-11-06", durationDays: 5 })],
      baselineScheduledActivities: [scheduled({ id: "a1", start: "2026-11-01", finish: "2026-11-04", durationDays: 4 })],
      showBaseline: true,
    });
    expect(containerHasRectWithStroke("#94a3b8")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Baseline" }));
    expect(containerHasRectWithStroke("#94a3b8")).toBe(false);
  });
});

function containerHasRectWithStroke(stroke: string): boolean {
  return Array.from(container.querySelectorAll("rect")).some((r) => r.getAttribute("stroke") === stroke);
}

function containerHasPolygonWithStroke(stroke: string): boolean {
  return Array.from(container.querySelectorAll("polygon")).some((p) => p.getAttribute("stroke") === stroke);
}

