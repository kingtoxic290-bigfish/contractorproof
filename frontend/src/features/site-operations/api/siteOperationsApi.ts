import { apiRequest } from "../../../services/api/client";
const enc = encodeURIComponent;
export const siteOpsApi = {
  dashboard: (projectId: string, date?: string) => apiRequest<{data:{dashboard:any}}>(`/projects/${enc(projectId)}/site-operations/dashboard${date?`?date=${enc(date)}`:""}`),
  materials: (projectId: string) => apiRequest<{data:{materials:any[]}}>(`/projects/${enc(projectId)}/site-operations/materials`),
  listDiaries: (projectId: string, q="") => apiRequest<{data:{diaries:any[]}}>(`/projects/${enc(projectId)}/site-diaries${q}`),
  createDiary: (projectId: string, body: any) => apiRequest<{data:{diary:any}}>(`/projects/${enc(projectId)}/site-diaries`, { method:"POST", body: JSON.stringify(body) }),
  getDiary: (id: string) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}`),
  updateDiary: (id: string, body: any) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}`, { method:"PATCH", body: JSON.stringify(body) }),
  finalizeDiary: (id: string) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}/finalize`, { method:"POST", body: JSON.stringify({}) }),
  supersedeDiary: (id: string, body: any) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}/supersede`, { method:"POST", body: JSON.stringify(body) }),
  listInspections: (projectId: string) => apiRequest<{data:{inspections:any[]}}>(`/projects/${enc(projectId)}/site-inspections`),
  createInspection: (projectId: string, body: any) => apiRequest<{data:{inspection:any}}>(`/projects/${enc(projectId)}/site-inspections`, { method:"POST", body: JSON.stringify(body) }),
  updateInspection: (id: string, body: any) => apiRequest<{data:{inspection:any}}>(`/site-inspections/${enc(id)}`, { method:"PATCH", body: JSON.stringify(body) }),
  addCorrective: (inspectionId: string, body: any) => apiRequest<{data:{correctiveAction:any}}>(`/site-inspections/${enc(inspectionId)}/corrective-actions`, { method:"POST", body: JSON.stringify(body) }),
  updateCorrective: (id: string, body: any) => apiRequest<{data:{correctiveAction:any}}>(`/site-corrective-actions/${enc(id)}`, { method:"PATCH", body: JSON.stringify(body) }),
  listIssues: (projectId: string, q="") => apiRequest<{data:{issues:any[]}}>(`/projects/${enc(projectId)}/site-issues${q}`),
  createIssue: (projectId: string, body: any) => apiRequest<{data:{issue:any}}>(`/projects/${enc(projectId)}/site-issues`, { method:"POST", body: JSON.stringify(body) }),
  updateIssue: (id: string, body: any) => apiRequest<{data:{issue:any}}>(`/site-issues/${enc(id)}`, { method:"PATCH", body: JSON.stringify(body) }),
  publishDiary: (id: string) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}/publish`, { method:"POST", body: JSON.stringify({}) }),
  diaryReport: (id: string) => apiRequest<{data:{report:any}}>(`/site-diaries/${enc(id)}/report`),
  addDiaryEvidence: (id: string, links: any[]) => apiRequest<{data:{diary:any}}>(`/site-diaries/${enc(id)}/evidence`, { method:"POST", body: JSON.stringify({ evidenceLinks: links }) }),
  addInspectionEvidence: (id: string, links: any[]) => apiRequest<{data:{inspection:any}}>(`/site-inspections/${enc(id)}/evidence`, { method:"POST", body: JSON.stringify({ evidenceLinks: links }) }),
  addIssueEvidence: (id: string, links: any[]) => apiRequest<{data:{issue:any}}>(`/site-issues/${enc(id)}/evidence`, { method:"POST", body: JSON.stringify({ evidenceLinks: links }) }),
  evidenceTarget: (projectId: string) => apiRequest<{data:{target:{milestoneId:string,projectId:string}}}>(`/projects/${enc(projectId)}/site-operations/evidence-target`, { method:"POST", body: JSON.stringify({}) }),
  evidenceLibrary: (projectId: string) => apiRequest<{data:{items:any[]}}>(`/projects/${enc(projectId)}/site-operations/evidence-library`),

};
