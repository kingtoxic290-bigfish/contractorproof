export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}

export const revisionsApi = {
  createRevision: (programmeId: string) => api<any>(`/api/v1/programme/${programmeId}/revisions`, { method: "POST" }),
  listRevisions: (programmeId: string) => api<any[]>(`/api/v1/programme/${programmeId}/revisions`),
  getRevision: (revisionId: string) => api<any>(`/api/v1/programme/revisions/${revisionId}`),
  updateRevision: (revisionId: string, body: any) => api<any>(`/api/v1/programme/revisions/${revisionId}`, { method: "PATCH", body: JSON.stringify(body) }),
  submitRevision: (revisionId: string) => api<any>(`/api/v1/programme/revisions/${revisionId}/submit`, { method: "POST" }),
  approveRevision: (revisionId: string) => api<any>(`/api/v1/programme/revisions/${revisionId}/approve`, { method: "POST" }),
  rejectRevision: (revisionId: string, reason?: string) => api<any>(`/api/v1/programme/revisions/${revisionId}/reject`, { method: "POST", body: JSON.stringify({ decisionReason: reason }) }),
  withdrawRevision: (revisionId: string) => api<any>(`/api/v1/programme/revisions/${revisionId}/withdraw`, { method: "POST" }),
  compareRevision: (revisionId: string) => api<any>(`/api/v1/programme/revisions/${revisionId}/compare`),
  listBaselines: (programmeId: string) => api<any>(`/api/v1/programme/${programmeId}/baselines`),
  getBaseline: (baselineId: string) => api<any>(`/api/v1/programme/baselines/${baselineId}`),
};
