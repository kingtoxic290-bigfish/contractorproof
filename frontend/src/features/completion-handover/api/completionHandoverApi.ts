import { apiRequest } from "../../../services/api/client";

export type CompletionApplication = {
  id:string; projectId:string; reference:string; type:string; status:string; version:number;
  proposedCompletionDate:string; completionStatement:string; outstandingWorkSummary?:string|null; contractorNotes?:string|null;
  decisionReason?:string|null; correctionRequest?:string|null; linkedPaymentMilestoneRef?:string|null;
  EvidenceLinks?:Array<{id:string;evidenceId?:string|null;fileName?:string|null;caption?:string|null}>;
  History?:Array<{id:string;action:string;fromStatus?:string|null;toStatus?:string|null;reason?:string|null;version?:number|null;createdAt:string}>;
  createdAt:string; updatedAt:string;
};
export type HandoverItem = {
  id:string; projectId:string; category:string; title:string; description?:string|null; status:string; required:boolean;
  responsibleLabel?:string|null; dueDate?:string|null; decisionReason?:string|null; visibility:string;
  EvidenceLinks?:Array<{id:string;evidenceId?:string|null;fileName?:string|null;caption?:string|null}>;
  History?:Array<{id:string;action:string;fromStatus?:string|null;toStatus?:string|null;reason?:string|null;createdAt:string}>;
  createdAt:string; updatedAt:string;
};
export type ProjectDefect = {
  id:string; projectId:string; reference:string; description:string; location?:string|null; category?:string|null; severity:string; status:string;
  responsibleLabel?:string|null; reportedAt:string; agreedRectificationDate?:string|null; rectifiedAt?:string|null; rectificationNotes?:string|null;
  verifiedAt?:string|null; closedAt?:string|null; rejectionReason?:string|null; reopenReason?:string|null; linkedSiteIssueId?:string|null; visibility:string;
  LinkedSiteIssue?:{id:string;title:string;status:string;visibility:string}|null;
  EvidenceLinks?:Array<{id:string;evidenceId?:string|null;fileName?:string|null;caption?:string|null;kind?:string|null}>;
  History?:Array<{id:string;action:string;fromStatus?:string|null;toStatus?:string|null;reason?:string|null;createdAt:string}>;
  createdAt:string; updatedAt:string;
};

export const completionHandoverApi = {
  readiness: (projectId:string)=> apiRequest<{readiness:any}>(`/projects/${projectId}/completion/readiness`),
  listApplications: (projectId:string)=> apiRequest<{applications:CompletionApplication[]}>(`/projects/${projectId}/completion/applications`),
  createApplication: (projectId:string, body:any)=> apiRequest<{application:CompletionApplication}>(`/projects/${projectId}/completion/applications`, { method:"POST", body: JSON.stringify(body) }),
  updateApplication: (id:string, body:any)=> apiRequest<{application:CompletionApplication}>(`/completion/applications/${id}`, { method:"PATCH", body: JSON.stringify(body) }),
  transitionApplication: (id:string, action:"submit"|"request-correction"|"accept"|"reject"|"withdraw", body:any={})=> apiRequest<{application:CompletionApplication}>(`/completion/applications/${id}/${action}`, { method:"POST", body: JSON.stringify(body) }),
  listHandover: (projectId:string)=> apiRequest<{items:HandoverItem[]}>(`/projects/${projectId}/handover/items`),
  createHandover: (projectId:string, body:any)=> apiRequest<{item:HandoverItem}>(`/projects/${projectId}/handover/items`, { method:"POST", body: JSON.stringify(body) }),
  updateHandover: (id:string, body:any)=> apiRequest<{item:HandoverItem}>(`/handover/items/${id}`, { method:"PATCH", body: JSON.stringify(body) }),
  listDefects: (projectId:string)=> apiRequest<{defects:ProjectDefect[]}>(`/projects/${projectId}/defects`),
  createDefect: (projectId:string, body:any)=> apiRequest<{defect:ProjectDefect}>(`/projects/${projectId}/defects`, { method:"POST", body: JSON.stringify(body) }),
  updateDefect: (id:string, body:any)=> apiRequest<{defect:ProjectDefect}>(`/defects/${id}`, { method:"PATCH", body: JSON.stringify(body) }),
  defectFromSiteIssue: (siteIssueId:string, body:any={})=> apiRequest<{defect:ProjectDefect}>(`/site-issues/${siteIssueId}/defect`, { method:"POST", body: JSON.stringify(body) }),
};
