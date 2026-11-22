import { apiRequest } from "../../../services/api/client";
const enc = encodeURIComponent;
export const commsApi = {
  list: (projectId: string, q="") => apiRequest<{data:{communications:any[]}}>(`/projects/${enc(projectId)}/communications${q}`),
  create: (projectId: string, body: any) => apiRequest<{data:{communication:any}}>(`/projects/${enc(projectId)}/communications`, { method:"POST", body: JSON.stringify(body) }),
  get: (id: string) => apiRequest<{data:{communication:any}}>(`/communications/${enc(id)}`),
  update: (id: string, body: any) => apiRequest<{data:{communication:any}}>(`/communications/${enc(id)}`, { method:"PATCH", body: JSON.stringify(body) }),
  act: (id: string, action: "submit"|"respond"|"acknowledge"|"close"|"reopen", body: any={}) => apiRequest<{data:{communication:any}}>(`/communications/${enc(id)}/${action}`, { method:"POST", body: JSON.stringify(body) }),
  addEvidence: (id: string, links: any[]) => apiRequest<{data:{communication:any}}>(`/communications/${enc(id)}/evidence`, { method:"POST", body: JSON.stringify({ evidenceLinks: links }) }),
};
