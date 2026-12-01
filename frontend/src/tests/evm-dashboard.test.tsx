import { screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../services/api/auth";
import { renderApp, seedSession } from "./renderApp";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../features/evm/api/evmApi", () => ({
  evmApi: {
    getProjectEvm: vi.fn(),
    getProjectQuantityEvm: vi.fn(),
    listBaselines: vi.fn(),
  },
}));

import { evmApi } from "../features/evm/api/evmApi";

const projectId = "11111111-1111-4111-8111-111111111111";

const traditionalEvmData = {
  projectId,
  projectName: "Test Project",
  programmeId: "prog-1",
  baseline: {
    id: "baseline-1",
    name: "Baseline 1",
    createdAt: "2026-01-01T00:00:00Z",
    isCurrentApproved: true,
    approvalReference: "BL1",
    status: "APPROVED",
  },
  asOf: "2026-01-15T00:00:00Z",
  currency: "minor",
  budget: { bacMinor: 100000, source: "BOQ", allocationMethod: "duration-weighted", note: "Test budget" },
  actualCost: { acMinor: 30000, reliable: true, source: "ProjectExpense:ACTIVE", note: "Test AC" },
  project: {
    pvMinor: 50000,
    evMinor: 40000,
    acMinor: 30000,
    bacMinor: 100000,
    svMinor: -10000,
    cvMinor: 10000,
    spi: 0.8,
    cpi: 1.333,
    eacMinor: 75000,
    etcMinor: 45000,
    vacMinor: 25000,
    tcpi: 1.2,
  },
  wbs: [
    {
      wbsId: "wbs-1",
      name: "Construction",
      parentId: null,
      isSummary: true,
      leafActivityCount: 2,
      bacMinor: 100000,
      pvMinor: 50000,
      evMinor: 40000,
      acMinor: 30000,
      metrics: { spi: 0.8, cpi: 1.333 },
    },
  ],
  activities: [
    {
      activityId: "act-1",
      stableActivityId: "act-1",
      name: "Excavation",
      parentId: "wbs-1",
      isSummary: false,
      plannedStart: "2026-01-01",
      plannedFinish: "2026-01-10",
      executionStatus: "COMPLETED",
      percentComplete: 100,
      bacMinor: 50000,
      pvMinor: 50000,
      evMinor: 50000,
      acMinor: 20000,
      metrics: { spi: 1, cpi: 2.5 },
    },
    {
      activityId: "act-2",
      stableActivityId: "act-2",
      name: "Concrete",
      parentId: "wbs-1",
      isSummary: false,
      plannedStart: "2026-01-11",
      plannedFinish: "2026-01-20",
      executionStatus: "IN_PROGRESS",
      percentComplete: 50,
      bacMinor: 50000,
      pvMinor: 25000,
      evMinor: 25000,
      acMinor: 10000,
      metrics: { spi: 1, cpi: 2.5 },
    },
  ],
  timePhased: [
    { date: "2026-01-01", pvMinor: 0, evMinor: 0, acMinor: 0 },
    { date: "2026-01-08", pvMinor: 25000, evMinor: 25000, acMinor: 15000 },
    { date: "2026-01-15", pvMinor: 50000, evMinor: 40000, acMinor: 30000 },
  ],
  trends: {
    pv: [{ date: "2026-01-01", pvMinor: 0 }, { date: "2026-01-08", pvMinor: 25000 }, { date: "2026-01-15", pvMinor: 50000 }],
    ev: [{ date: "2026-01-01", evMinor: 0 }, { date: "2026-01-08", evMinor: 25000 }, { date: "2026-01-15", evMinor: 40000 }],
    ac: [{ date: "2026-01-01", acMinor: 0 }, { date: "2026-01-08", acMinor: 15000 }, { date: "2026-01-15", acMinor: 30000 }],
  },
  forecast: {
    assumptions: {
      method: "CPI",
      eacFormula: "BAC / CPI",
      etcFormula: "EAC - AC",
      vacFormula: "BAC - EAC",
      tcpiFormula: "(BAC - EV) / (BAC - AC)",
      notes: ["Test note"],
    },
    available: true,
    note: "Forecast available",
  },
  privacy: {
    internal: true,
    role: "CONTRACTOR",
    exposesActualCost: true,
    exposesCostBreakdown: true,
    redactedFieldsForNonInternal: [],
    note: "Internal view",
  },
  disclaimers: ["Test disclaimer"],
  dataQuality: {
    programmeAvailable: true,
    baselineAvailable: true,
    executionAvailable: true,
    progressUpdatesAvailable: true,
    actualCostReliable: true,
    bacAvailable: true,
    limitations: [],
  },
};

