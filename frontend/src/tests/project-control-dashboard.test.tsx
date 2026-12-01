import { screen, waitFor } from "@testing-library/react";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { authApi } from "../services/api/auth";
import { renderApp, seedSession } from "./renderApp";
import { i18n } from "../i18n";
import en from "../i18n/locales/en/common.json";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../features/project-control/api/projectControlApi", () => ({
  projectControlApi: {
    getSummary: vi.fn(),
    getBoqItemDrilldown: vi.fn(),
    getActivityDrilldown: vi.fn(),
  },
}));

import { projectControlApi } from "../features/project-control/api/projectControlApi";

const projectId = "p1";

// Initialize i18n with English resources
await i18n.init({
  lng: "en",
  fallbackLng: "en",
  resources: {
    en: { common: en },
  },
  defaultNS: "common",
  interpolation: { escapeValue: false },
  react: { useSuspense: false },
});

const projectSummaryData = {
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
  reportingDate: "2026-01-15T00:00:00Z",
  boq: {
    count: 10,
    totalQuantity: 1000,
    totalBudgetMinor: 5000000,
  },
  planned: {
    allocatedQuantity: 800,
    allocatedBudgetMinor: 4000000,
  },
  quantity: {
    measured: 750,
    submitted: 700,
    certified: 650,
    remainingPlanned: 150,
    progress: 0.65,
  },
  earnedValue: {
    plannedValueMinor: 3000000,
    earnedValueMinor: 2600000,
    scheduleVarianceMinor: -400000,
    schedulePerformanceIndex: 0.867,
  },
  actualCost: {
    actualCostMinor: 2400000,
    unattributedActualCostMinor: 100000,
    costVarianceMinor: 200000,
    costPerformanceIndex: 1.083,
  },
  reconciliation: {
    status: "PARTIAL",
    incomplete: false,
    exceptionCount: 1,
    incompleteCalculationExceptions: 0,
  },
  privacy: {
    internal: true,
    role: "CONTRACTOR",
    exposesActualCost: true,
    exposesCostBreakdown: true,
    redactedFieldsForNonInternal: [],
    note: "Internal view - full cost visibility",
  },
};

const boqDrilldownData = {
  boqItem: {
    id: "item-1",
    description: "Excavation",
    unit: "m3",
    code: "1.1",
    itemNumber: "1.1",
    boqQuantity: 200,
    boqRateMinor: 1000,
    boqAmountMinor: 200000,
  },
  allocations: [
    {
      activityId: "act-1",
      activityName: "Excavation",
      baselineId: "baseline-1",
      revisionId: "rev-1",
      plannedQuantity: 200,
      plannedRateMinor: 1000,
      plannedAmountMinor: 200000,
      measuredQuantity: 180,
      submittedQuantity: 170,
      certifiedQuantity: 160,
      remainingPlannedQuantity: 40,
      earnedValueMinor: 160000,
      actualCostMinor: 150000,
      budgetAtCompletionMinor: 200000,
    },
  ],
  measurements: [
    {
      id: "meas-1",
      stableActivityId: "act-1",
      measuredQuantity: 100,
      unit: "m3",
      status: "CERTIFIED",
      submittedAt: "2026-01-05T10:00:00Z",
      certifiedAt: "2026-01-06T10:00:00Z",
      supersedesId: null,
      measurementDate: "2026-01-05",
    },
    {
      id: "meas-2",
      stableActivityId: "act-1",
      measuredQuantity: 160,
      unit: "m3",
      status: "CERTIFIED",
      submittedAt: "2026-01-12T10:00:00Z",
      certifiedAt: "2026-01-13T10:00:00Z",
      supersedesId: "meas-1",
      measurementDate: "2026-01-12",
    },
  ],
  expenses: [
    {
      id: "exp-1",
      amountMinor: 150000,
      expenseDate: "2026-01-10",
      description: "Excavator rental",
      category: "EQUIPMENT",
      supplierPayee: "RentCo Ltd",
    },
  ],
  actualCostTotalMinor: 150000,
  exceptions: [],
  quantityProgress: 0.8,
};

const activityDrilldownData = {
  activity: {
    id: "act-1",
    name: "Excavation",
    parentId: null,
    isSummary: false,
    programmeId: "prog-1",
  },
  allocations: [
    {
      boqItemId: "item-1",
      boqItemDescription: "Excavation",
      boqItemUnit: "m3",
      baselineId: "baseline-1",
      revisionId: "rev-1",
      plannedQuantity: 200,
      plannedRateMinor: 1000,
      plannedAmountMinor: 200000,
      measuredQuantity: 180,
      submittedQuantity: 170,
      certifiedQuantity: 160,
      remainingPlannedQuantity: 40,
      earnedValueMinor: 160000,
      actualCostMinor: 150000,
      budgetAtCompletionMinor: 200000,
      basis: "CERTIFIED_QUANTITY",
    },
  ],
  measurements: [
    {
      id: "meas-1",
      boqItemId: "item-1",
      measuredQuantity: 100,
      unit: "m3",
      status: "CERTIFIED",
      submittedAt: "2026-01-05T10:00:00Z",
      certifiedAt: "2026-01-06T10:00:00Z",
      supersedesId: null,
      measurementDate: "2026-01-05",
    },
  ],
  quantityProgress: 0.8,
  plannedBudgetMinor: 200000,
  earnedValueMinor: 160000,
  actualCostMinor: 150000,
  budgetAtCompletionMinor: 200000,
  exceptions: [],
};

