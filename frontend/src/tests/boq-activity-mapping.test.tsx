import { screen, fireEvent } from "@testing-library/react";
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

vi.mock("../features/boq/api/boqApi", () => ({
  listBoqs: vi.fn(),
  getBoq: vi.fn(),
  listBoqActivityMappings: vi.fn(),
  createBoqActivityMapping: vi.fn(),
  supersedeBoqActivityMapping: vi.fn(),
}));

vi.mock("../features/programme/api/programmePlanningApi", () => ({
  getProgramme: vi.fn(),
}));

import {
  listBoqs,
  getBoq,
  listBoqActivityMappings,
  createBoqActivityMapping,
  supersedeBoqActivityMapping,
} from "../features/boq/api/boqApi";
import { getProgramme } from "../features/programme/api/programmePlanningApi";
import { renderApp, seedSession } from "./renderApp";

const projectId = "11111111-1111-4111-8111-111111111111";

const boqList = [
  { id: "boq-1", title: "Bridge Deck BOQ", status: "APPROVED", version: 1, isOfficial: true },
  { id: "boq-2", title: "Foundation BOQ", status: "DRAFT", version: 1, isOfficial: false },
];

const boqDetail = {
  id: "boq-1",
  title: "Bridge Deck BOQ",
  status: "APPROVED",
  version: 1,
  isOfficial: true,
  BoqItem: [
    { id: "item-1", description: "Concrete", unit: "m3", quantity: 100, itemType: "MEASURED", sectionId: "sec-1", code: "C-01", itemNumber: "1" },
    { id: "item-2", description: "Rebar", unit: "kg", quantity: 5000, itemType: "MEASURED", sectionId: "sec-1", code: "R-01", itemNumber: "2" },
  ],
  BoqSection: [
    { id: "sec-1", title: "Section 1", sectionNumber: "1" },
  ],
};

const programmeData = {
  id: "prog-1",
  name: "Main Programme",
  activities: [
    { id: "act-1", name: "Excavation" },
    { id: "act-2", name: "Concrete Pouring" },
  ],
};

const mappingList = [
  {
    id: "map-1",
    boqId: "boq-1",
    boqItemId: "item-1",
    boqItem: { description: "Concrete", unit: "m3", code: "C-01", itemNumber: "1" },
    programmeId: "prog-1",
    programme: { name: "Main Programme" },
    activityId: "act-1",
    activity: { name: "Excavation" },
    plannedQuantity: 25,
    status: "ACTIVE",
    createdAt: "2026-01-10T00:00:00Z",
  },
];

