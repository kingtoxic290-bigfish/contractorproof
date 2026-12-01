export async function api<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json", ...(options.headers || {}) }, ...options });
  if (!res.ok) { const text = await res.text(); throw new Error(text || res.statusText); }
  return res.json() as Promise<T>;
}

export const programmeExecutionApi = {
  recordProgress: (programmeId: string, activityId: string, body: any) => api(`/api/v1/programme/${programmeId}/activities/${activityId}/progress`, { method: "POST", body: JSON.stringify(body) }),
  getActivityExecution: (programmeId: string, activityId: string) => api(`/api/v1/programme/${programmeId}/activities/${activityId}/execution`),
  getActivityHistory: (programmeId: string, activityId: string) => api(`/api/v1/programme/${programmeId}/activities/${activityId}/progress-history`),
  getProjectExecution: (programmeId: string) => api(`/api/v1/programme/${programmeId}/execution`),
  getProgressEvidence: (programmeId: string, activityId: string) => api(`/api/v1/programme/${programmeId}/activities/${activityId}/progress-evidence`),
};
