import { apiRequest } from "../../../services/api/client";

export async function listEquipment(contractorId: string) {
  return apiRequest<{ data: { equipment: unknown[] } }>(`/contractors/${encodeURIComponent(contractorId)}/equipment`);
}
export async function createEquipment(contractorId: string, body: unknown) {
  return apiRequest<{ data: { equipment: unknown } }>(`/contractors/${encodeURIComponent(contractorId)}/equipment`, { method: "POST", body: JSON.stringify(body) });
}
export async function listTeams(contractorId: string) {
  return apiRequest<{ data: { teams: unknown[] } }>(`/contractors/${encodeURIComponent(contractorId)}/teams`);
}
export async function createTeam(contractorId: string, body: unknown) {
  return apiRequest<{ data: { team: unknown } }>(`/contractors/${encodeURIComponent(contractorId)}/teams`, { method: "POST", body: JSON.stringify(body) });
}
export async function addTeamMember(teamId: string, workerId: string) {
  return apiRequest<{ data: { teamMember: unknown } }>(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(workerId)}`, { method: "POST" });
}
export async function removeTeamMember(teamId: string, workerId: string) {
  return apiRequest<{ data: { ok: boolean } }>(`/teams/${encodeURIComponent(teamId)}/members/${encodeURIComponent(workerId)}`, { method: "DELETE" });
}
export async function allocateResource(projectId: string, body: unknown) {
  return apiRequest<{ data: { allocation: unknown } }>(`/projects/${encodeURIComponent(projectId)}/allocations`, { method: "POST", body: JSON.stringify(body) });
}
export async function listAllocationsForActivity(activityId: string) {
  return apiRequest<{ data: { allocations: unknown[] } }>(`/activities/${encodeURIComponent(activityId)}/allocations`);
}
export async function listAllocationsForResource(resourceType: string, resourceId: string) {
  return apiRequest<{ data: { allocations: unknown[] } }>(`/resources/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}/allocations`);
}
export async function updateResourceAllocation(allocationId: string, body: unknown) {
  return apiRequest<{ data: { allocation: unknown } }>(`/allocations/${encodeURIComponent(allocationId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
export async function removeResourceAllocation(allocationId: string) {
  return apiRequest<{ data: { ok: boolean } }>(`/allocations/${encodeURIComponent(allocationId)}`, { method: "DELETE" });
}
export async function getResourceAvailability(resourceType: string, resourceId: string, startDate: string, endDate: string) {
  return apiRequest<{ data: { availability: unknown } }>(`/resources/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}/availability?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`);
}
export async function setResourceCalendar(resourceType: string, resourceId: string, body: unknown) {
  return apiRequest<{ data: { calendar: unknown } }>(`/resources/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}/calendar`, { method: "POST", body: JSON.stringify(body) });
}
export async function createResourceUnavailability(resourceType: string, resourceId: string, body: unknown) {
  return apiRequest<{ data: { unavailability: unknown } }>(`/resources/${encodeURIComponent(resourceType)}/${encodeURIComponent(resourceId)}/unavailability`, { method: "POST", body: JSON.stringify(body) });
}
export async function detectOverAllocations(projectId: string, startDate?: string, endDate?: string) {
  const q = startDate || endDate ? `?startDate=${encodeURIComponent(startDate || "")}&endDate=${encodeURIComponent(endDate || "")}` : "";
  return apiRequest<{ data: { overAllocations: unknown } }>(`/projects/${encodeURIComponent(projectId)}/over-allocations${q}`);
}
export async function getResourceShortages(projectId: string) {
  return apiRequest<{ data: { shortages: unknown } }>(`/projects/${encodeURIComponent(projectId)}/resource-shortages`);
}
export async function identifyLevelingConflicts(projectId: string) {
  return apiRequest<{ data: { leveling: unknown } }>(`/projects/${encodeURIComponent(projectId)}/leveling`);
}
export async function calculateResourceCosts(projectId: string) {
  return apiRequest<{ data: { costs: unknown } }>(`/projects/${encodeURIComponent(projectId)}/resource-costs`);
}
export async function getResourceLoading(projectId: string, groupBy: "day" | "week" | "month" = "day") {
  return apiRequest<{ data: { loading: unknown } }>(`/projects/${encodeURIComponent(projectId)}/resource-loading?groupBy=${encodeURIComponent(groupBy)}`);
}
