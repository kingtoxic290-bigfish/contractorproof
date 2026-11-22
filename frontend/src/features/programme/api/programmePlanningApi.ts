import { apiRequest } from "../../../services/api/client";

export async function getProgramme(projectId: string) {
  return apiRequest<any>(`/programme/project/${encodeURIComponent(projectId)}`);
}
export async function getPlanningSummary(projectId: string) {
  return apiRequest<any>(`/programme/project/${encodeURIComponent(projectId)}/planning-summary`);
}
export async function getCalendarEvents(projectId: string) {
  return apiRequest<any>(`/programme/project/${encodeURIComponent(projectId)}/calendar-events`);
}
export async function addActivity(programmeId: string, body: any) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/activities`, { method: "POST", body: JSON.stringify(body) });
}
export async function updateActivity(activityId: string, body: any) {
  return apiRequest<any>(`/programme/activities/${encodeURIComponent(activityId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
export async function addDependency(programmeId: string, body: any) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/dependencies`, { method: "POST", body: JSON.stringify(body) });
}
export async function recalculate(programmeId: string, body: any = {}) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/recalculate`, { method: "POST", body: JSON.stringify(body) });
}
export async function getProjectExecution(programmeId: string) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/execution`);
}
export async function recordActivityProgress(programmeId: string, activityId: string, body: any) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/activities/${encodeURIComponent(activityId)}/progress`, { method: "POST", body: JSON.stringify(body) });
}
export async function createBaseline(programmeId: string, body: { name: string; description?: string }) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/baselines`, { method: "POST", body: JSON.stringify(body) });
}
export async function compareBaseline(programmeId: string, baselineId: string) {
  return apiRequest<any>(`/programme/${encodeURIComponent(programmeId)}/baselines/${encodeURIComponent(baselineId)}/compare`);
}
