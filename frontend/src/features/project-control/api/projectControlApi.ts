import { apiRequest } from "../../../services/api/client";

export interface ProjectControlSummary {
  projectId: string;
  projectName: string;
  programmeId: string;
  reportingDate: string;
  baseline: {
    id: string;
    name: string;
    createdAt: string;
    approvalReference?: string | null;
    programmeRevision?: string | null;
    status: string;
    isCurrentApproved: boolean;
  } | null;
  boq: {
    count: number;
    totalQuantity: number;
    totalBudgetMinor: number | null;
  };
  planned: {
    allocatedQuantity: number;
    allocatedBudgetMinor: number | null;
  };
  quantity: {
    measured: number;
    submitted: number;
    certified: number;
    remainingPlanned: number;
    progress: number;
  };
  earnedValue: {
    earnedValueMinor: number | null;
    plannedValueMinor: number | null;
    scheduleVarianceMinor: number | null;
    schedulePerformanceIndex: number | null;
  };
  actualCost: {
    actualCostMinor: number | null;
    unattributedActualCostMinor: number | null;
    costVarianceMinor: number | null;
    costPerformanceIndex: number | null;
  };
  reconciliation: {
    status: string;
    incomplete: boolean;
    exceptionCount: number;
    incompleteCalculationExceptions: number;
  };
  exceptions: Array<{
    code: string;
    severity: string;
    message: string;
    incomplete: boolean;
    boqItemId: string | null;
    activityId: string | null;
    projectId: string;
  }>;
  privacy: {
    internal: boolean;
    role: string;
    exposesActualCost: boolean;
    exposesCostBreakdown: boolean;
    redactedFieldsForNonInternal: string[];
  };
}

export interface BoqItemDrilldown {
  boqItem: {
    id: string;
    description: string;
    unit: string;
    code: string;
    itemNumber: string;
    boqQuantity: number;
    boqRateMinor: number | null;
    boqAmountMinor: number | null;
  };
  allocations: Array<{
    activityId: string;
    activityName: string | undefined;
    baselineId: string;
    revisionId: string;
    plannedQuantity: number;
    plannedRateMinor: number | null;
    plannedAmountMinor: number | null;
    measuredQuantity: number;
    submittedQuantity: number;
    certifiedQuantity: number;
    remainingPlannedQuantity: number;
    earnedValueMinor: number | null;
    actualCostMinor: number | null;
    budgetAtCompletionMinor: number | null;
  }>;
  measurements: Array<{
    id: string;
    stableActivityId: string;
    measuredQuantity: number;
    unit: string;
    status: string;
    submittedAt: string | null;
    certifiedAt: string | null;
    supersedesId: string | null;
    measurementDate: string;
  }>;
  expenses: Array<{
    id: string;
    amountMinor: number;
    expenseDate: string;
    description: string;
    category: string;
    supplierPayee: string | null;
  }> | [];
  actualCostTotalMinor: number | null;
  exceptions: Array<{
    code: string;
    severity: string;
    message: string;
    incomplete: boolean;
    boqItemId: string | null;
    activityId: string | null;
    projectId: string;
  }>;
  quantityProgress: number;
}

export interface ActivityDrilldown {
  activity: {
    id: string;
    name: string;
    parentId: string | null;
    isSummary: boolean;
    programmeId: string;
  };
  allocations: Array<{
    boqItemId: string;
    boqItemDescription: string | undefined;
    boqItemUnit: string | undefined;
    baselineId: string;
    revisionId: string;
    plannedQuantity: number;
    plannedRateMinor: number | null;
    plannedAmountMinor: number | null;
    measuredQuantity: number;
    submittedQuantity: number;
    certifiedQuantity: number;
    remainingPlannedQuantity: number;
    earnedValueMinor: number | null;
    actualCostMinor: number | null;
    budgetAtCompletionMinor: number | null;
    basis: string;
  }>;
  measurements: Array<{
    id: string;
    boqItemId: string;
    measuredQuantity: number;
    unit: string;
    status: string;
    submittedAt: string | null;
    certifiedAt: string | null;
    supersedesId: string | null;
    measurementDate: string;
  }>;
  quantityProgress: number;
  plannedBudgetMinor: number | null;
  earnedValueMinor: number | null;
  actualCostMinor: number | null;
  budgetAtCompletionMinor: number | null;
  exceptions: Array<{
    code: string;
    severity: string;
    message: string;
    incomplete: boolean;
    boqItemId: string | null;
    activityId: string | null;
    projectId: string;
  }>;
}

export const projectControlApi = {
  getSummary: (projectId: string, params: {
    asOf?: string;
    baselineId?: string;
    revisionId?: string;
    programmeId?: string;
  } = {}) => {
    const search = new URLSearchParams();
    if (params.asOf) search.set("asOf", params.asOf);
    if (params.baselineId) search.set("baselineId", params.baselineId);
    if (params.revisionId) search.set("revisionId", params.revisionId);
    if (params.programmeId) search.set("programmeId", params.programmeId);
    const query = search.toString() ? `?${search}` : "";
    return apiRequest<ProjectControlSummary>(`/projects/${encodeURIComponent(projectId)}/project-control/summary${query}`);
  },

  getBoqItemDrilldown: (projectId: string, boqItemId: string, params: {
    asOf?: string;
    baselineId?: string;
    revisionId?: string;
    programmeId?: string;
  } = {}) => {
    const search = new URLSearchParams();
    if (params.asOf) search.set("asOf", params.asOf);
    if (params.baselineId) search.set("baselineId", params.baselineId);
    if (params.revisionId) search.set("revisionId", params.revisionId);
    if (params.programmeId) search.set("programmeId", params.programmeId);
    const query = search.toString() ? `?${search}` : "";
    return apiRequest<BoqItemDrilldown>(`/projects/${encodeURIComponent(projectId)}/project-control/boq-items/${encodeURIComponent(boqItemId)}${query}`);
  },

  getActivityDrilldown: (projectId: string, activityId: string, params: {
    asOf?: string;
    baselineId?: string;
    revisionId?: string;
    programmeId?: string;
  } = {}) => {
    const search = new URLSearchParams();
    if (params.asOf) search.set("asOf", params.asOf);
    if (params.baselineId) search.set("baselineId", params.baselineId);
    if (params.revisionId) search.set("revisionId", params.revisionId);
    if (params.programmeId) search.set("programmeId", params.programmeId);
    const query = search.toString() ? `?${search}` : "";
    return apiRequest<ActivityDrilldown>(`/projects/${encodeURIComponent(projectId)}/project-control/activities/${encodeURIComponent(activityId)}${query}`);
  },
};