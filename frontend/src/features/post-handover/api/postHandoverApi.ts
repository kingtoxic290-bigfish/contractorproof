import { apiRequest } from "../../../services/api/client";

export const postHandoverApi = {
  overview: (projectId: string) => apiRequest<any>(`/projects/${projectId}/post-handover/overview`),
  portfolio: () => apiRequest<any>("/post-handover/portfolio"),

  listDlp: (projectId: string) => apiRequest<{ periods: any[] }>(`/projects/${projectId}/dlp`),
  createDlp: (projectId: string, body: any) => apiRequest<{ period: any }>(`/projects/${projectId}/dlp`, { method: "POST", body: JSON.stringify(body) }),
  amendDlp: (id: string, body: any) => apiRequest<{ period: any }>(`/dlp/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  listWarranties: (projectId: string) => apiRequest<{ items: any[] }>(`/projects/${projectId}/warranties`),
  createWarranty: (projectId: string, body: any) => apiRequest<{ item: any }>(`/projects/${projectId}/warranties`, { method: "POST", body: JSON.stringify(body) }),
  updateWarranty: (id: string, body: any) => apiRequest<{ item: any }>(`/warranties/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  createWarrantyClaim: (id: string, body: any) => apiRequest<{ claim: any }>(`/warranties/${id}/claims`, { method: "POST", body: JSON.stringify(body) }),
  updateWarrantyClaim: (id: string, body: any) => apiRequest<{ claim: any }>(`/warranty-claims/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  listInspections: (projectId: string) => apiRequest<{ inspections: any[] }>(`/projects/${projectId}/post-handover-inspections`),
  createInspection: (projectId: string, body: any) => apiRequest<{ inspection: any }>(`/projects/${projectId}/post-handover-inspections`, { method: "POST", body: JSON.stringify(body) }),
  updateInspection: (id: string, body: any) => apiRequest<{ inspection: any }>(`/post-handover-inspections/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  listDefects: (projectId: string) => apiRequest<{ defects: any[] }>(`/projects/${projectId}/defects`),
  createDefect: (projectId: string, body: any) => apiRequest<{ defect: any }>(`/projects/${projectId}/defects`, { method: "POST", body: JSON.stringify(body) }),
  updateDefect: (id: string, body: any) => apiRequest<{ defect: any }>(`/defects/${id}`, { method: "PATCH", body: JSON.stringify(body) }),

  // Reuse existing evidence endpoints/components by fetching project evidence IDs where needed.
  listProjectEvidence: (projectId: string) => apiRequest<any>(`/evidence?projectId=${encodeURIComponent(projectId)}`).then((r: any) => r?.evidence ?? r?.items ?? r?.data ?? []),
};
