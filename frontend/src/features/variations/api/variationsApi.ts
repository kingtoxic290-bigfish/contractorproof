import { apiRequest } from "../../../services/api/client";

export function listVariations(projectId?: string) {
  const q = projectId ? `?projectId=${encodeURIComponent(projectId)}` : "";
  return apiRequest<unknown>(`/variations${q}`);
}

export function createVariation(body: Record<string, unknown>) {
  return apiRequest<unknown>("/variations", { method: "POST", body });
}

export function createVariationProposal(body: Record<string, unknown>) {
  return apiRequest<unknown>("/variations", { method: "POST", body });
}

export function reviewVariation(id: string, decision: string) {
  return apiRequest<unknown>(`/variations/${id}/review`, { method: "POST", body: { decision } });
}

export function resolveVariation(id: string, decision: string) {
  return apiRequest<unknown>(`/variations/${id}/resolve`, { method: "POST", body: { decision } });
}
