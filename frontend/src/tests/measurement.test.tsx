import { screen, fireEvent, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../services/api/auth";
import { ApiError } from "../services/api/errors";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../features/programme/api/programmePlanningApi", () => ({
  getProgramme: vi.fn(),
}));

vi.mock("../features/site-operations/api/measurementApi", () => ({
  listMeasurements: vi.fn(),
  createDraftMeasurement: vi.fn(),
  updateDraftMeasurement: vi.fn(),
  submitMeasurement: vi.fn(),
  supersedeMeasurement: vi.fn(),
  getMappingsForActivity: vi.fn(),
}));

import { getProgramme } from "../features/programme/api/programmePlanningApi";
import {
  listMeasurements,
  createDraftMeasurement,
  updateDraftMeasurement,
  submitMeasurement,
  supersedeMeasurement,
  getMappingsForActivity,
} from "../features/site-operations/api/measurementApi";
import { renderApp, seedSession } from "./renderApp";

const projectId = "11111111-1111-4111-8111-111111111111";

const programmeData = {
  id: "prog-1",
  name: "Main Programme",
  activities: [
    { id: "act-1", name: "Excavation" },
    { id: "act-2", name: "Concrete Pouring" },
  ],
};

const mappingsData = [
  {
    id: "map-1",
    boqItemId: "item-1",
    boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1", quantity: 100 },
    activityId: "act-1",
    plannedQuantity: 25,
  },
  {
    id: "map-2",
    boqItemId: "item-2",
    boqItem: { description: "Rebar", unit: "kg", code: "R-01", itemNumber: "2", quantity: 5000 },
    activityId: "act-1",
    plannedQuantity: 1000,
  },
];

const measurementList = [
  {
    id: "meas-1",
    projectId,
    programmeId: "prog-1",
    stableActivityId: "act-1",
    boqItemId: "item-1",
    boqActivityLinkId: "map-1",
    measurementDate: "2026-01-15T00:00:00Z",
    measuredQuantity: 10,
    unit: "m3",
    location: "Grid A-3",
    notes: "First pour",
    evidenceId: null,
    projectDocumentId: null,
    status: "DRAFT",
    submittedById: "contractor-user",
    submittedAt: "2026-01-15T00:00:00Z",
    reviewedById: null,
    reviewedAt: null,
    reviewNotes: null,
    certifiedById: null,
    certifiedAt: null,
    rejectionReason: null,
    correctionReason: null,
    supersedesId: null,
    createdAt: "2026-01-15T00:00:00Z",
    updatedAt: "2026-01-15T00:00:00Z",
    boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1" },
    activity: { name: "Excavation" },
    programme: { name: "Main Programme" },
    submitter: { id: "contractor-user", fullName: "Demo Contractor" },
  },
  {
    id: "meas-2",
    projectId,
    programmeId: "prog-1",
    stableActivityId: "act-1",
    boqItemId: "item-1",
    boqActivityLinkId: "map-1",
    measurementDate: "2026-01-20T00:00:00Z",
    measuredQuantity: 15,
    unit: "m3",
    location: "Grid A-4",
    notes: "Second pour",
    evidenceId: null,
    projectDocumentId: null,
    status: "SUBMITTED",
    submittedById: "contractor-user",
    submittedAt: "2026-01-20T00:00:00Z",
    reviewedById: null,
    reviewedAt: null,
    reviewNotes: null,
    certifiedById: null,
    certifiedAt: null,
    rejectionReason: null,
    correctionReason: null,
    supersedesId: null,
    createdAt: "2026-01-20T00:00:00Z",
    updatedAt: "2026-01-20T00:00:00Z",
    boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1" },
    activity: { name: "Excavation" },
    programme: { name: "Main Programme" },
    submitter: { id: "contractor-user", fullName: "Demo Contractor" },
  },
];

// Measurements with REVIEWED status for supersede testing
const measurementListWithReviewed = [
  ...measurementList,
  {
    id: "meas-3",
    projectId,
    programmeId: "prog-1",
    stableActivityId: "act-1",
    boqItemId: "item-2",
    boqActivityLinkId: "map-2",
    measurementDate: "2026-01-25T00:00:00Z",
    measuredQuantity: 500,
    unit: "kg",
    location: "Grid B-1",
    notes: "Rebar delivery",
    evidenceId: null,
    projectDocumentId: null,
    status: "REVIEWED",
    submittedById: "contractor-user",
    submittedAt: "2026-01-25T00:00:00Z",
    reviewedById: "engineer-user",
    reviewedAt: "2026-01-26T00:00:00Z",
    reviewNotes: "Approved",
    certifiedById: null,
    certifiedAt: null,
    rejectionReason: null,
    correctionReason: null,
    supersedesId: null,
    createdAt: "2026-01-25T00:00:00Z",
    updatedAt: "2026-01-25T00:00:00Z",
    boqItem: { description: "Rebar", unit: "kg", code: "R-01", itemNumber: "2" },
    activity: { name: "Excavation" },
    programme: { name: "Main Programme" },
    submitter: { id: "contractor-user", fullName: "Demo Contractor" },
  },
];

