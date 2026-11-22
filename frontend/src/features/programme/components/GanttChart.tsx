import { useCallback, useMemo, useRef, useState } from "react";

export type GanttZoom = "day" | "week" | "month" | "quarter";

export interface GanttActivity {
  id: string;
  name: string;
  description?: string | null;
  durationDays: number;
  isMilestone: boolean;
  parentId?: string | null;
  responsibleLabel?: string | null;
  responsibleWorkerId?: string | null;
}

export interface GanttScheduledActivity {
  id: string;
  parentId?: string | null;
  es: string | Date;
  ef: string | Date;
  ls: string | Date;
  lf: string | Date;
  durationDays: number;
  totalFloat: number;
  freeFloat: number;
  isMilestone: boolean;
  isSummary: boolean;
  isCritical: boolean;
  constraintType?: string | null;
  constraintDate?: string | Date | null;
  constraintViolation?: string | null;
  start?: string | Date | null;
  finish?: string | Date | null;
  progressPercent?: number | null;
  summaryProgress?: number | null;
}

export interface GanttDependency {
  predecessorId: string;
  successorId: string;
  type: "FS" | "SS" | "FF" | "SF";
  offsetWorkingDays?: number;
  lag?: number;
  lead?: number;
}

export interface GanttCalendar {
  timezone: string;
  workingDays: number[];
  holidays: { date: string }[];
  exceptions: { date: string; isWorking: boolean }[];
}

export interface GanttProgramme {
  id: string;
  status: string;
  startDate?: string | Date | null;
  activities: GanttActivity[];
  scheduledActivities: GanttScheduledActivity[];
  dependencies: GanttDependency[];
  calendar: GanttCalendar | null;
}

interface GanttChartProps {
  programme: GanttProgramme;
  selectedActivityId: string | null;
  onActivitySelect: (id: string) => void;
  baselineScheduledActivities?: GanttScheduledActivity[];
  showBaseline?: boolean;
}

const DAY_MS = 86400000;
const ROW_HEIGHT = 28;
const HEADER_TOP = 8;
const STRIP_TOP = 30;
const STRIP_HEIGHT = 12;
const AXIS_TOP = 46;
const ROWS_TOP = 70;
const MIN_BAR_WIDTH = 6;
const NAME_INDENT = 16;
const START_COL_X = 200;
const FINISH_COL_X = 290;
const DURATION_COL_X = 375;
const PROGRESS_COL_X = 445;
const FLOAT_COL_X = 515;
const CHART_START_X = 600;
const RIGHT_PADDING = 40;

const ZOOM_PX_PER_DAY: Record<GanttZoom, number> = {
  day: 22,
  week: 5,
  month: 1.7,
  quarter: 0.85,
};

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

function parseDay(v?: string | Date | null): Date | null {
  if (v === undefined || v === null) return null;
  const d = typeof v === "string" ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : new Date(v.getTime());
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function fmtDay(v?: string | Date | null): string {
  const d = parseDay(v);
  return d ? d.toISOString().slice(0, 10) : "\u2014";
}

function localDayOfWeek(date: Date, timezone: string): number {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    weekday: "short",
  });
  const parts = fmt.formatToParts(date);
  const weekday = parts.find((p) => p.type === "weekday")?.value ?? "Sun";
  return WEEKDAY_INDEX[weekday] ?? 0;
}

