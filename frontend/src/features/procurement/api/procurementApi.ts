import { apiRequest } from "../../../services/api/client";

export async function createProcurementRequest(projectId: string, body: unknown) {
  return apiRequest<{ data: { request: unknown } }>(`/projects/${encodeURIComponent(projectId)}/procurement-requests`, { method: "POST", body: JSON.stringify(body) });
}

export async function listProcurementRequests(projectId: string) {
  return apiRequest<{ data: { requests: unknown[] } }>(`/projects/${encodeURIComponent(projectId)}/procurement-requests`);
}

export async function getProcurementRequest(requestId: string) {
  return apiRequest<{ data: { request: unknown } }>(`/procurement-requests/${encodeURIComponent(requestId)}`);
}

export async function addProcurementQuotation(requestId: string, body: unknown) {
  return apiRequest<{ data: { quotation: unknown } }>(`/procurement-requests/${encodeURIComponent(requestId)}/quotations`, { method: "POST", body: JSON.stringify(body) });
}

export async function selectProcurementQuotation(requestId: string, quotationId: string) {
  return apiRequest<{ data: { request: unknown } }>(`/procurement-requests/${encodeURIComponent(requestId)}/quotations/${encodeURIComponent(quotationId)}/select`, { method: "POST", body: JSON.stringify({}) });
}

export async function createProcurementPurchase(requestId: string, body: unknown) {
  return apiRequest<{ data: { purchase: unknown } }>(`/procurement-requests/${encodeURIComponent(requestId)}/purchases`, { method: "POST", body: JSON.stringify(body) });
}

export async function createProcurementDelivery(requestId: string, body: unknown) {
  return apiRequest<{ data: { delivery: unknown } }>(`/procurement-requests/${encodeURIComponent(requestId)}/deliveries`, { method: "POST", body: JSON.stringify(body) });
}
