import { apiRequest } from "../../../services/api/client";

export async function listWorkers(contractorId: string) {
  return apiRequest<{ data: { workers: unknown[] } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers`);
}

export async function createWorker(contractorId: string, body: unknown) {
  return apiRequest<{ data: { worker: unknown } }>(`/workforce/contractors/${encodeURIComponent(contractorId)}/workers`, { method: "POST", body: JSON.stringify(body) });
}

export async function listAssignments(projectId: string) {
  return apiRequest<{ data: { assignments: unknown[] } }>(`/projects/${encodeURIComponent(projectId)}/assignments`);
}

export async function assignWorker(projectId: string, body: unknown) {
  return apiRequest<{ data: { assignment: unknown } }>(`/projects/${encodeURIComponent(projectId)}/assignments`, { method: "POST", body: JSON.stringify(body) });
}

export async function listAttendance(projectId: string, date?: string) {
  const q = date ? `?date=${encodeURIComponent(date)}` : "";
  return apiRequest<{ data: { attendance: unknown[] } }>(`/projects/${encodeURIComponent(projectId)}/attendance${q}`);
}

export async function recordAttendance(projectId: string, body: unknown) {
  return apiRequest<{ data: { attendance: unknown } }>(`/projects/${encodeURIComponent(projectId)}/attendance`, { method: "POST", body: JSON.stringify(body) });
}

export async function listTasks(projectId: string) {
  return apiRequest<{ data: { tasks: unknown[] } }>(`/projects/${encodeURIComponent(projectId)}/tasks`);
}

export async function createTask(projectId: string, body: unknown) {
  return apiRequest<{ data: { task: unknown } }>(`/projects/${encodeURIComponent(projectId)}/tasks`, { method: "POST", body: JSON.stringify(body) });
}

export async function updateTask(taskId: string, body: unknown) {
  return apiRequest<{ data: { task: unknown } }>(`/workforce/tasks/${encodeURIComponent(taskId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
