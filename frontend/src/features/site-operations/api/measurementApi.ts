import { apiRequest } from "../../../services/api/client";

export interface Measurement {
  id: string;
  projectId: string;
  programmeId: string;
  stableActivityId: string;
  boqItemId: string;
  boqActivityLinkId: string | null;
  measurementDate: string;
  measuredQuantity: number;
  unit: string;
  location: string | null;
  notes: string | null;
  evidenceId: string | null;
  projectDocumentId: string | null;
  status: "DRAFT" | "SUBMITTED" | "REVIEWED" | "CERTIFIED" | "REJECTED" | "SUPERSEDED";
  submittedById: string | null;
  submittedAt: string | null;
  reviewedById: string | null;
  reviewedAt: string | null;
  reviewNotes: string | null;
  certifiedById: string | null;
  certifiedAt: string | null;
  rejectionReason: string | null;
  correctionReason: string | null;
  supersedesId: string | null;
  createdAt: string;
  updatedAt: string;
  boqItem?: {
    id: string;
    description: string;
    unit: string;
    quantity: number;
    code?: string | null;
    itemNumber?: string | null;
  };
  activity?: {
    id: string;
    name: string;
  };
  programme?: {
    id: string;
    name: string;
  };
  submitter?: {
    id: string;
    fullName: string;
  };
}

export interface MeasurementFilters {
  status?: string;
  stableActivityId?: string;
  boqItemId?: string;
  boqActivityLinkId?: string;
  from?: string;
  to?: string;
  includeSuperseded?: boolean;
}

export async function listMeasurements(projectId: string, filters: MeasurementFilters = {}) {
  const params = new URLSearchParams({ projectId });
  if (filters.status) params.set("status", filters.status);
  if (filters.stableActivityId) params.set("stableActivityId", filters.stableActivityId);
  if (filters.boqItemId) params.set("boqItemId", filters.boqItemId);
  if (filters.boqActivityLinkId) params.set("boqActivityLinkId", filters.boqActivityLinkId);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (filters.includeSuperseded) params.set("includeSuperseded", "true");
  return apiRequest<{ data: { measurements: Measurement[] } }>(`/measurement?${params.toString()}`);
}

export async function createDraftMeasurement(body: {
  projectId: string;
  programmeId: string;
  stableActivityId: string;
  boqItemId: string;
  boqActivityLinkId?: string | null;
  measurementDate: string;
  measuredQuantity: number;
  unit: string;
  location?: string | null;
  notes?: string | null;
  evidenceId?: string | null;
  projectDocumentId?: string | null;
}) {
  return apiRequest<{ data: { measurement: Measurement } }>("/measurement", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateDraftMeasurement(measurementId: string, body: {
  measurementDate?: string;
  measuredQuantity?: number;
  unit?: string;
  location?: string | null;
  notes?: string | null;
  evidenceId?: string | null;
  projectDocumentId?: string | null;
}) {
  return apiRequest<{ data: { measurement: Measurement } }>(`/measurement/${encodeURIComponent(measurementId)}`, {
    method: "PATCH",
    body: JSON.stringify(body),
  });
}

export async function submitMeasurement(measurementId: string) {
  return apiRequest<{ data: { measurement: Measurement } }>(`/measurement/${encodeURIComponent(measurementId)}/submit`, {
    method: "POST",
    body: JSON.stringify({}),
  });
}

export async function supersedeMeasurement(measurementId: string, correctionReason: string) {
  return apiRequest<{ data: { measurement: Measurement } }>(`/measurement/${encodeURIComponent(measurementId)}/supersede`, {
    method: "POST",
    body: JSON.stringify({ correctionReason }),
  });
}

export async function certifiedMeasurementTotal(projectId: string, filters: { stableActivityId?: string; boqItemId?: string } = {}) {
  const params = new URLSearchParams({ projectId });
  if (filters.stableActivityId) params.set("stableActivityId", filters.stableActivityId);
  if (filters.boqItemId) params.set("boqItemId", filters.boqItemId);
  return apiRequest<{ data: { certifiedTotal: string } }>(`/measurement/certified-total?${params.toString()}`);
}

export async function getMappingsForActivity(programmeId: string, activityId: string) {
  return apiRequest<{ data: { mappings: Array<{
    id: string;
    boqItemId: string;
    boqItem: { description: string; unit: string; code?: string | null; itemNumber?: string | null; quantity: number };
    activityId: string;
    plannedQuantity: number;
  }> } }>(`/boq/programme/${encodeURIComponent(programmeId)}/activities/${encodeURIComponent(activityId)}/mappings`);
}