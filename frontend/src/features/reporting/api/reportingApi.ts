import { apiRequest } from "../../../services/api/client";
export const reportingApi = {
  portfolio: (q: Record<string,string> = {}) => apiRequest<any>(`/contractor/reports/portfolio${Object.keys(q).length?`?${new URLSearchParams(q)}`:""}`),
  projectPerformance: (projectId: string, q: Record<string,string> = {}) => apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/reports/performance${Object.keys(q).length?`?${new URLSearchParams(q)}`:""}`),
  listSnapshots: (projectId: string) => apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/reports/snapshots`),
  createSnapshot: (projectId: string, body: any) => apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/reports/snapshots`, { method: "POST", body: JSON.stringify(body) }),
  getSnapshot: (projectId: string, snapshotId: string) => apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/reports/snapshots/${encodeURIComponent(snapshotId)}`),
  shareSnapshot: (projectId: string, snapshotId: string) => apiRequest<any>(`/projects/${encodeURIComponent(projectId)}/reports/snapshots/${encodeURIComponent(snapshotId)}/share`, { method: "POST" }),
};
