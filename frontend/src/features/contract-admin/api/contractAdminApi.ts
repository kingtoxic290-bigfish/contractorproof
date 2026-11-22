import { apiRequest } from "../../../services/api/client";

export type ContractAdminVariation = {
  id: string; projectId: string; reference: string; title: string; description: string; reason?: string | null; status: string; version: number;
  claimedCostMinor?: number | null; assessedCostMinor?: number | null; approvedCostMinor?: number | null; currency: string;
  boqImpactSummary?: string | null; scheduleImpactSummary?: string | null; linkedCommunicationId?: string | null; linkedProgrammeId?: string | null; stableActivityId?: string | null;
  clarificationRequest?: string | null; decisionReason?: string | null;
  Items?: Array<{ id: string; itemType: string; description: string; boqItemId?: string|null; unit?: string|null; quantity?: string|null; rateMinor?: number|null; amountMinor: number }>;
  EvidenceLinks?: Array<{ id: string; evidenceId?: string|null; fileName?: string|null; caption?: string|null }>;
  History?: Array<{ id: string; action: string; fromStatus?: string|null; toStatus?: string|null; reason?: string|null; version?: number|null; createdAt: string; Actor?: { fullName: string } }>;
  ContractualImpacts?: Array<{ id: string; impactType: string; status: string; beforeContractValueMinor?: number|null; afterContractValueMinor?: number|null; approvedCostDeltaMinor?: number|null; approvedAt: string; reason?: string|null }>;
  CreatedBy?: { fullName: string }; SubmittedBy?: { fullName: string }|null; ReviewedBy?: { fullName: string }|null; DecidedBy?: { fullName: string }|null;
  submittedAt?: string|null; reviewedAt?: string|null; decidedAt?: string|null; createdAt: string; updatedAt: string;
};
export type EotApplication = {
  id: string; projectId: string; reference: string; title: string; delayEventDescription: string; contractualBasis?: string|null; linkedVariationId?: string|null; status: string; version: number;
  claimedDays?: number|null; assessedDays?: number|null; approvedDays?: number|null;
  originalCompletionDate?: string|null; revisedCompletionDate?: string|null;
  mitigationNotes?: string|null; programmeImpactSummary?: string|null; linkedProgrammeId?: string|null; linkedBaselineId?: string|null; linkedRevisionId?: string|null; linkedCommunicationId?: string|null; stableActivityId?: string|null;
  clarificationRequest?: string|null; decisionReason?: string|null;
  LinkedVariation?: { id: string; reference: string; status: string; title: string }|null;
  EvidenceLinks?: Array<{ id: string; evidenceId?: string|null; fileName?: string|null; caption?: string|null }>;
  History?: Array<{ id: string; action: string; fromStatus?: string|null; toStatus?: string|null; reason?: string|null; version?: number|null; createdAt: string; Actor?: { fullName: string } }>;
  ContractualImpacts?: Array<{ id: string; impactType: string; status: string; beforeContractEndDate?: string|null; afterContractEndDate?: string|null; approvedDaysDelta?: number|null; approvedAt: string; reason?: string|null }>;
  CreatedBy?: { fullName: string }; submittedAt?: string|null; reviewedAt?: string|null; decidedAt?: string|null; createdAt: string; updatedAt: string;
};

const BASE = "/api/v1/contract-admin";
export const contractAdminApi = {
  listVariations: (projectId: string) => apiRequest<ContractAdminVariation[]>(`${BASE}/projects/${projectId}/variations`),
  getVariation: (id: string) => apiRequest<ContractAdminVariation>(`${BASE}/variations/${id}`),
  createVariation: (projectId: string, body: any) => apiRequest<ContractAdminVariation>(`${BASE}/projects/${projectId}/variations`, { method: "POST", body: JSON.stringify(body) }),
  updateVariation: (id: string, body: any) => apiRequest<ContractAdminVariation>(`${BASE}/variations/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  transitionVariation: (id: string, action: "submit"|"review"|"clarify"|"approve"|"reject"|"withdraw"|"supersede", body: any = {}) => apiRequest<ContractAdminVariation>(`${BASE}/variations/${id}/${action}`, { method: "POST", body: JSON.stringify(body) }),
  listEot: (projectId: string) => apiRequest<EotApplication[]>(`${BASE}/projects/${projectId}/eot`),
  getEot: (id: string) => apiRequest<EotApplication>(`${BASE}/eot/${id}`),
  createEot: (projectId: string, body: any) => apiRequest<EotApplication>(`${BASE}/projects/${projectId}/eot`, { method: "POST", body: JSON.stringify(body) }),
  updateEot: (id: string, body: any) => apiRequest<EotApplication>(`${BASE}/eot/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  transitionEot: (id: string, action: "submit"|"review"|"clarify"|"approve"|"reject"|"withdraw"|"supersede", body: any = {}) => apiRequest<EotApplication>(`${BASE}/eot/${id}/${action}`, { method: "POST", body: JSON.stringify(body) }),
};