describe("BOQ Activity Mapping", () => {
  beforeEach(() => {
    seedSession();
    vi.resetAllMocks();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "admin-user",
      email: "admin@example.com",
      fullName: "Demo Admin",
      role: "ADMIN",
    });
    vi.mocked(listBoqs).mockResolvedValue({ data: { boqs: boqList } });
    vi.mocked(getProgramme).mockResolvedValue({ data: programmeData });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
  });

  it("shows loading state for BOQs", async () => {
    vi.mocked(listBoqs).mockReturnValue(new Promise(() => undefined));
    renderApp(`/projects/${projectId}/boq/mappings`);
    expect(await screen.findByText("Loading BOQs...")).toBeInTheDocument();
  });

  it("renders BOQ list and selects a BOQ", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await screen.findByText("Foundation BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    expect(await screen.findByText("Bridge Deck BOQ — Items")).toBeInTheDocument();
    expect(await screen.findByText("Concrete")).toBeInTheDocument();
    expect(await screen.findByText("Rebar")).toBeInTheDocument();
  });

  it("shows BOQ item quantity, allocated and remaining", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Concrete");
    await userEvent.click(screen.getByRole("button", { name: /Select Concrete/ }));
    await screen.findByText("Allocate Concrete");
    expect(screen.getAllByText("100").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("0").length).toBeGreaterThanOrEqual(1);
  });

  it("creates a mapping when authorized", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
    vi.mocked(createBoqActivityMapping).mockResolvedValue({ data: { mapping: mappingList[0] } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Concrete");
    await userEvent.click(screen.getByRole("button", { name: /Select Concrete/ }));
    // Wait for programme to load (activity dropdown enabled)
    const activitySelect = await screen.findByRole("combobox", { name: /Activity/i, disabled: false });
    await userEvent.selectOptions(activitySelect, "Excavation");
    fireEvent.change(screen.getByRole("spinbutton", { name: /Planned Quantity \(m3\)/i }), { target: { value: "25" } });
    await userEvent.click(screen.getByRole("button", { name: "Create Mapping" }));
    expect(createBoqActivityMapping).toHaveBeenCalledWith("boq-1", {
      boqItemId: "item-1",
      programmeId: "prog-1",
      activityId: "act-1",
      plannedQuantity: 25,
      plannedRateMinor: null,
    });
    expect(await screen.findByText("Mapping created successfully.")).toBeInTheDocument();
  });

  it("handles backend validation error on mapping creation", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
    vi.mocked(createBoqActivityMapping).mockRejectedValue(
      new ApiError(400, "planned quantity exceeds available BOQ quantity"),
    );
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Concrete");
    await userEvent.click(screen.getByRole("button", { name: /Select Concrete/ }));
    // Wait for programme to load (activity dropdown enabled)
    const activitySelect = await screen.findByRole("combobox", { name: /Activity/i, disabled: false });
    await userEvent.selectOptions(activitySelect, "Excavation");
    await userEvent.clear(screen.getByRole("spinbutton", { name: /Planned Quantity \(m3\)/i }));
    await userEvent.type(screen.getByRole("spinbutton", { name: /Planned Quantity \(m3\)/i }), "200");
    await userEvent.click(screen.getByRole("button", { name: "Create Mapping" }));
    expect(createBoqActivityMapping).toHaveBeenCalled();
    expect(await screen.findByText(/planned quantity exceeds available BOQ quantity/i)).toBeInTheDocument();
  });

  it("lists existing mappings with status", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: mappingList } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Existing Mappings");
    expect((await screen.findAllByText("Concrete")).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText("Main Programme / Excavation")).toBeInTheDocument();
    expect(screen.getAllByText("25").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("m3").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("ACTIVE").length).toBeGreaterThanOrEqual(1);
  });

  it("supersedes an existing mapping", async () => {
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: mappingList } });
    vi.mocked(supersedeBoqActivityMapping).mockResolvedValue({ data: { mapping: { ...mappingList[0], status: "SUPERSEDED" } } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Existing Mappings");
    expect((await screen.findAllByText("Concrete")).length).toBeGreaterThanOrEqual(2);
    const qtyInput = screen.getByPlaceholderText("New qty");
    await userEvent.clear(qtyInput!);
    await userEvent.type(qtyInput!, "40");
    await userEvent.click(screen.getByRole("button", { name: "Supersede" }));
    expect(supersedeBoqActivityMapping).toHaveBeenCalledWith("map-1", {
      plannedQuantity: 40,
      plannedRateMinor: null,
    });
    expect(await screen.findByText("Mapping superseded successfully.")).toBeInTheDocument();
  });

  it("does not expose mapping creation to unauthorized roles", async () => {
    vi.mocked(authApi.me).mockResolvedValue({
      id: "contractor-user",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    vi.mocked(getBoq).mockResolvedValue({ data: { boq: boqDetail } });
    vi.mocked(listBoqActivityMappings).mockResolvedValue({ data: { mappings: [] } });
    renderApp(`/projects/${projectId}/boq/mappings`);
    await screen.findByText("Bridge Deck BOQ");
    await userEvent.click(screen.getByText("Bridge Deck BOQ").closest("li")!);
    await screen.findByText("Concrete");
    await userEvent.click(screen.getByRole("button", { name: /Select Concrete/ }));
    expect(screen.getByText("You do not have permission to create mappings.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Create Mapping/i })).not.toBeInTheDocument();
  });

  it("shows error when BOQ loading fails", async () => {
    vi.mocked(listBoqs).mockRejectedValue(new Error("server error"));
    renderApp(`/projects/${projectId}/boq/mappings`);
    expect(await screen.findByText(/failed to load boqs/i)).toBeInTheDocument();
  });
});
