import { apiRequest } from "../../../services/api/client";
export type ActionItem = { id:string; projectId:string; projectName:string; type:string; urgency:"OVERDUE"|"DUE_TODAY"|"UPCOMING"|"AWAITING_RESPONSE"; title:string; detail?:string; dueDate?:string|null; status?:string|null; to:string; recordId?:string; private?:boolean; reason?:string|null; submittedBy?:string|null; submittedAt?:string|null; supportingCount?:number|null; authorizedActions?:string[]; nextResponsible?:string|null };
export type ActionCentre = { projects:{id:string;name:string;lifecycleStatus?:string}[]; actions:ActionItem[]; summary:{total:number;overdue:number;dueToday:number;upcoming:number;awaitingResponse:number}; generatedAt:string };
// Backend scopes portfolio by actor role/project access and filters private/internal items.
export const getPortfolioActionCentre = (role?: string) => apiRequest<{data:ActionCentre}>(role === "CLIENT" ? `/client/action-centre` : role === "CONTRACTOR" ? `/contractor/action-centre` : `/action-centre`);
export const getProjectActionCentre = (projectId:string) => apiRequest<{data:ActionCentre}>(`/projects/${encodeURIComponent(projectId)}/action-centre`);
