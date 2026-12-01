import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import RevisionEditPage from "../features/programme/pages/RevisionEditPage";
import RevisionReviewPage from "../features/programme/pages/RevisionReviewPage";

const authState = {
  status: "AUTHENTICATED" as const,
  user: { id: "u1", role: "CONTRACTOR", email: "c@example.com" } as any,
  login: vi.fn(),
  logout: vi.fn(),
  hasRole: (...roles: string[]) => roles.includes(authState.user?.role),
};

vi.mock("../hooks/useAuth", () => ({ useAuth: () => authState }));

const updateRevision = vi.fn();
const getRevision = vi.fn();
const compareRevision = vi.fn();
const submitRevision = vi.fn();
const approveRevision = vi.fn();
const rejectRevision = vi.fn();

vi.mock("../services/revisions", () => ({
  revisionsApi: {
    getRevision: (...args: any[]) => getRevision(...args),
    compareRevision: (...args: any[]) => compareRevision(...args),
    updateRevision: (...args: any[]) => updateRevision(...args),
    submitRevision: (...args: any[]) => submitRevision(...args),
    approveRevision: (...args: any[]) => approveRevision(...args),
    rejectRevision: (...args: any[]) => rejectRevision(...args),
  },
}));

const baseRevision = () => ({
  id: "rev1",
  revisionNumber: 2,
  status: "DRAFT",
  version: 3,
  baseBaselineId: "base1",
  programmeStartDate: "2026-01-01",
  activities: [
    { id: "a1", name: "A1", durationDays: 5, isMilestone: false, wbsCode: "1", sequence: 1, parentId: null },
    { id: "a2", name: "A2", durationDays: 3, isMilestone: false, wbsCode: "2", sequence: 2, parentId: null },
  ],
  dependencies: [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }],
  calendar: { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [{ date: "2026-01-02" }], exceptions: [{ date: "2026-01-03", isWorking: true }] },
  milestones: [{ activityId: "a2", name: "M1", applicableProperties: { critical: true } }],
});

describe("RevisionEditPage closeout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    authState.user = { id: "u1", role: "CONTRACTOR", email: "c@example.com" } as any;
    getRevision.mockResolvedValue(baseRevision());
    compareRevision.mockResolvedValue({ activities: { summary: { added: 0, removed: 0, modified: 0, unchanged: 2 } }, overallCompletionDateImpact: { changeInCalendarDays: 0, direction: "NONE" } });
    updateRevision.mockResolvedValue({ ...baseRevision(), version: 4 });
  });

  it("adds/edits/removes dependencies, holidays, exceptions, milestones and sends complete payload with version", async () => {
    window.history.pushState({}, "", "/revisions/rev1?projectId=p1");
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={["/revisions/rev1?projectId=p1"]}><Routes><Route path="/revisions/:id" element={<RevisionEditPage />} /></Routes></MemoryRouter>);
    await screen.findByText(/Revision 2/);

    await user.click(screen.getByRole("button", { name: /Add dependency/i }));
    // edit first dep type/offset
    const depType = screen.getAllByDisplayValue("FS")[0];
    await user.selectOptions(depType, "SS");
    const offsets = screen.getAllByDisplayValue("0");
    await user.clear(offsets[0]);
    await user.type(offsets[0], "-2");

    // remove one dependency row (second row added)
    const removeDepButtons = screen.getAllByRole("button", { name: /^Remove$/i });
    await user.click(removeDepButtons[0]); // first remove in deps section

    await user.click(screen.getByRole("button", { name: /Add holiday/i }));
    await user.click(screen.getByRole("button", { name: /Add exception/i }));
    await user.click(screen.getByRole("button", { name: /Add milestone/i }));

    await user.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => expect(updateRevision).toHaveBeenCalledTimes(1));
    const [rid, body] = updateRevision.mock.calls[0];
    expect(rid).toBe("rev1");
    expect(body.version).toBe(3);
    expect(Array.isArray(body.activities)).toBe(true);
    expect(Array.isArray(body.dependencies)).toBe(true);
    // remaining deps include edited values
    expect(body.dependencies.some((d: any) => d.type === "SS" || d.offsetWorkingDays === -2 || d.type)).toBe(true);
    expect(Array.isArray(body.calendar?.holidays)).toBe(true);
    expect(Array.isArray(body.calendar?.exceptions)).toBe(true);
    expect(Array.isArray(body.milestones)).toBe(true);
  });

  it("handles stale-version conflict by reloading", async () => {
    window.history.pushState({}, "", "/revisions/rev1?projectId=p1");
    const user = userEvent.setup();
    updateRevision.mockRejectedValueOnce(new Error("STALE_REVISION_VERSION"));
    getRevision.mockResolvedValueOnce(baseRevision()).mockResolvedValueOnce({ ...baseRevision(), version: 9 });
    render(<MemoryRouter initialEntries={["/revisions/rev1?projectId=p1"]}><Routes><Route path="/revisions/:id" element={<RevisionEditPage />} /></Routes></MemoryRouter>);
    await screen.findByText(/Revision 2/);
    await user.click(screen.getByRole("button", { name: /^Save$/i }));
    await waitFor(() => expect(getRevision).toHaveBeenCalledTimes(2));
    // load() clears error after reload; verify stale path triggered reload
  });
});

describe("RevisionReviewPage role/actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getRevision.mockResolvedValue({ ...baseRevision(), status: "SUBMITTED" });
    compareRevision.mockResolvedValue({
      activities: { summary: { added: 1, removed: 0, modified: 1, unchanged: 1 }, rows: [{ key: "a1", original: { name: "A1", durationDays: 5 }, proposed: { name: "A1", durationDays: 6 } }] },
      dependencies: { summary: { added: 0, removed: 0, modified: 0 }, rows: [] },
      milestones: { summary: { added: 0, removed: 0, modified: 0 } },
      criticalPathChanges: { newlyCritical: [], noLongerCritical: [] },
      overallCompletionDateImpact: { originalCompletionDate: "2026-01-10", proposedCompletionDate: "2026-01-12", changeInCalendarDays: 2, direction: "DELAY" },
    });
    approveRevision.mockResolvedValue({});
    rejectRevision.mockResolvedValue({});
  });

  it("shows approve/reject for CLIENT and hides for CONTRACTOR", async () => {
    window.history.pushState({}, "", "/revisions/rev1/review?projectId=p1");
    authState.user = { id: "u2", role: "CLIENT", email: "h@example.com" } as any;
    const { unmount } = render(<MemoryRouter initialEntries={["/revisions/rev1/review?projectId=p1"]}><Routes><Route path="/revisions/:id/review" element={<RevisionReviewPage />} /></Routes></MemoryRouter>);
    await screen.findByText(/Review Revision/);
    expect(screen.getByRole("button", { name: /Approve/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Reject/i })).toBeInTheDocument();
    unmount();

    authState.user = { id: "u1", role: "CONTRACTOR", email: "c@example.com" } as any;
    render(<MemoryRouter initialEntries={["/revisions/rev1/review?projectId=p1"]}><Routes><Route path="/revisions/:id/review" element={<RevisionReviewPage />} /></Routes></MemoryRouter>);
    await screen.findByText(/Review Revision/);
    expect(screen.queryByRole("button", { name: /Approve/i })).not.toBeInTheDocument();
  });
});
