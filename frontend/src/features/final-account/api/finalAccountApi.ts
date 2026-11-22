import { apiRequest } from "../../../services/api/client";

export const finalAccountApi = {
  compute: (projectId:string)=> apiRequest<{computation:any}>(`/projects/${projectId}/final-account/compute`),
  list: (projectId:string)=> apiRequest<{finalAccounts:any[]}>(`/projects/${projectId}/final-accounts`),
  get: (id:string)=> apiRequest<{finalAccount:any}>(`/final-accounts/${id}`),
  create: (projectId:string, body:any)=> apiRequest<{finalAccount:any}>(`/projects/${projectId}/final-accounts`, { method:"POST", body: JSON.stringify(body) }),
  update: (id:string, body:any)=> apiRequest<{finalAccount:any}>(`/final-accounts/${id}`, { method:"PATCH", body: JSON.stringify(body) }),
  transition: (id:string, action:"submit"|"resubmit"|"request-clarification"|"request-correction"|"dispute"|"agree"|"reject"|"withdraw", body:any={})=> apiRequest<{finalAccount:any}>(`/final-accounts/${id}/${action}`, { method:"POST", body: JSON.stringify(body) }),
};
