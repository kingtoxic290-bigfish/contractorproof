import { apiRequest } from "../../../services/api/client";

export interface BoqItem {
  id: string;
  boqId: string;
  sectionId?: string;
  code?: string;
  section?: string;
  itemNumber?: string;
  description: string;
  unit: string;
  quantity: number;
  rateMinor: number;
  amountMinor: number;
  itemType: string;
  costComponent?: string;
  notes?: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export interface Boq {
  id: string;
  projectId: string;
  reference?: string;
  title: string;
  description?: string;
  status: string;
  version: number;
  currency: string;
  isOfficial: boolean;
  createdAt: string;
  updatedAt: string;
  BoqItem?: BoqItem[];
  BoqSection?: any[];
  BoqAdjustment?: any[];
  BoqRevision?: any[];
  BoqApproval?: any[];
  BoqVariation?: any[];
  BoqTemplate?: any[];
  User?: any[];
}

export interface BoqActivityMapping {
  id: string;
  projectId: string;
  boqId: string;
  boqItemId: string;
  programmeId: string;
  activityId: string;
  baselineId: string | null;
  revisionId: string | null;
  plannedQuantity: number;
  plannedRateMinor: number | null;
  plannedAmountMinor: number | null;
  status: string;
  createdAt: string;
  updatedAt: string;
}

export async function listBoqs(projectId: string) {
  return apiRequest<{ data: { boqs: Boq[] } }>(`/boq?projectId=${encodeURIComponent(projectId)}`);
}

export async function getBoq(boqId: string) {
  return apiRequest<{ data: { boq: Boq } }>(`/boq/${encodeURIComponent(boqId)}`);
}

export async function createBoq(body: unknown) {
  return apiRequest<{ data: { boq: Boq } }>("/boq", { method: "POST", body: JSON.stringify(body) });
}

export async function createBoqFromTemplate(body: unknown) {
  return apiRequest<{ data: { boq: Boq } }>("/boq/from-template", { method: "POST", body: JSON.stringify(body) });
}

export async function submitBoqForApproval(boqId: string) {
  return apiRequest<{ data: { boq: Boq } }>(`/boq/${encodeURIComponent(boqId)}/submit`, { method: "POST", body: JSON.stringify({}) });
}

export async function approveBoq(boqId: string, comment?: string) {
  return apiRequest<{ data: { boq: Boq } }>(`/boq/${encodeURIComponent(boqId)}/approve`, { method: "POST", body: JSON.stringify({ comment }) });
}

export async function rejectBoq(boqId: string, comment?: string) {
  return apiRequest<{ data: { boq: Boq } }>(`/boq/${encodeURIComponent(boqId)}/reject`, { method: "POST", body: JSON.stringify({ comment }) });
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
  return apiRequest<{ data: { item: BoqItem } }>(`/boq/${encodeURIComponent(boqId)}/items`, { method: "POST", body: JSON.stringify(body) });
}

export async function updateBoqItem(itemId: string, body: unknown) {
  return apiRequest<{ data: { item: BoqItem } }>(`/boq/items/${encodeURIComponent(itemId)}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function deleteBoqItem(itemId: string) {
  return apiRequest<{ data: { item: BoqItem } }>(`/boq/items/${encodeURIComponent(itemId)}`, { method: "DELETE" });
}

export async function updateBoq(boqId: string, body: unknown) {
  return apiRequest<{ data: { boq: Boq } }>(`/boq/${encodeURIComponent(boqId)}`, { method: "PATCH", body: JSON.stringify(body) });
}

export async function upsertBoqAdjustments(boqId: string, body: unknown) {
  return apiRequest<{ data: { adjustments: unknown[] } }>(`/boq/${encodeURIComponent(boqId)}/adjustments`, { method: "POST", body: JSON.stringify(body) });
}

// BOQ Activity Mapping APIs
export async function createBoqActivityMapping(boqId: string, body: { boqItemId: string; programmeId: string; activityId: string; baselineId?: string | null; revisionId?: string | null; plannedQuantity: number; plannedRateMinor?: number | null }) {
  return apiRequest<{ data: { mapping: BoqActivityMapping } }>(`/boq/${encodeURIComponent(boqId)}/activity-mappings`, { method: "POST", body: JSON.stringify(body) });
}

export async function listBoqActivityMappings(projectId: string) {
  return apiRequest<{ data: { mappings: BoqActivityMapping[] } }>(`/boq/activity-mappings?projectId=${encodeURIComponent(projectId)}`);
}

export async function supersedeBoqActivityMapping(mappingId: string, body: { plannedQuantity: number; plannedRateMinor?: number | null; baselineId?: string | null; revisionId?: string | null }) {
  return apiRequest<{ data: { mapping: BoqActivityMapping } }>(`/boq/activity-mappings/${encodeURIComponent(mappingId)}/supersede`, { method: "POST", body: JSON.stringify(body) });
}