function localDateKey(date: Date, timezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function isWorkingDay(date: Date, calendar: GanttCalendar | null): boolean {
  if (!calendar) {
    const dow = date.getUTCDay();
    return dow >= 1 && dow <= 5;
  }
  const key = localDateKey(date, calendar.timezone);
  const exceptions: Record<string, boolean> = {};
  for (const e of calendar.exceptions ?? []) {
    if (e.date) exceptions[String(e.date).slice(0, 10)] = Boolean(e.isWorking);
  }
  if (Object.prototype.hasOwnProperty.call(exceptions, key)) return exceptions[key];
  const holidays = new Set((calendar.holidays ?? []).map((h) => String(h.date).slice(0, 10)));
  if (holidays.has(key)) return false;
  return (calendar.workingDays ?? [1, 2, 3, 4, 5]).includes(localDayOfWeek(date, calendar.timezone));
}

function formatTick(date: Date, zoom: GanttZoom): string {
  if (zoom === "month") {
    return date.toLocaleString(undefined, { month: "short", year: "numeric" });
  }
  if (zoom === "quarter") {
    const q = Math.floor(date.getUTCMonth() / 3) + 1;
    return `Q${q} ${date.getUTCFullYear()}`;
  }
  return date.toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

function tickDates(start: Date, end: Date, zoom: GanttZoom): Date[] {
  const out: Date[] = [];
  const d = new Date(start.getTime());
  d.setUTCHours(0, 0, 0, 0);
  while (d.getTime() <= end.getTime()) {
    out.push(new Date(d.getTime()));
    if (zoom === "month") {
      d.setUTCMonth(d.getUTCMonth() + 1);
      d.setUTCDate(1);
    } else if (zoom === "quarter") {
      d.setUTCMonth(d.getUTCMonth() + 3);
      d.setUTCDate(1);
    } else {
      d.setUTCDate(d.getUTCDate() + 7);
    }
  }
  return out;
}

function dayRuns(calendar: GanttCalendar | null, start: Date, end: Date): { start: Date; end: Date; working: boolean }[] {
  const runs: { start: Date; end: Date; working: boolean }[] = [];
  const cursor = new Date(start.getTime());
  cursor.setUTCHours(0, 0, 0, 0);
  let working = isWorkingDay(cursor, calendar);
  let runStart = new Date(cursor.getTime());
  const max = new Date(Math.min(end.getTime(), new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime()));
  let current = new Date(cursor.getTime());
  while (current.getTime() < max.getTime()) {
    const next = new Date(current.getTime());
    next.setUTCDate(current.getUTCDate() + 1);
    const w = next.getTime() <= max.getTime() ? isWorkingDay(next, calendar) : working;
    if (w !== working && next.getTime() <= max.getTime()) {
      runs.push({ start: runStart, end: new Date(current.getTime()), working });
      runStart = new Date(next.getTime());
      working = w;
    }
    current = next;
  }
  runs.push({ start: runStart, end: new Date(max.getTime()), working });
  return runs;
}

function depthOf(activity: GanttActivity, byId: Record<string, GanttActivity>): number {
  let depth = 0;
  let cur: string | null = activity.parentId ?? null;
  const seen = new Set<string>();
  while (cur && byId[cur] && !seen.has(cur)) {
    seen.add(cur);
    depth += 1;
    cur = byId[cur].parentId ?? null;
  }
  return depth;
}

export default function GanttChart({
  programme,
  selectedActivityId,
  onActivitySelect,
  baselineScheduledActivities: baselineList = [],
  showBaseline: showBaselineProp = true,
}: GanttChartProps) {
  const { activities, scheduledActivities: scheduledList, dependencies, calendar } = programme;
  const byId = useMemo(
    () => Object.fromEntries(activities.map((a) => [a.id, a])),
    [activities],
  );
  const scheduled = useMemo(
    () => new Map(scheduledList.map((s) => [s.id, s])),
    [scheduledList],
  );
  const baselineById = useMemo(
    () => new Map((baselineList ?? []).map((s) => [s.id, s])),
    [baselineList],
  );
  const children = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const a of activities) map[a.id] = [];
    for (const a of activities) {
      const pid = a.parentId ?? null;
      if (pid && map[pid]) map[pid].push(a.id);
    }
    return map;
  }, [activities]);

  const [zoom, setZoom] = useState<GanttZoom>("week");
  const [customPxPerDay, setCustomPxPerDay] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [showCriticalOnly, setShowCriticalOnly] = useState(false);
  const [showBaseline, setShowBaseline] = useState(showBaselineProp);
  const containerRef = useRef<HTMLDivElement>(null);

  const projectStart = parseDay(programme.startDate);
  const allDates = useMemo(() => {
    const dates: Date[] = [];
    if (projectStart) dates.push(projectStart);
    for (const s of scheduledList) {
      const es = parseDay(s.es);
      const ef = parseDay(s.ef);
      if (es) dates.push(es);
      if (ef) dates.push(ef);
    }
    for (const b of baselineList) {
      const es = parseDay(b.es);
      const ef = parseDay(b.ef);
      const s = parseDay(b.start);
      const f = parseDay(b.finish);
      if (es) dates.push(es);
      if (ef) dates.push(ef);
      if (s) dates.push(s);
      if (f) dates.push(f);
    }
    return dates;
  }, [scheduledList, baselineList, projectStart]);

  const timelineBounds = useMemo(() => {
    if (allDates.length === 0) return { start: new Date(), end: new Date() };
    const start = new Date(Math.min(...allDates.map((d) => d.getTime())));
    const end = new Date(Math.max(...allDates.map((d) => d.getTime())));
    const pad = 3 * DAY_MS;
    return { start: new Date(start.getTime() - pad), end: new Date(end.getTime() + pad) };
  }, [allDates]);

  const pxPerDay = customPxPerDay ?? ZOOM_PX_PER_DAY[zoom];

  const visible = useMemo(() => {
    const roots = activities.filter((a) => !a.parentId).map((a) => a.id);
    const out: string[] = [];
    const walk = (id: string) => {
      out.push(id);
      if (expanded.has(id)) {
        for (const c of children[id] ?? []) walk(c);
      }
    };
    for (const r of roots) walk(r);
    let filtered = out;
    if (showCriticalOnly) {
      filtered = out.filter((id) => {
        const s = scheduled.get(id);
        return Boolean(s?.isCritical);
      });
    }
    return filtered;
  }, [activities, expanded, showCriticalOnly, scheduled, children]);

  const rowY = (index: number): number => ROWS_TOP + index * ROW_HEIGHT + ROW_HEIGHT / 2;
  const containerWidth = useMemo(() => {
    const totalDays =
      Math.max(1, (timelineBounds.end.getTime() - timelineBounds.start.getTime()) / DAY_MS);
    return CHART_START_X + totalDays * pxPerDay + RIGHT_PADDING;
  }, [pxPerDay, timelineBounds]);

  const xFor = useCallback(
    (d: Date | null): number => {
      if (!d) return CHART_START_X;
      const x = Math.round(
        CHART_START_X +
          ((d.getTime() - timelineBounds.start.getTime()) / DAY_MS) * pxPerDay,
      );
      return Math.max(0, Math.min(x, containerWidth));
    },
    [pxPerDay, timelineBounds, containerWidth],
  );

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const totalDays =
      Math.max(1, (timelineBounds.end.getTime() - timelineBounds.start.getTime()) / DAY_MS);
    const available = el.clientWidth - CHART_START_X - RIGHT_PADDING;
    const next = available / totalDays;
    if (Number.isFinite(next) && next > 0) setCustomPxPerDay(next);
  }, [timelineBounds]);

  const navigateTo = useCallback(
    (date: Date | null) => {
      const el = containerRef.current;
      if (!date || !el) return;
      const x = xFor(date);
      el.scrollLeft = Math.max(0, x - el.clientWidth / 2);
    },
    [xFor],
  );

  const goToStart = useCallback(() => navigateTo(timelineBounds.start), [navigateTo, timelineBounds]);
  const goToToday = useCallback(() => navigateTo(new Date()), [navigateTo]);
  const goToFinish = useCallback(() => navigateTo(timelineBounds.end), [navigateTo, timelineBounds]);

  const ticks = useMemo(() => tickDates(timelineBounds.start, timelineBounds.end, zoom), [
    timelineBounds,
    zoom,
  ]);
  const stripRuns = useMemo(() => dayRuns(calendar, timelineBounds.start, timelineBounds.end), [
    calendar,
    timelineBounds,
  ]);

  const toggleExpanded = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const toggleAll = useCallback((expand: boolean) => {
    setExpanded(expand ? new Set(activities.map((a) => a.id)) : new Set());
  }, [activities]);

  const depTitle = (d: GanttDependency): string => {
    const offset =
      d.offsetWorkingDays ?? (d.lag ?? null) ?? (d.lead != null ? -d.lead : 0);
    return `${d.predecessorId} \u2192 ${d.successorId} (${d.type}, offset ${offset} working day(s))`;
  };

  const headerLabel = (zoom: GanttZoom): string => {
    switch (zoom) {
      case "day": return "Day";
      case "week": return "Week";
      case "month": return "Month";
      case "quarter": return "Quarter";
    }
  };

  if (programme.activities.length === 0) {
    return (
      <div className="p-4 space-y-2">
        <div className="text-sm text-gray-600">No activities in this programme. Add activities in Programme planning, then the Gantt chart will display the calculated schedule.</div>
      </div>
    );
  }
  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold">Programme Gantt</h1>
          <div className="text-sm text-gray-600">
            {programme.status} &middot; {activities.length} activity(ies) &middot; {scheduledList.filter((s) => s.isCritical).length} critical
          </div>
        </div>
        <div className="flex flex-wrap gap-2 items-center">
          <div className="flex gap-1 text-sm">
            {(["day", "week", "month", "quarter"] as const).map((z) => (
              <button
                key={z}
                onClick={() => {
                  setZoom(z);
                  setCustomPxPerDay(null);
                }}
                className={`border rounded px-2 py-1 text-sm ${
                  zoom === z ? "bg-blue-600 text-white" : ""
                }`}
              >
                {headerLabel(z)}
              </button>
            ))}
          </div>
          <button
            onClick={fitToScreen}
            className="border rounded px-2 py-1 text-sm"
            title="Fit project to screen"
          >
            Fit
          </button>
          <button onClick={goToStart} className="border rounded px-2 py-1 text-sm" title="Project start">
            Start
          </button>
          <button onClick={goToFinish} className="border rounded px-2 py-1 text-sm" title="Project finish">
            Finish
          </button>
          <button onClick={goToToday} className="border rounded px-2 py-1 text-sm" title="Today">
            Today
          </button>
          <button
            onClick={() => toggleAll(true)}
            className="border rounded px-2 py-1 text-sm"
            title="Expand all"
          >
            Expand all
          </button>
          <button
            onClick={() => toggleAll(false)}
            className="border rounded px-2 py-1 text-sm"
            title="Collapse all"
          >
            Collapse all
          </button>
          {baselineList.length > 0 ? (
            <button
              onClick={() => setShowBaseline((v) => !v)}
              className={`border rounded px-2 py-1 text-sm ${showBaseline ? "bg-blue-50 text-blue-700" : ""}`}
              title={showBaseline ? "Hide baseline bars" : "Show baseline bars"}
            >
              Baseline
            </button>
          ) : null}
          <button
            onClick={() => setShowCriticalOnly((v) => !v)}
            className={`border rounded px-2 py-1 text-sm ${showCriticalOnly ? "bg-red-50 text-red-700" : ""}`}
            title="Show critical activities only"
          >
            Critical only
          </button>
          <span className="text-xs text-gray-500 ml-2 flex items-center gap-1">
            <span className="w-3 h-3 rounded-full bg-blue-600" /> Activity
            <span className="w-3 h-3 rounded-full bg-red-500" /> Critical
            <span className="w-3 h-3 rounded-full bg-slate-500" /> Summary
            <span className="w-3 h-3 border-b-2 border-black" /> Milestone
          </span>
          {baselineList.length > 0 ? (
            <span className="text-xs text-gray-500 ml-2 flex items-center gap-1">
              <span className="w-3 h-3 border-b-2 border-slate-400" /> Baseline
            </span>
          ) : null}
        </div>
      </div>

      <div className="border border-gray-200 rounded overflow-auto" ref={containerRef} style={{ minHeight: 260 }}>
        <svg width={containerWidth} height={Math.max(120, ROWS_TOP + visible.length * ROW_HEIGHT + 24)} role="img" aria-label="Gantt chart">
          {/* Column headers */}
          <g font-size="11" fill="#4b5563">
            <text x={4} y={HEADER_TOP + 12} font-weight="600">WBS / Activity</text>
            <text x={START_COL_X} y={HEADER_TOP + 12} font-weight="600">Start</text>
            <text x={FINISH_COL_X} y={HEADER_TOP + 12} font-weight="600">Finish</text>
            <text x={DURATION_COL_X} y={HEADER_TOP + 12} font-weight="600">Dur.</text>
            <text x={PROGRESS_COL_X} y={HEADER_TOP + 12} font-weight="600">Progress</text>
            <text x={FLOAT_COL_X} y={HEADER_TOP + 12} font-weight="600">Float</text>
          </g>

          {/* Working-day strip */}
          <g>
            {stripRuns.map((run, idx) => (
              <rect
                key={idx}
                x={xFor(run.start)}
                y={STRIP_TOP}
                width={Math.max(1, xFor(run.end) - xFor(run.start))}
                height={STRIP_HEIGHT}
                fill={run.working ? "#ffffff" : "#e2e8f0"}
              />
            ))}
          </g>

          {/* Axis labels */}
          <g font-size="10" fill="#6b7280">
            {ticks.map((t, idx) => (
              <text
                key={idx}
                x={xFor(t)}
                y={AXIS_TOP + 10}
                textAnchor={zoom === "day" ? "middle" : "start"}
              >
                {formatTick(t, zoom)}
              </text>
            ))}
          </g>

          {/* Today marker */}
          <g>
            <line
              x1={xFor(new Date())}
              y1={ROWS_TOP - 10}
              x2={xFor(new Date())}
              y2={Math.max(120, ROWS_TOP + visible.length * ROW_HEIGHT + 24)}
              stroke="#0ea5e9"
              strokeDasharray="4 3"
              strokeWidth={1.5}
            />
            <text x={xFor(new Date()) + 4} y={ROWS_TOP} fontSize="10" fill="#0369a1" fontWeight="600">
              Today
            </text>
          </g>

          {/* Dependency connectors */}
          <defs>
            <marker id="depArrow" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto-start-reverse">
              <path d="M0,0 L7,3.5 L0,7 Z" fill="#6b7280" />
            </marker>
          </defs>
          <g>
            {dependencies.map((d) => {
              const p = scheduled.get(d.predecessorId);
              const s = scheduled.get(d.successorId);
              if (!p || !s) return null;
              if (!visible.includes(d.predecessorId) || !visible.includes(d.successorId)) return null;
              const ps = parseDay(p.start ?? p.es);
              const pf = parseDay(p.finish ?? p.ef);
              const ss = parseDay(s.start ?? s.es);
              const sf = parseDay(s.finish ?? s.ef);
              if (!ps || !pf || !ss || !sf) return null;
              const pi = visible.indexOf(d.predecessorId);
              const si = visible.indexOf(d.successorId);
              const py = rowY(pi);
              const sy = rowY(si);
              const predEdgeX =
                d.type === "FS" || d.type === "FF" ? xFor(pf) : xFor(ps);
              const succEdgeX =
                d.type === "FS" || d.type === "SS" ? xFor(ss) : xFor(sf);
              const bothCritical = Boolean(p.isCritical && s.isCritical);
              return (
                <path
                  key={`dep-${d.predecessorId}-${d.successorId}-${d.type}`}
                  d={`M ${predEdgeX} ${py} L ${predEdgeX} ${sy} L ${succEdgeX} ${sy}`}
                  fill="none"
                  stroke={bothCritical ? "#ef4444" : "#94a3b8"}
                  strokeWidth={1.2}
                  markerEnd="url(#depArrow)"
                  strokeDasharray={bothCritical ? "4 2" : undefined}
                  style={{ cursor: "pointer" }}
                >
                  <title>{depTitle(d)}</title>
                </path>
              );
            })}
          </g>

          {/* Activity rows */}
          {visible.map((id, index) => {
            const a = byId[id];
            const s = scheduled.get(id);
            if (!a || !s) return null;
            const start = parseDay(s.start ?? s.es);
            const finish = parseDay(s.finish ?? s.ef);
            const es = parseDay(s.es);
            const ef = parseDay(s.ef);
            const y = ROWS_TOP + index * ROW_HEIGHT;
            const cy = rowY(index);
            const indent = depthOf(a, byId) * NAME_INDENT;
            const isSel = selectedActivityId === id;
            const pct = Math.max(0, Math.min(100, Number(s.progressPercent ?? 0)));
            const critical = Boolean(s.isCritical);
            const summary = Boolean(s.isSummary);
            const milestone = Boolean(a.isMilestone || s.isMilestone);
            const nameX = summary ? indent + 20 : indent > 0 ? indent + 4 : 4;

            const barColor = critical ? "#ef4444" : summary ? "#475569" : "#3b82f6";
            let barX: number;
            let barW: number;
            let shape: JSX.Element | null = null;
            if (milestone) {
              const m = start || es;
              barX = xFor(m || new Date());
              barW = 0;
              shape = (
                <polygon
                  points={`${barX},${cy + 7} ${barX + 7},${cy} ${barX + 14},${cy + 7} ${barX + 7},${cy + 14}`}
                  fill={barColor}
                />
              );
            } else if (summary) {
              const mStart = es || start;
              const mEnd = ef || finish;
              if (mStart && mEnd) {
                barX = xFor(mStart);
                barW = Math.max(MIN_BAR_WIDTH, xFor(mEnd) - xFor(mStart));
              } else {
                barX = CHART_START_X;
                barW = MIN_BAR_WIDTH;
              }
              shape = (
                <rect
                  x={barX}
                  y={y + 6}
                  width={barW}
                  height={10}
                  fill={barColor}
                  opacity={0.9}
                  rx={2}
                />
              );
            } else {
              if (start && finish) {
                barX = xFor(start);
                barW = Math.max(MIN_BAR_WIDTH, xFor(finish) - xFor(start));
              } else if (start) {
                barX = xFor(start);
                barW = Math.max(MIN_BAR_WIDTH, s.durationDays * pxPerDay);
              } else {
                barX = CHART_START_X;
                barW = Math.max(MIN_BAR_WIDTH, s.durationDays * pxPerDay);
              }
              shape = (
                <rect
                  x={barX}
                  y={y + 7}
                  width={barW}
                  height={14}
                  fill={barColor}
                  opacity={0.85}
                  rx={2}
                />
              );
            }

            const baseline = baselineById.get(id);
            const baselineShown = showBaseline && Boolean(baseline);
            let baselineShape: JSX.Element | null = null;
            if (baselineShown) {
              const bs = baseline!;
              const bStart = parseDay(bs.start ?? bs.es);
              const bFinish = parseDay(bs.finish ?? bs.ef);
              const bMilestone = Boolean(bs.isMilestone);
              const bSummary = Boolean(bs.isSummary);
              const bColor = "#94a3b8";
              if (bMilestone && bStart) {
                const bx = xFor(bStart);
                baselineShape = (
                  <polygon
                    points={`${bx - 2},${cy + 9} ${bx + 5},${cy + 2} ${bx + 12},${cy + 9} ${bx + 5},${cy + 16}`}
                    fill="none"
                    stroke={bColor}
                    strokeWidth={1.6}
                    strokeDasharray="4 3"
                  />
                );
              } else if (bSummary && bStart && bFinish) {
                const bx = xFor(bStart);
                const bw = Math.max(MIN_BAR_WIDTH, xFor(bFinish) - xFor(bStart));
                baselineShape = (
                  <rect
                    x={bx}
                    y={y + 6}
                    width={bw}
                    height={10}
                    fill="none"
                    stroke={bColor}
                    strokeWidth={1.4}
                    strokeDasharray="5 4"
                    rx={2}
                  />
                );
              } else if (bStart && bFinish) {
                const bx = xFor(bStart);
                const bw = Math.max(MIN_BAR_WIDTH, xFor(bFinish) - xFor(bStart));
                baselineShape = (
                  <rect
                    x={bx}
                    y={y + 7}
                    width={bw}
                    height={14}
                    fill="none"
                    stroke={bColor}
                    strokeWidth={1.6}
                    strokeDasharray="6 4"
                    rx={2}
                  />
                );
              } else if (bStart) {
                const bx = xFor(bStart);
                baselineShape = (
                  <rect
                    x={bx}
                    y={y + 7}
                    width={Math.max(MIN_BAR_WIDTH, (bs.durationDays ?? 0) * pxPerDay)}
                    height={14}
                    fill="none"
                    stroke={bColor}
                    strokeWidth={1.6}
                    strokeDasharray="6 4"
                    rx={2}
                  />
                );
              }
            }

            return (
              <g
                key={id}
                role="button"
                tabIndex={0}
                aria-label={`Activity ${a.name}`}
                onClick={() => onActivitySelect(id)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onActivitySelect(id);
                  }
                }}
                style={{ cursor: "pointer" }}
              >
                {isSel ? (
                  <rect
                    x={CHART_START_X}
                    y={y}
                    width={containerWidth - CHART_START_X}
                    height={ROW_HEIGHT}
                    fill="#dbeafe"
                    opacity="0.6"
                  />
                ) : null}
                {indent > 0 ? (
                  <rect x={4} y={y + 9} width={6} height={6} fill="none" stroke="#94a3b8" strokeWidth={1} />
                ) : null}
                {summary ? (
                  <text
                    x={indent + 4}
                    y={y + 18}
                    fontSize="11"
                    fill="#4b5563"
                    onClick={(e) => { e.stopPropagation(); toggleExpanded(id); }}
                    style={{ cursor: "pointer" }}
                  >
                    {expanded.has(id) ? "▾" : "▸"}
                  </text>
                ) : null}
                <text
                  x={nameX}
                  y={y + 18}
                  fontSize="11"
                  fill={critical ? "#b91c1c" : "#111827"}
                  fontWeight={summary ? 600 : 400}
                >
                  {indent > 0 ? "\u21b3 " : ""}{a.name}
                  {milestone ? " \u25c6" : ""}{summary ? " \u25a0" : ""}
                </text>
                <text x={START_COL_X} y={y + 18} fontSize="11" fill="#374151">
                  {fmtDay(start)}
                </text>
                <text x={FINISH_COL_X} y={y + 18} fontSize="11" fill="#374151">
                  {fmtDay(finish)}
                </text>
                <text x={DURATION_COL_X} y={y + 18} fontSize="11" fill="#374151">
                  {s.durationDays}d
                </text>
                <text x={PROGRESS_COL_X} y={y + 18} fontSize="11" fill="#374151">
                  {pct > 0 ? `${pct}%` : "\u2014"}
                </text>
                <text x={FLOAT_COL_X} y={y + 18} fontSize="11" fill={critical && s.totalFloat <= 0 ? "#b91c1c" : "#374151"}>
                  {s.totalFloat}d
                </text>
                {baselineShape}
                {shape}
                {!milestone && pct > 0 ? (
                  <rect
                    x={barX}
                    y={y + 7}
                    width={Math.max(2, Math.round(barW * (pct / 100)))}
                    height={14}
                    fill="#16a34a"
                    opacity={0.75}
                    rx={2}
                  />
                ) : null}
                {isSel ? (
                  <rect
                    x={barX > 0 ? barX : CHART_START_X}
                    y={y + 7}
                    width={Math.max(1, barW)}
                    height={14}
                    fill="none"
                    stroke="#0ea5e9"
                    strokeWidth={2}
                    rx={2}
                  />
                ) : null}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="text-xs text-gray-500">
        Working days are drawn from the programme calendar (weekdays, holidays, exceptions). Bars show dates calculated by the scheduling engine; the Gantt does not reschedule by dragging.
      </div>
    </div>
  );
}
