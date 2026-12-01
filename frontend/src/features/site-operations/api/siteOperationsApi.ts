import { apiRequest } from "../../../services/api/client";
import type {
  SiteDashboard,
  SiteDiary,
  SiteInspection,
  SiteIssue,
  SiteDashboardMaterial,
  EvidenceTarget,
  EvidenceLibraryItem,
  CreateDiaryInput,
  UpdateDiaryInput,
  SupersedeDiaryInput,
  CreateInspectionInput,
  UpdateInspectionInput,
  CreateIssueInput,
  UpdateIssueInput,
  AddEvidenceInput,
  AddCorrectiveActionInput,
} from "../types";
const enc = encodeURIComponent;

export const siteOpsApi = {
  dashboard: (projectId: string, date?: string) =>
    apiRequest<{ data: { dashboard: SiteDashboard } }>(
      `/projects/${enc(projectId)}/site-operations/dashboard${date ? `?date=${enc(date)}` : ""}`,
    ),

  materials: (projectId: string) =>
    apiRequest<{ data: { materials: SiteDashboardMaterial[] } }>(
      `/projects/${enc(projectId)}/site-operations/materials`,
    ),

  listDiaries: (projectId: string, q = "") =>
    apiRequest<{ data: { diaries: SiteDiary[] } }>(
      `/projects/${enc(projectId)}/site-diaries${q}`,
    ),

  createDiary: (projectId: string, body: CreateDiaryInput) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/projects/${enc(projectId)}/site-diaries`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  getDiary: (id: string) =>
    apiRequest<{ data: { diary: SiteDiary } }>(`/site-diaries/${enc(id)}`),

  updateDiary: (id: string, body: UpdateDiaryInput) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/site-diaries/${enc(id)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  finalizeDiary: (id: string) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/site-diaries/${enc(id)}/finalize`,
      { method: "POST", body: JSON.stringify({}) },
    ),

  supersedeDiary: (id: string, body: SupersedeDiaryInput) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/site-diaries/${enc(id)}/supersede`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  listInspections: (projectId: string) =>
    apiRequest<{ data: { inspections: SiteInspection[] } }>(
      `/projects/${enc(projectId)}/site-inspections`,
    ),

  createInspection: (projectId: string, body: CreateInspectionInput) =>
    apiRequest<{ data: { inspection: SiteInspection } }>(
      `/projects/${enc(projectId)}/site-inspections`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  getInspection: (id: string) =>
    apiRequest<{ data: { inspection: SiteInspection } }>(`/site-inspections/${enc(id)}`),

  updateInspection: (id: string, body: UpdateInspectionInput) =>
    apiRequest<{ data: { inspection: SiteInspection } }>(
      `/site-inspections/${enc(id)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  addCorrective: (inspectionId: string, body: AddCorrectiveActionInput) =>
    apiRequest<{ data: { correctiveAction: any } }>(
      `/site-inspections/${enc(inspectionId)}/corrective-actions`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  updateCorrective: (id: string, body: { description?: string; responsibleUserId?: string; responsibleWorkerId?: string; targetDate?: string; status?: string; resolutionNotes?: string }) =>
    apiRequest<{ data: { correctiveAction: any } }>(
      `/site-corrective-actions/${enc(id)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  listIssues: (projectId: string, q = "") =>
    apiRequest<{ data: { issues: SiteIssue[] } }>(
      `/projects/${enc(projectId)}/site-issues${q}`,
    ),

  createIssue: (projectId: string, body: CreateIssueInput) =>
    apiRequest<{ data: { issue: SiteIssue } }>(
      `/projects/${enc(projectId)}/site-issues`,
      { method: "POST", body: JSON.stringify(body) },
    ),

  getIssue: (id: string) =>
    apiRequest<{ data: { issue: SiteIssue } }>(`/site-issues/${enc(id)}`),

  updateIssue: (id: string, body: UpdateIssueInput) =>
    apiRequest<{ data: { issue: SiteIssue } }>(
      `/site-issues/${enc(id)}`,
      { method: "PATCH", body: JSON.stringify(body) },
    ),

  publishDiary: (id: string) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/site-diaries/${enc(id)}/publish`,
      { method: "POST", body: JSON.stringify({}) },
    ),

  diaryReport: (id: string) =>
    apiRequest<{ data: { report: any } }>(`/site-diaries/${enc(id)}/report`),

  addDiaryEvidence: (id: string, links: AddEvidenceInput["evidenceLinks"]) =>
    apiRequest<{ data: { diary: SiteDiary } }>(
      `/site-diaries/${enc(id)}/evidence`,
      { method: "POST", body: JSON.stringify({ evidenceLinks: links }) },
    ),

  addInspectionEvidence: (id: string, links: AddEvidenceInput["evidenceLinks"]) =>
    apiRequest<{ data: { inspection: SiteInspection } }>(
      `/site-inspections/${enc(id)}/evidence`,
      { method: "POST", body: JSON.stringify({ evidenceLinks: links }) },
    ),

  addIssueEvidence: (id: string, links: AddEvidenceInput["evidenceLinks"]) =>
    apiRequest<{ data: { issue: SiteIssue } }>(
      `/site-issues/${enc(id)}/evidence`,
      { method: "POST", body: JSON.stringify({ evidenceLinks: links }) },
    ),

  evidenceTarget: (projectId: string) =>
    apiRequest<{ data: { target: EvidenceTarget } }>(
      `/projects/${enc(projectId)}/site-operations/evidence-target`,
      { method: "POST", body: JSON.stringify({}) },
    ),

  evidenceLibrary: (projectId: string) =>
    apiRequest<{ data: { items: EvidenceLibraryItem[] } }>(
      `/projects/${enc(projectId)}/site-operations/evidence-library`,
    ),
};