const quantityEvmData = {
  projectId,
  projectName: "Test Project",
  programmeId: "prog-1",
  baseline: {
    id: "baseline-1",
    name: "Baseline 1",
    createdAt: "2026-01-01T00:00:00Z",
    isCurrentApproved: true,
    approvalReference: "BL1",
    status: "APPROVED",
  },
  asOf: "2026-01-15T00:00:00Z",
  currency: "minor",
  basis: "CERTIFIED_QUANTITY",
  budget: { bacMinor: 100000, source: "BoQ-Activity-Link + BoqItem rates", note: "BAC derived from approved BoQ activity allocations and rates" },
  actualCost: { acMinor: 30000, reliable: true, source: "ProjectExpense:ACTIVE", note: "Test AC" },
  project: {
    pvMinor: 50000,
    evMinor: 40000,
    acMinor: 30000,
    bacMinor: 100000,
    svMinor: -10000,
    cvMinor: 10000,
    spi: 0.8,
    cpi: 1.333,
    eacMinor: 75000,
    etcMinor: 45000,
    vacMinor: 25000,
    tcpi: 1.2,
  },
  quantity: {
    project: {
      plannedQuantity: 100,
      certifiedQuantity: 80,
      quantityProgress: 0.8,
      overAllocated: false,
    },
  },
  wbs: [
    {
      wbsId: "wbs-1",
      name: "Construction",
      parentId: null,
      isSummary: true,
      leafActivityCount: 2,
      bacMinor: 100000,
      pvMinor: 50000,
      evMinor: 40000,
      acMinor: 30000,
      plannedQuantity: 100,
      certifiedQuantity: 80,
      quantityProgress: 0.8,
      overAllocated: false,
      metrics: { spi: 0.8, cpi: 1.333 },
    },
  ],
  activities: [
    {
      activityId: "act-1",
      stableActivityId: "act-1",
      boqItemId: "item-1",
      name: "Excavation",
      parentId: "wbs-1",
      plannedQuantity: 50,
      certifiedQuantity: 50,
      plannedRateMinor: 1000,
      plannedAmountMinor: 50000,
      quantityProgress: 1,
      overAllocated: false,
      pvMinor: 50000,
      evMinor: 50000,
      acMinor: 20000,
      bacMinor: 50000,
      metrics: { spi: 1, cpi: 2.5 },
      basis: "CERTIFIED_QUANTITY",
      notes: [],
    },
    {
      activityId: "act-2",
      stableActivityId: "act-2",
      boqItemId: "item-2",
      name: "Concrete",
      parentId: "wbs-1",
      plannedQuantity: 50,
      certifiedQuantity: 30,
      plannedRateMinor: 1000,
      plannedAmountMinor: 50000,
      quantityProgress: 0.6,
      overAllocated: false,
      pvMinor: 25000,
      evMinor: 15000,
      acMinor: 10000,
      bacMinor: 50000,
      metrics: { spi: 0.6, cpi: 1.5 },
      basis: "CERTIFIED_QUANTITY",
      notes: [],
    },
  ],
  timePhased: [
    { date: "2026-01-01", pvMinor: 0, evMinor: 0, acMinor: 0, certifiedQtyProject: 0, quantityProgressProject: 0 },
    { date: "2026-01-08", pvMinor: 25000, evMinor: 25000, acMinor: 15000, certifiedQtyProject: 40, quantityProgressProject: 0.4 },
    { date: "2026-01-15", pvMinor: 50000, evMinor: 40000, acMinor: 30000, certifiedQtyProject: 80, quantityProgressProject: 0.8 },
  ],
  trends: {
    pv: [{ date: "2026-01-01", pvMinor: 0 }, { date: "2026-01-08", pvMinor: 25000 }, { date: "2026-01-15", pvMinor: 50000 }],
    ev: [{ date: "2026-01-01", evMinor: 0 }, { date: "2026-01-08", evMinor: 25000 }, { date: "2026-01-15", evMinor: 40000 }],
    ac: [{ date: "2026-01-01", acMinor: 0 }, { date: "2026-01-08", acMinor: 15000 }, { date: "2026-01-15", acMinor: 30000 }],
  },
  forecast: {
    assumptions: {
      method: "CPI",
      eacFormula: "BAC / CPI",
      etcFormula: "EAC - AC",
      vacFormula: "BAC - EAC",
      tcpiFormula: "(BAC - EV) / (BAC - AC)",
      notes: ["Test note"],
    },
    available: true,
    note: "Forecast available",
  },
  privacy: {
    internal: true,
    role: "CONTRACTOR",
    exposesActualCost: true,
    exposesCostBreakdown: true,
    redactedFieldsForNonInternal: ["plannedRateMinor", "plannedAmountMinor"],
    note: "Internal view",
  },
  disclaimers: ["Test disclaimer"],
  dataQuality: {
    programmeAvailable: true,
    baselineAvailable: true,
    executionAvailable: true,
    progressUpdatesAvailable: true,
    actualCostReliable: true,
    bacAvailable: true,
    limitations: [],
  },
};

