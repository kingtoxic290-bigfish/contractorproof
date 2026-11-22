import { apiRequest } from "../../../services/api/client";

export const evmApi = {
  getProjectEvm: (projectId: string, q: Record<string, string> = {}) =>
    apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/evm${Object.keys(q).length ? `?${new URLSearchParams(q)}` : ""}`),
  getProjectQuantityEvm: (projectId: string, q: Record<string, string> = {}) =>
    apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/evm/quantity${Object.keys(q).length ? `?${new URLSearchParams(q)}` : ""}`),
  listBaselines: (projectId: string) =>
    apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/evm/baselines`),
};