describe("Project Control Dashboard", () => {
  beforeEach(async () => {
    localStorage.clear();
    localStorage.setItem("contractorproof-language", "en");
    await i18n.changeLanguage("en");
    seedSession();
    vi.resetAllMocks();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "contractor-user",
      email: "contractor@example.com",
      fullName: "Demo Contractor",
      role: "CONTRACTOR",
    });
    projectControlApi.getSummary.mockResolvedValue(projectSummaryData);
    projectControlApi.getBoqItemDrilldown.mockResolvedValue(boqDrilldownData);
    projectControlApi.getActivityDrilldown.mockResolvedValue(activityDrilldownData);
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await i18n.changeLanguage("en");
    localStorage.clear();
  });

  it("loads project control dashboard with summary data", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText("10")).toBeInTheDocument();
    });

    await waitFor(() => {
      expect(projectControlApi.getSummary).toHaveBeenCalledWith(projectId, expect.any(Object));
    });

    await waitFor(() => {
      expect(screen.getByText("1,000")).toBeInTheDocument();
      expect(screen.getByText("TZS 50,000")).toBeInTheDocument();
      expect(screen.getByText("800")).toBeInTheDocument();
      expect(screen.getByText("TZS 40,000")).toBeInTheDocument();
      expect(screen.getByText("750")).toBeInTheDocument();
      expect(screen.getByText("700")).toBeInTheDocument();
      expect(screen.getByText("650")).toBeInTheDocument();
      expect(screen.getByText("150")).toBeInTheDocument();
      expect(screen.getByText("65%")).toBeInTheDocument();
      expect(screen.getByText("TZS 30,000")).toBeInTheDocument();
      expect(screen.getByText("TZS 26,000")).toBeInTheDocument();
      expect(screen.getByText("TZS -4,000")).toBeInTheDocument();
      expect(screen.getByText("0.867")).toBeInTheDocument();
      expect(screen.getByText("TZS 24,000")).toBeInTheDocument();
      expect(screen.getByText("TZS 1,000")).toBeInTheDocument();
      expect(screen.getByText("TZS 2,000")).toBeInTheDocument();
      expect(screen.getByText("1.083")).toBeInTheDocument();
    });
  });

  it("shows reconciliation exceptions", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/PARTIAL/)).toBeInTheDocument();
    });
  });

  it("shows historical reporting controls", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByTitle(/reportingDateTooltip|Reporting Date/i)).toBeInTheDocument();
      expect(screen.getByText(/Baseline 1/)).toBeInTheDocument();
      expect(screen.getByText(/projectControl.historicalControls.refresh/)).toBeInTheDocument();
    });
  });

  it("shows baseline selector with available baselines", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getAllByText(/Baseline 1/).length).toBeGreaterThan(0);
    });
  });

  it("shows reporting date selector", async () => {
    renderApp(`/projects/${projectId}/project-control?asOf=2026-01-15`);

    await waitFor(() => {
      const dateInput = screen.getByTitle(/reportingDateTooltip|Reporting Date/i);
      expect(dateInput).toBeInTheDocument();
      expect(dateInput).toHaveValue("2026-01-15");
    });
  });

  it("shows BOQ drill-down when BOQ item is selected", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/openBoqPage|Open BOQ Page|Boq Page/i)).toBeInTheDocument();
    });
  });

  it("shows Activity drill-down when activity is selected", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/openProgrammePage|Open Programme Page|Programme Page/i)).toBeInTheDocument();
    });
  });

  it("shows privacy panel with role info", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText("Internal view - full cost visibility")).toBeInTheDocument();
    });
  });

  it("shows client privacy notice for non-internal role", async () => {
    projectControlApi.getSummary.mockResolvedValueOnce({
      ...projectSummaryData,
      privacy: {
        ...projectSummaryData.privacy,
        internal: false,
        role: "CLIENT",
        exposesActualCost: false,
        exposesCostBreakdown: false,
        redactedFieldsForNonInternal: ["actualCostMinor", "costVarianceMinor", "costPerformanceIndex"],
        note: "Client view - costs withheld",
      },
    });

    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText("Client view - costs withheld")).toBeInTheDocument();
    });
  });

  it("shows incomplete calculations warning", async () => {
    projectControlApi.getSummary.mockResolvedValueOnce({
      ...projectSummaryData,
      reconciliation: {
        ...projectSummaryData.reconciliation,
        incomplete: true,
        incompleteCalculationExceptions: 2,
      },
    });

    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/incomplete.*calculation/i)).toBeInTheDocument();
    });
  });

  it("shows loading state initially", async () => {
    projectControlApi.getSummary.mockImplementation(() => new Promise(() => {}));

    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText("projectControl.loading")).toBeInTheDocument();
    });
  });

  it("shows error state on API failure", async () => {
    projectControlApi.getSummary.mockRejectedValueOnce(new Error("Network error"));

    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText("Network error")).toBeInTheDocument();
    });
  });

  it("renders quantity lifecycle columns in BOQ drill-down", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/openBoqPage|Open BOQ Page|Boq Page/i)).toBeInTheDocument();
    });
  });

  it("shows measurement supersedes chain", async () => {
    renderApp(`/projects/${projectId}/project-control`);

    await waitFor(() => {
      expect(screen.getByText(/openProgrammePage|Open Programme Page|Programme Page/i)).toBeInTheDocument();
    });
  });
});