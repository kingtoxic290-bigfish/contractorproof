export type ReportingAudience = "CONTRACTOR_PORTFOLIO" | "PROJECT_PERFORMANCE" | "CLIENT_PROJECT";
export type ReportPeriod = { preset?: "WEEKLY"|"MONTHLY"|"CUSTOM"; start?: string|null; end?: string|null; label?: string };

export type Indicator<T=unknown> = {
  key: string; label: string; value: T; unit?: string|null; status?: "ok"|"warning"|"critical"|"unavailable";
  meaning: string; source: string; notes?: string|null;
};

export type SourceRef = { type:string; id?:string|null; projectId?:string|null; label?:string; path?:string|null };

export type ReportSection = { key:string; title:string; summary?:string; indicators?:Indicator[]; items?:any[]; sourceRefs?:SourceRef[]; unavailableReason?:string|null };
