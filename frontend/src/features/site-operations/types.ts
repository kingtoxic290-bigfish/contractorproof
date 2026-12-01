export type SiteDiaryStatus = "DRAFT" | "SUBMITTED" | "FINALIZED";
export type SiteInspectionOutcome = "PENDING" | "PASS" | "FAIL" | "CONDITIONAL";
export type SiteCorrectiveActionStatus = "OPEN" | "IN_PROGRESS" | "RESOLVED" | "VERIFIED" | "CLOSED";
export type SiteIssueStatus = "OPEN" | "IN_PROGRESS" | "BLOCKED" | "RESOLVED" | "CLOSED";
export type SiteIssuePriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type SiteVisibility = "INTERNAL" | "SHARED_WITH_CLIENT";

export interface SiteDiaryActivity {
  id: string;
  diaryId: string;
  programmeId: string | null;
  stableActivityId: string | null;
  activityName: string;
  notes: string | null;
}

export interface SiteDiaryEvidence {
  id: string;
  diaryId: string;
  evidenceId: string | null;
  projectDocumentId: string | null;
  fileName: string | null;
  caption: string | null;
  createdAt: string;
}

export interface SiteDiary {
  id: string;
  projectId: string;
  reportDate: string;
  summary: string;
  weather: string | null;
  siteConditions: string | null;
  workCarriedOut: string | null;
  delays: string | null;
  siteInstructions: string | null;
  safetyObservations: string | null;
  status: SiteDiaryStatus;
  visibility: SiteVisibility;
  isFinalized: boolean;
  finalizedAt: string | null;
  finalizedById: string | null;
  supersedesId: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  Activities?: SiteDiaryActivity[];
  EvidenceLinks?: SiteDiaryEvidence[];
  CreatedBy?: { id: string; fullName: string };
  FinalizedBy?: { id: string; fullName: string } | null;
}

export interface SiteCorrectiveAction {
  id: string;
  inspectionId: string;
  projectId: string;
  description: string;
  responsibleUserId: string | null;
  responsibleWorkerId: string | null;
  targetDate: string | null;
  status: SiteCorrectiveActionStatus;
  resolutionNotes: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
}

export interface SiteInspectionEvidence {
  id: string;
  inspectionId: string;
  evidenceId: string | null;
  projectDocumentId: string | null;
  fileName: string | null;
  caption: string | null;
  createdAt: string;
}

export interface SiteInspection {
  id: string;
  projectId: string;
  programmeId: string | null;
  stableActivityId: string | null;
  inspectionDate: string;
  inspectionType: string;
  location: string | null;
  checklist: string | null;
  observations: string | null;
  outcome: SiteInspectionOutcome;
  visibility: SiteVisibility;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  CorrectiveActions?: SiteCorrectiveAction[];
  EvidenceLinks?: SiteInspectionEvidence[];
}

export interface SiteIssueEvidence {
  id: string;
  issueId: string;
  evidenceId: string | null;
  projectDocumentId: string | null;
  fileName: string | null;
  caption: string | null;
  createdAt: string;
}

export interface SiteIssueHistory {
  id: string;
  issueId: string;
  projectId: string;
  actorId: string;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  notes: string | null;
  createdAt: string;
}

export interface SiteIssue {
  id: string;
  projectId: string;
  programmeId: string | null;
  stableActivityId: string | null;
  title: string;
  description: string;
  category: string;
  priority: SiteIssuePriority;
  status: SiteIssueStatus;
  visibility: SiteVisibility;
  dateRaised: string;
  targetResolutionDate: string | null;
  impactNotes: string | null;
  delayNotes: string | null;
  resolutionNotes: string | null;
  responsibleUserId: string | null;
  responsibleWorkerId: string | null;
  createdById: string;
  createdAt: string;
  updatedAt: string;
  EvidenceLinks?: SiteIssueEvidence[];
  History?: SiteIssueHistory[];
}

