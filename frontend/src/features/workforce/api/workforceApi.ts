import { apiRequest } from "../../../services/api/client";

export async function listWorkers(contractorId: string) {
  return apiRequest<{ data: { workers: unknown[] } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers`);
}
export async function createWorker(contractorId: string, body: unknown) {
  return apiRequest<{ data: { worker: unknown } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers`, { method: "POST", body: JSON.stringify(body) });
}
export async function updateWorker(contractorId: string, workerId: string, body: unknown) {
  return apiRequest<{ data: { worker: unknown } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers/${encodeURIComponent(workerId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
export async function getContractorOverview(contractorId: string, date?: string) {
  return apiRequest<{ data: { overview: any } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/overview${date?`?date=${encodeURIComponent(date)}`:""}`);
}
export async function getWorkerProfile(contractorId: string, workerId: string) {
  return apiRequest<{ data: { profile: any } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers/${encodeURIComponent(workerId)}/profile`);
}
export async function getWorkloadOverview(contractorId: string) {
  return apiRequest<{ data: { workload: any } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workload`);
}
export async function listAssignments(projectId: string) {
  return apiRequest<{ data: { assignments: unknown[] } }>(`/workforce/projects/${encodeURIComponent(projectId)}/assignments`);
}
export async function assignWorker(projectId: string, body: unknown) {
  return apiRequest<{ data: { assignment: unknown } }>(`/workforce/projects/${encodeURIComponent(projectId)}/assignments`, { method: "POST", body: JSON.stringify(body) });
}
export async function endAssignment(assignmentId: string, body: unknown = {}) {
  return apiRequest<{ data: { assignment: unknown } }>(`/workforce/assignments/${encodeURIComponent(assignmentId)}/end`, { method: "POST", body: JSON.stringify(body) });
}
export async function listAttendance(projectId: string, date?: string) {
  const q = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiRequest<{ data: { attendance: unknown[] } }>(`/workforce/projects/${encodeURIComponent(projectId)}/attendance${q}`);
}
export async function recordAttendance(projectId: string, body: unknown) {
  return apiRequest<{ data: { attendance: unknown } }>(`/workforce/projects/${encodeURIComponent(projectId)}/attendance`, { method: "POST", body: JSON.stringify(body) });
}
export async function listTasks(projectId: string) {
  return apiRequest<{ data: { tasks: unknown[] } }>(`/workforce/projects/${encodeURIComponent(projectId)}/tasks`);
}
export async function createTask(projectId: string, body: unknown) {
  return apiRequest<{ data: { task: unknown } }>(`/workforce/projects/${encodeURIComponent(projectId)}/tasks`, { method: "POST", body: JSON.stringify(body) });
}
export async function updateTask(taskId: string, body: unknown) {
  return apiRequest<{ data: { task: unknown } }>(`/workforce/tasks/${encodeURIComponent(taskId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