describe("Site Quantity Measurement", () => {
  beforeEach(() => {
    seedSession();
    vi.resetAllMocks();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "contractor-user",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    vi.mocked(getProgramme).mockResolvedValue({ data: programmeData });
    vi.mocked(getMappingsForActivity).mockResolvedValue({ data: { mappings: mappingsData } });
    vi.mocked(listMeasurements).mockResolvedValue({ data: { measurements: [] } });
  });

  it("shows programme and activity selection", async () => {
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByText("Main Programme");
    await screen.findByRole("combobox", { name: /Activity/i });
    expect(screen.getByText("Excavation")).toBeInTheDocument();
    expect(screen.getByText("Concrete Pouring")).toBeInTheDocument();
  });

  it("loads BOQ mappings when activity selected", async () => {
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    await screen.findByText("Concrete");
    expect(screen.getByText("Rebar")).toBeInTheDocument();
    expect(screen.getByText("m3")).toBeInTheDocument();
    expect(screen.getByText("kg")).toBeInTheDocument();
  });

  it("shows measurement form when mapping selected", async () => {
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    await screen.findByText("Concrete");
    const selectButtons = screen.getAllByRole("button", { name: /Select/i });
    await userEvent.click(selectButtons[0]);
    await screen.findByText(/Record Measurement/i);
    // Field uses dt for labels
    expect(screen.getByText("Measurement Date")).toBeInTheDocument();
    expect(screen.getByText(/Measured Quantity/)).toBeInTheDocument();
    expect(screen.getByText("Location / Work Section")).toBeInTheDocument();
    expect(screen.getByText("Notes")).toBeInTheDocument();
    expect(screen.getByText("Supporting Evidence")).toBeInTheDocument();
  });

  it("creates a draft measurement when authorized", async () => {
    vi.mocked(createDraftMeasurement).mockResolvedValue({ data: { measurement: measurementList[0] } });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    await screen.findByText("Concrete");
    const selectButtons = screen.getAllByRole("button", { name: /Select/i });
    await userEvent.click(selectButtons[0]);
    await screen.findByText(/Record Measurement/i);
    const qtyInput = screen.getByPlaceholderText("0");
    fireEvent.change(qtyInput, { target: { value: "10" } });
    const locationInput = screen.getByPlaceholderText("e.g., Grid A-3, Level 2");
    fireEvent.change(locationInput, { target: { value: "Grid A-3" } });
    const notesInput = screen.getByPlaceholderText("Measurement notes, method, conditions…");
    fireEvent.change(notesInput, { target: { value: "First pour" } });
    await userEvent.click(screen.getByRole("button", { name: /Save as Draft/ }));
    expect(createDraftMeasurement).toHaveBeenCalledWith({
      projectId,
      programmeId: "prog-1",
      stableActivityId: "act-1",
      boqItemId: "item-1",
      boqActivityLinkId: "map-1",
      measurementDate: expect.any(String),
      measuredQuantity: 10,
      unit: "m3",
      location: "Grid A-3",
      notes: "First pour",
      evidenceId: null,
    });
    expect(await screen.findByText("Draft measurement created successfully.")).toBeInTheDocument();
  });

  it("handles backend validation error on draft creation", async () => {
    vi.mocked(createDraftMeasurement).mockRejectedValue(
      new ApiError(400, "measurement unit does not match boq item unit"),
    );
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    await screen.findByText("Concrete");
    const selectButtons = screen.getAllByRole("button", { name: /Select/i });
    await userEvent.click(selectButtons[0]);
    await screen.findByText(/Record Measurement/i);
    const qtyInput = screen.getByPlaceholderText("0");
    fireEvent.change(qtyInput, { target: { value: "10" } });
    await userEvent.click(screen.getByRole("button", { name: /Save as Draft/ }));
    expect(await screen.findByText(/measurement unit does not match boq item unit/i)).toBeInTheDocument();
  });

  it("edits an existing draft measurement", async () => {
    vi.mocked(listMeasurements).mockResolvedValue({ data: { measurements: measurementList } });
    vi.mocked(updateDraftMeasurement).mockResolvedValue({ data: { measurement: { ...measurementList[0], measuredQuantity: 12 } } });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    // First select the activity to load mappings
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    // Wait for mappings to load - "Concrete" appears in mappings table
    const concreteElements = await screen.findAllByText("Concrete");
    expect(concreteElements.length).toBeGreaterThan(0);
    // Now go to history and edit
    await screen.findByTestId("measurement-history-heading");
    const draftBadges = screen.getAllByTestId("status-badge").filter((el) => el.textContent === "DRAFT");
    expect(draftBadges.length).toBeGreaterThan(0);
    const editButtons = screen.getAllByRole("button", { name: /Edit/i });
    await userEvent.click(editButtons[0]);
    await waitFor(() => screen.findByTestId("record-measurement-heading"), { timeout: 5000 });
    const qtyInput = screen.getByPlaceholderText("0");
    expect(qtyInput).toHaveValue(10);
    fireEvent.change(qtyInput, { target: { value: "12" } });
    await userEvent.click(screen.getByRole("button", { name: /Update Draft/ }));
    expect(updateDraftMeasurement).toHaveBeenCalledWith("meas-1", expect.objectContaining({ measuredQuantity: 12 }));
    expect(await screen.findByText("Draft updated successfully.")).toBeInTheDocument();
  });

  it("submits a draft measurement for review", async () => {
    vi.mocked(listMeasurements).mockResolvedValue({ data: { measurements: measurementList } });
    vi.mocked(submitMeasurement).mockResolvedValue({ data: { measurement: { ...measurementList[0], status: "SUBMITTED" } } });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    // First select the activity to load mappings
    await screen.findByText("Main Programme");
    const activitySelect = screen.getByRole("combobox", { name: /Activity/i });
    await userEvent.selectOptions(activitySelect, "act-1");
    // Wait for mappings to load
    const concreteElements = await screen.findAllByText("Concrete");
    expect(concreteElements.length).toBeGreaterThan(0);
    // Now go to history and edit
    await screen.findByTestId("measurement-history-heading");
    const editButtons = screen.getAllByRole("button", { name: /Edit/i });
    await userEvent.click(editButtons[0]);
    await waitFor(() => screen.findByTestId("record-measurement-heading"), { timeout: 5000 });
    await userEvent.click(screen.getByRole("button", { name: /Submit for Review/ }));
    expect(submitMeasurement).toHaveBeenCalledWith("meas-1");
    expect(await screen.findByText("Measurement submitted for review.")).toBeInTheDocument();
  });

  it("filters measurements by status", async () => {
    vi.mocked(listMeasurements).mockResolvedValue({ data: { measurements: measurementList } });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByTestId("measurement-history-heading");
    const statusSelect = screen.getByDisplayValue("All statuses");
    await userEvent.selectOptions(statusSelect, "SUBMITTED");
    expect(listMeasurements).toHaveBeenCalledWith(projectId, expect.objectContaining({ status: "SUBMITTED" }));
  });

  it("supersedes a measurement with correction reason", async () => {
    vi.mocked(listMeasurements).mockResolvedValue({ data: { measurements: measurementListWithReviewed } });
    vi.mocked(supersedeMeasurement).mockResolvedValue({ data: { measurement: { ...measurementListWithReviewed[2], status: "SUPERSEDED" } } });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    await screen.findByTestId("measurement-history-heading");
    vi.spyOn(window, "prompt").mockReturnValue("Incorrect quantity recorded");
    const supersedeButtons = screen.getAllByRole("button", { name: /Supersede/i });
    expect(supersedeButtons.length).toBeGreaterThan(0);
    await userEvent.click(supersedeButtons[0]);
    expect(supersedeMeasurement).toHaveBeenCalledWith("meas-3", "Incorrect quantity recorded");
    expect(await screen.findByText("Measurement superseded.")).toBeInTheDocument();
  });

  it("redirects unauthorized roles to forbidden page", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "client-user",
      email: "client@example.com",
      fullName: "Demo Client",
      role: "CLIENT",
    });
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    // Should redirect to /forbidden and show "Access denied" in PageHeader title
    await screen.findByRole("heading", { name: "Access denied" });
  });

  it("shows loading state for programme", async () => {
    vi.mocked(getProgramme).mockReturnValue(new Promise(() => undefined));
    renderApp(`/projects/${projectId}/site-operations/measurements`);
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
  });
});