export interface SiteDashboardMaterial {
  requestId: string;
  status: string;
  supplierName: string | null;
  currency: string | null;
  purchases: Array<{
    id: string;
    amountMinor: number;
    purchasedAt: string | null;
    reference: string | null;
  }>;
  deliveries: Array<{
    id: string;
    status: string;
    deliveredAt: string | null;
    expectedQuantity: number | null;
    receivedQuantity: number | null;
    receivedConfirmed: boolean;
    shortageNotes: string | null;
    damageNotes: string | null;
    notes: string | null;
  }>;
  expected: boolean;
  received: boolean;
  outstandingIssues: number;
  items: Array<any>;
}

export interface SiteDashboardDailyWorkItem {
  stableActivityId: string;
  activityId: string;
  name: string;
  description: string | null;
  wbsRef: string;
  durationDays: number | null;
  responsibleLabel: string | null;
  responsibleWorkerId: string | null;
  plannedStart: string | null;
  plannedFinish: string | null;
  status: string;
  percentComplete: number;
  actualStartDate: string | null;
  actualFinishDate: string | null;
  lastProgressNote: string | null;
  isUnassigned: boolean;
  carriedOver?: boolean;
}

export interface SiteDashboard {
  projectId: string;
  programmeId: string | null;
  date: string;
  internal: boolean;
  counts: {
    plannedToday: number;
    inProgress: number;
    completedToday: number;
    overdueOrDelayed: number;
    openIssues: number;
    pendingInspections: number;
    correctiveActions: number;
    materialsAttention: number;
    followUps: number;
    progressUpdatesToday: number;
    evidenceToday: number;
  };
  dailyWork: {
    plannedToday: SiteDashboardDailyWorkItem[];
    carriedOver: SiteDashboardDailyWorkItem[];
    inProgress: SiteDashboardDailyWorkItem[];
    completedToday: SiteDashboardDailyWorkItem[];
    overdue: SiteDashboardDailyWorkItem[];
    blocked: SiteDashboardDailyWorkItem[];
  };
  plannedToday: SiteDashboardDailyWorkItem[];
  inProgress: SiteDashboardDailyWorkItem[];
  completedToday: SiteDashboardDailyWorkItem[];
  overdueOrDelayed: SiteDashboardDailyWorkItem[];
  blocked: SiteDashboardDailyWorkItem[];
  carriedOver: SiteDashboardDailyWorkItem[];
  workforce: {
    assignedWorkers: number;
    attendanceSummary: {
      total: number;
      present: number;
      absent: number;
      other: number;
    };
  } | null;
  attendanceRecords: Array<{
    id: string;
    workerId: string;
    workerName: string | null;
    status: string;
    hoursWorked: number | null;
  }>;
  diary: {
    status: string;
    today: Array<{
      id: string;
      reportDate: string;
      summary: string;
      status: string;
      visibility: string;
      isFinalized: boolean;
    }>;
    recent: Array<{
      id: string;
      reportDate: string;
      summary: string;
      status: string;
      visibility: string;
      isFinalized: boolean;
    }>;
  };
  progressUpdatesToday: Array<any>;
  siteEvidenceToday: Array<any>;
  materials: SiteDashboardMaterial[];
  materialsAllCount: number;
  outstandingIssues: SiteIssue[];
  pendingInspections: SiteInspection[];
  correctiveActions: Array<any>;
  followUps: Array<any>;
  communicationsAttention: Array<any>;
  briefing: {
    reported: boolean;
    plannedActivities: number;
    completedOrProgressedToday: number;
    overdueOrBlocked: number;
    workersPresent: number | null;
    workersAbsent: number | null;
    materialsNeedingAttention: number;
    openIssuesAndCorrective: number;
    outstandingFollowUps: number;
    note: string;
  };
  safeguards: {
    aggregatedReadOnly: boolean;
    usesExistingRecords: boolean;
    backendAuthorization: boolean;
    clientWorkforcePrivate: boolean;
    noBaselineMutation: boolean;
    appendOnlyProgress: boolean;
  };
}

