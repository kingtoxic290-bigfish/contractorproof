export type DependencyType = "FS" | "SS" | "FF" | "SF";

export type ConstraintType =
  | "ASAP" | "ALAP"
  | "SNET" | "SNLT"
  | "FNET" | "FLNT"
  | "MSO" | "MFO";

export interface CalendarConfig {
  timezone: string;
  workingDays: number[]; // 0=Sun..6=Sat in calendar local time
  holidays: string[]; // YYYY-MM-DD in calendar local time
  exceptions: Record<string, boolean>; // YYYY-MM-DD -> true/false override
}

export interface SchedulingConfig {
  default: CalendarConfig; // project calendar used when activity has no calendarId
  calendars: Record<string, CalendarConfig>; // activity-specific calendars keyed by calendarId
}

export interface ActivityInput {
  id: string;
  durationDays: number;
  isMilestone: boolean;
  parentId?: string | null; // WBS hierarchy; undefined/null = top-level
  calendarId?: string | null; // activity-specific calendar; undefined/null = project calendar
  constraintType?: ConstraintType | null; // manual scheduling constraint; undefined/null = ASAP
  constraintDate?: Date | null; // anchor date for SNET/SNLT/FNET/FLNT/MSO/MFO
  progressPercent?: number | null; // 0-100 planned/actual progress (leaf activities)
}

/** Back-compat input: lag/lead combined into offsetWorkingDays via validated conversion. */
export interface LegacyDependencyInput {
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  lag?: number;
  lead?: number;
}

export function convertLegacyDependency(d: LegacyDependencyInput): DependencyInput {
  const lag = d.lag ?? 0;
  const lead = d.lead ?? 0;
  if (lag !== 0 && lead !== 0) {
    throw new Error("CONFLICTING_OFFSET: supply either lag or lead, not both");
  }
  if (lag < 0) throw new Error("INVALID_OFFSET: lag must be >= 0");
  if (lead < 0) throw new Error("INVALID_OFFSET: lead must be >= 0");
  const offset = lag - lead;
  return { predecessorId: d.predecessorId, successorId: d.successorId, type: d.type, offsetWorkingDays: offset };
}

export interface DependencyInput {
  predecessorId: string;
  successorId: string;
  type: DependencyType;
  offsetWorkingDays?: number;
  lag?: number;
  lead?: number;
}

export interface ScheduledActivity {
  id: string;
  parentId?: string | null;
  es: Date; // early start (ASAP forward-pass start; ALAP scheduled start is in `start`)
  ef: Date; // early finish
  ls: Date; // late start
  lf: Date; // late finish
  durationDays: number; // declared duration for leaves; calendar span for summaries
  totalFloat: number; // working days between ES and LS; negative = constraint conflict
  freeFloat: number; // working days activity can finish late without delaying successor ES
  isMilestone: boolean;
  isSummary: boolean; // true when activity has children
  isCritical: boolean; // totalFloat <= 0
  constraintType?: ConstraintType | null;
  constraintDate?: Date | null;
  constraintViolation?: string | null; // e.g. "SNLT_VIOLATED" | "FLNT_VIOLATED"
  start?: Date; // scheduled start (respects ALAP/MSO/MFO placement)
  finish?: Date; // scheduled finish
  progressPercent?: number | null;
  summaryProgress?: number | null; // duration-weighted leaf progress for summaries
}