const baselinesData = {
  baselines: [
    { id: "baseline-1", name: "Baseline 1", status: "APPROVED", approvalReference: "BL1" },
    { id: "baseline-2", name: "Baseline 2", status: "APPROVED", approvalReference: "BL2" },
  ],
};

describe("EVM Dashboard", () => {
  beforeEach(() => {
    seedSession();
    vi.resetAllMocks();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "contractor-user",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    evmApi.getProjectEvm.mockResolvedValue({ evm: traditionalEvmData });
    evmApi.getProjectQuantityEvm.mockResolvedValue({ evm: quantityEvmData });
    evmApi.listBaselines.mockResolvedValue(baselinesData);
  });

  it("loads traditional EVM dashboard with project data", async () => {
    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getByText("Earned Value Management (EVM)")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(evmApi.getProjectEvm).toHaveBeenCalledWith(projectId, expect.any(Object));
    });

    await waitFor(() => {
      expect(screen.getByText("PV (Planned Value)")).toBeInTheDocument();
      expect(screen.getByText("EV (Earned Value)")).toBeInTheDocument();
      expect(screen.getByText("AC (Actual Cost)")).toBeInTheDocument();
      // BAC appears in metric card label and table header - use getAllByText
      expect(screen.getAllByText("BAC").length).toBeGreaterThan(0);
    });

    // Traditional mode shows WBS items, not activities
    expect(screen.getByText("Construction")).toBeInTheDocument();
  });

  it("loads quantity-based EVM dashboard when mode is quantity", async () => {
    renderApp(`/projects/${projectId}/evm?mode=quantity`);

    await waitFor(() => {
      expect(screen.getByText("Earned Value Management (EVM)")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(evmApi.getProjectQuantityEvm).toHaveBeenCalledWith(projectId, expect.any(Object));
    });

    await waitFor(() => {
      // Certified Qty appears in metric card label and table header
      expect(screen.getAllByText("Certified Qty").length).toBeGreaterThan(0);
      // Planned Qty appears in metric card label and table header
      expect(screen.getAllByText("Planned Qty").length).toBeGreaterThan(0);
      // Qty Progress appears in metric card label and table header
      expect(screen.getAllByText("Qty Progress").length).toBeGreaterThan(0);
      expect(screen.getByText("Over-allocated")).toBeInTheDocument();
    });

    // Quantity mode shows activities
    expect(screen.getByText("Excavation")).toBeInTheDocument();
    expect(screen.getByText("Concrete")).toBeInTheDocument();
  });

  it("shows baseline selector with available baselines", async () => {
    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getAllByText(/Baseline 1/).length).toBeGreaterThan(0);
      expect(screen.getAllByText(/Baseline 2/).length).toBeGreaterThan(0);
    });
  });

  it("shows reporting date selector", async () => {
    renderApp(`/projects/${projectId}/evm?asOf=2026-01-15`);

    await waitFor(() => {
      const dateInput = screen.getByLabelText(/Reporting date.*as.of/i);
      expect(dateInput).toBeInTheDocument();
      expect(dateInput).toHaveValue("2026-01-15");
    });
  });

  it("shows privacy warning for client role", async () => {
    evmApi.getProjectEvm.mockResolvedValueOnce({
      evm: {
        ...traditionalEvmData,
        privacy: { ...traditionalEvmData.privacy, internal: false, role: "CLIENT" },
        project: { ...traditionalEvmData.project, acMinor: null, cvMinor: null, cpi: null, eacMinor: null, etcMinor: null, vacMinor: null, tcpi: null },
      },
    });

    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getAllByText(/Actual cost.*withheld/i).length).toBeGreaterThan(0);
    });
  });

  it("shows data quality warnings when BAC unavailable", async () => {
    evmApi.getProjectEvm.mockResolvedValueOnce({
      evm: {
        ...traditionalEvmData,
        dataQuality: { ...traditionalEvmData.dataQuality, bacAvailable: false, limitations: ["BAC unavailable"] },
      },
    });

    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getByText(/BAC unavailable/i)).toBeInTheDocument();
    });
  });

  it("shows over-allocation warning in quantity mode", async () => {
    evmApi.getProjectQuantityEvm.mockResolvedValueOnce({
      evm: {
        ...quantityEvmData,
        quantity: { project: { ...quantityEvmData.quantity.project, overAllocated: true } },
      },
    });

    renderApp(`/projects/${projectId}/evm?mode=quantity`);

    await waitFor(() => {
      expect(screen.getByText(/Over-allocation detected/i)).toBeInTheDocument();
    });
  });

  it("displays activity table with quantity columns in quantity mode", async () => {
    renderApp(`/projects/${projectId}/evm?mode=quantity`);

    await waitFor(() => {
      expect(screen.getByText("BoQ Item")).toBeInTheDocument();
      expect(screen.getByText("Planned Qty")).toBeInTheDocument();
      expect(screen.getByText("Certified Qty")).toBeInTheDocument();
      expect(screen.getByText("Qty Progress")).toBeInTheDocument();
      expect(screen.getByText("Over-alloc")).toBeInTheDocument();
      expect(screen.getByText("Rate")).toBeInTheDocument();
    });
  });

  it("displays WBS table in traditional mode", async () => {
    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getByText("WBS performance")).toBeInTheDocument();
      expect(screen.getByText("Leaf activities")).toBeInTheDocument();
    });
  });

  it("shows loading state initially", async () => {
    evmApi.getProjectEvm.mockImplementation(() => new Promise(() => {})); // never resolves

    renderApp(`/projects/${projectId}/evm`);

    expect(screen.getByText("Loading EVM dashboard")).toBeInTheDocument();
  });

  it("shows error state on API failure", async () => {
    evmApi.getProjectEvm.mockRejectedValueOnce(new Error("Network error"));

    renderApp(`/projects/${projectId}/evm`);

    await waitFor(() => {
      expect(screen.getByText(/Error: Network error/i)).toBeInTheDocument();
    });
  });
});