export interface EvidenceTarget {
  milestoneId: string;
  projectId: string;
}

export interface EvidenceLibraryItem {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  milestoneId: string | null;
  milestoneName: string | null;
  uploadedBy: { id: string; fullName: string } | null;
  usedIn: Array<{
    type: "DIARY" | "ISSUE" | "INSPECTION" | "PROGRESS";
    id: string;
    label: string | null;
    date?: string | null;
  }>;
}

export interface CreateDiaryInput {
  reportDate: string;
  summary: string;
  weather?: string;
  siteConditions?: string;
  workCarriedOut?: string;
  delays?: string;
  siteInstructions?: string;
  safetyObservations?: string;
  visibility?: SiteVisibility;
  activities?: Array<{
    programmeId?: string;
    stableActivityId?: string;
    activityName: string;
    notes?: string;
  }>;
  evidenceLinks?: Array<{
    evidenceId?: string;
    projectDocumentId?: string;
    fileName?: string;
    caption?: string;
  }>;
}

export interface UpdateDiaryInput {
  summary?: string;
  weather?: string;
  siteConditions?: string;
  workCarriedOut?: string;
  delays?: string;
  siteInstructions?: string;
  safetyObservations?: string;
  reportDate?: string;
  visibility?: SiteVisibility;
  status?: "DRAFT" | "SUBMITTED";
}

export interface SupersedeDiaryInput {
  summary?: string;
  reportDate?: string;
  weather?: string;
  siteConditions?: string;
  workCarriedOut?: string;
  delays?: string;
  siteInstructions?: string;
  safetyObservations?: string;
  visibility?: SiteVisibility;
  activities?: Array<{
    programmeId?: string;
    stableActivityId?: string;
    activityName: string;
    notes?: string;
  }>;
  evidenceLinks?: Array<{
    evidenceId?: string;
    projectDocumentId?: string;
    fileName?: string;
    caption?: string;
  }>;
}

export interface CreateInspectionInput {
  programmeId?: string;
  stableActivityId?: string;
  inspectionDate: string;
  inspectionType: string;
  location?: string;
  checklist?: string;
  observations?: string;
  visibility?: SiteVisibility;
}

export interface UpdateInspectionInput {
  inspectionDate?: string;
  inspectionType?: string;
  location?: string;
  checklist?: string;
  observations?: string;
  outcome?: SiteInspectionOutcome;
  visibility?: SiteVisibility;
}

export interface CreateIssueInput {
  programmeId?: string;
  stableActivityId?: string;
  title: string;
  description: string;
  category: string;
  priority?: SiteIssuePriority;
  visibility?: SiteVisibility;
  targetResolutionDate?: string;
  impactNotes?: string;
  delayNotes?: string;
  responsibleUserId?: string;
  responsibleWorkerId?: string;
  evidenceLinks?: Array<{
    evidenceId?: string;
    projectDocumentId?: string;
    fileName?: string;
    caption?: string;
  }>;
}

export interface UpdateIssueInput {
  title?: string;
  description?: string;
  category?: string;
  priority?: SiteIssuePriority;
  status?: SiteIssueStatus;
  visibility?: SiteVisibility;
  targetResolutionDate?: string;
  impactNotes?: string;
  delayNotes?: string;
  resolutionNotes?: string;
  historyNote?: string;
  responsibleUserId?: string;
  responsibleWorkerId?: string;
}

export interface AddEvidenceInput {
  evidenceLinks: Array<{
    evidenceId?: string;
    projectDocumentId?: string;
    fileName?: string;
    caption?: string;
  }>;
}

export interface AddCorrectiveActionInput {
  description: string;
  responsibleUserId?: string;
  responsibleWorkerId?: string;
  targetDate?: string;
}