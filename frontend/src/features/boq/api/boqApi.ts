import { apiRequest } from "../../../services/api/client";

export async function listBoqs(projectId: string) {
  return apiRequest<{ data: { boqs: unknown[] } }>(`/boq?projectId=${encodeURIComponent(projectId)}`);
}

export async function getBoq(boqId: string) {
  return apiRequest<{ data: { boq: unknown } }>(`/boq/${encodeURIComponent(boqId)}`);
}

export async function createBoq(body: unknown) {
  return apiRequest<{ data: { boq: unknown } }>("/boq", { method: "POST", body: JSON.stringify(body) });
}

export async function createBoqFromTemplate(body: unknown) {
  return apiRequest<{ data: { boq: unknown } }>("/boq/from-template", { method: "POST", body: JSON.stringify(body) });
}

export async function submitBoqForApproval(boqId: string) {
  return apiRequest<{ data: { boq: unknown } }>(`/boq/${encodeURIComponent(boqId)}/submit`, { method: "POST", body: JSON.stringify({}) });
}

export async function approveBoq(boqId: string, comment?: string) {
  return apiRequest<{ data: { boq: unknown } }>(`/boq/${encodeURIComponent(boqId)}/approve`, { method: "POST", body: JSON.stringify({ comment }) });
}

export async function rejectBoq(boqId: string, comment?: string) {
  return apiRequest<{ data: { boq: unknown } }>(`/boq/${encodeURIComponent(boqId)}/reject`, { method: "POST", body: JSON.stringify({ comment }) });
}

export async function createBoqVariation(boqId: string, body: unknown) {
  return apiRequest<{ data: { variation: unknown } }>(`/boq/${encodeURIComponent(boqId)}/variations`, { method: "POST", body: JSON.stringify(body) });
}

export async function listBoqTemplates() {
  return apiRequest<{ data: { templates: unknown[] } }>("/boq/templates");
}

export async function createBoqSection(boqId: string, body: unknown) {
  return apiRequest<{ data: { section: unknown } }>(`/boq/${encodeURIComponent(boqId)}/sections`, { method: "POST", body: JSON.stringify(body) });
}

export async function updateBoqSection(sectionId: string, body: unknown) {
  return apiRequest<{ data: { section: unknown } }>(`/boq/sections/${encodeURIComponent(sectionId)}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function deleteBoqSection(sectionId: string) {
  return apiRequest<{ data: { section: unknown } }>(`/boq/sections/${encodeURIComponent(sectionId)}`, { method: "DELETE" });
}

export async function createBoqItem(boqId: string, body: unknown) {
  return apiRequest<{ data: { item: unknown } }>(`/boq/${encodeURIComponent(boqId)}/items`, { method: "POST", body: JSON.stringify(body) });
}

export async function updateBoqItem(itemId: string, body: unknown) {
  return apiRequest<{ data: { item: unknown } }>(`/boq/items/${encodeURIComponent(itemId)}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function deleteBoqItem(itemId: string) {
  return apiRequest<{ data: { item: unknown } }>(`/boq/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

export async function updateBoq(boqId: string, body: unknown) {
  return apiRequest<{ data: { boq: unknown } }>(`/boq/${encodeURIComponent(boqId)}`, { method: "PATCH", body: JSON.stringify(body) });
}
