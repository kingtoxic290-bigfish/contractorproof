import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getProgramme, compareBaseline } from "../api/programmePlanningApi";
import { useAuth } from "../../../hooks/useAuth";
import GanttChart from "../components/GanttChart";

function fmtDay(v?: string | Date | null): string {
  const d = v ? new Date(typeof v === "string" ? v.slice(0, 10) : v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "\u2014";
}

function statusTone(status: string): string {
  switch (status) {
    case "delayed": return "text-red-700";
    case "ahead": return "text-green-700";
    case "on-track": return "text-ms-primary";
    case "in-progress": return "text-blue-700";
    default: return "text-gray-600";
  }
}

export default function ScheduleControlPage() {
  const { projectId = "" } = useParams();
  const search = new URLSearchParams(window.location.search);
  const urlBaselineId = search.get("baselineId") || null;
  const { hasRole } = useAuth();
  const [data, setData] = useState<any>(null);
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedBaselineId] = useState<string | null>(urlBaselineId);
  const [showBaseline, setShowBaseline] = useState(true);

  const reload = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const d = await getProgramme(projectId);
      setData(d);
      const baselineId = selectedBaselineId || (d.currentApprovedBaselineId || null);
      if (baselineId) {
        const comp = await compareBaseline(d.id, baselineId);
        setComparison(comp);
      } else {
        setComparison(null);
      }
    } catch (e: any) {
      setError(String(e?.message || "Failed to load schedule control data"));
    } finally {
      setLoading(false);
    }
  }, [projectId, selectedBaselineId]);

  useEffect(() => {
    void reload();
  }, [projectId, selectedBaselineId, reload]);

  if (loading) return <div className="p-4">Loading schedule control…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">No programme found.</div>;

  const programmeId = data.id;
  const baselines: any[] = Array.isArray(data.baselines) ? data.baselines : [];
  const isApproved = data.status === "APPROVED";
  const canCreateBaseline = isApproved && hasRole("CONTRACTOR");

  const activities = comparison?.activities ?? [];
  const summary = comparison?.activitySummary ?? { total: 0, ahead: 0, onTrack: 0, delayed: 0, notStarted: 0, inProgress: 0, completed: 0 };

  // Build Gantt inputs from comparison
  const byId = new Map<string, any>();
  (data.activities ?? []).forEach((a: any) => byId.set(a.id, a));
  const ganttActivities = activities.map((row: any) => {
    const act = byId.get(row.stableActivityId) || {};
    return {
      id: row.stableActivityId,
      name: row.name,
      durationDays: row.currentDurationDays ?? 0,
      isMilestone: Boolean(row.isMilestone),
      parentId: act.parentId ?? null,
      responsibleLabel: act.responsibleLabel ?? null,
    };
  });

  const currentScheduled = activities.map((row: any) => ({
    id: row.stableActivityId,
    parentId: row.stableActivityId,
    es: row.forecastStart ?? row.currentStart,
    ef: row.forecastFinish ?? row.currentFinish,
    ls: row.forecastStart ?? row.currentStart,
    lf: row.forecastFinish ?? row.currentFinish,
    durationDays: row.currentDurationDays ?? 0,
    totalFloat: row.currentTotalFloat ?? 0,
    freeFloat: row.currentFreeFloat ?? 0,
    isMilestone: Boolean(row.isMilestone),
    isSummary: Boolean(row.isSummary),
    isCritical: Boolean(row.currentCritical),
    start: row.currentStart,
    finish: row.currentFinish,
    progressPercent: row.percentComplete ?? null,
  }));

  const baselineScheduled = activities
    .filter((row: any) => row.baselineStart || row.baselineFinish)
    .map((row: any) => ({
        id: row.stableActivityId,
        parentId: row.stableActivityId,
        es: row.baselineStart,
        ef: row.baselineFinish,
        ls: row.baselineStart,
        lf: row.baselineFinish,
        durationDays: row.baselineDurationDays ?? 0,
        totalFloat: 0,
        freeFloat: 0,
        isMilestone: Boolean(row.isMilestone),
        isSummary: Boolean(row.isSummary),
        isCritical: Boolean(row.baselineCritical),
        start: row.baselineStart,
        finish: row.baselineFinish,
        progressPercent: null,
      }));

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Schedule control</h1>
          <div className="text-sm text-gray-600">
            Programme: {data.status} &middot; {summary.total} activity(ies) compared &middot;
            Baseline: {comparison?.baselineName || (selectedBaselineId ? selectedBaselineId.slice(0, 8) : "\u2014")}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/programme`}>Programme</Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/gantt`}>Gantt chart</Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/baselines`}>Baselines</Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/revisions`}>Revisions</Link>
        </div>
      </div>

      {!isApproved ? (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
          Schedule control requires an approved programme with a captured baseline. Current programme is "{data.status}".
        </div>
      ) : null}

      {baselines.length === 0 && isApproved && canCreateBaseline ? (
        <div className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
          No baselines captured yet. Capture one on the{" "}
          <Link className="underline font-medium" to={`/projects/${projectId}/baselines`}>Baselines</Link>{" "}
          page to enable schedule comparison.
        </div>
      ) : null}

      {comparison && (
        <>
          <div className="grid md:grid-cols-3 gap-3">
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Baseline start</div>
              <div className="text-lg font-semibold">{fmtDay(comparison.baselineStart)}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Baseline finish</div>
              <div className="text-lg font-semibold">{fmtDay(comparison.baselineFinish)}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Current forecast finish</div>
              <div className={`text-lg font-semibold ${summary.delayed > 0 ? "text-red-700" : ""}`}>
                {fmtDay(comparison.currentFinish)}
              </div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Overall finish variance (calendar days)</div>
              <div className={`text-lg font-semibold ${comparison.overallFinishVarianceCalendarDays != null && comparison.overallFinishVarianceCalendarDays > 0 ? "text-red-700" : "text-gray-700"}`}>
                {comparison.overallFinishVarianceCalendarDays != null ? (comparison.overallFinishVarianceCalendarDays > 0 ? "+" : "") + comparison.overallFinishVarianceCalendarDays : "\u2014"}d
              </div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Overall finish variance (working days)</div>
              <div className={`text-lg font-semibold ${comparison.overallFinishVarianceWorkingDays != null && comparison.overallFinishVarianceWorkingDays > 0 ? "text-red-700" : "text-gray-700"}`}>
                {comparison.overallFinishVarianceWorkingDays != null ? (comparison.overallFinishVarianceWorkingDays > 0 ? "+" : "") + comparison.overallFinishVarianceWorkingDays : "\u2014"}wd
              </div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Delayed milestones</div>
              <div className={`text-lg font-semibold ${comparison.delayedMilestones > 0 ? "text-red-700" : "text-gray-700"}`}>
                {comparison.delayedMilestones}
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Ahead of schedule</div>
              <div className={`text-lg font-semibold text-green-700`}>{summary.ahead}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">On track</div>
              <div className={`text-lg font-semibold text-ms-primary`}>{summary.onTrack}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Delayed</div>
              <div className={`text-lg font-semibold text-red-700`}>{summary.delayed}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Critical activities affected</div>
              <div className={`text-lg font-semibold ${comparison.criticalActivitiesAffected > 0 ? "text-red-700" : "text-gray-700"}`}>
                {comparison.criticalActivitiesAffected}
              </div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">Completed</div>
              <div className="text-lg font-semibold">{summary.completed}</div>
            </div>
            <div className="rounded border p-3 bg-white">
              <div className="text-xs text-gray-600">In progress</div>
              <div className="text-lg font-semibold">{summary.inProgress}</div>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <h2 className="font-medium">Activity variance vs baseline</h2>
            <div className="flex gap-1 text-xs">
              <label className="flex items-center gap-1"><input type="checkbox" checked={showBaseline} onChange={(e) => setShowBaseline(e.target.checked)} /> Show baseline bars</label>
            </div>
          </div>

          <div className="rounded border overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b text-left">
                  <th className="p-2">Activity</th>
                  <th className="p-2">Type</th>
                  <th className="p-2">Baseline start</th>
                  <th className="p-2">Baseline finish</th>
                  <th className="p-2">Current / forecast start</th>
                  <th className="p-2">Current / forecast finish</th>
                  <th className="p-2">Actual start</th>
                  <th className="p-2">Actual finish</th>
                  <th className="p-2">Start var (cal/wd)</th>
                  <th className="p-2">Finish var (cal/wd)</th>
                  <th className="p-2">Dur var</th>
                  <th className="p-2">Status</th>
                </tr>
              </thead>
              <tbody>
                {activities.map((row: any) => (
                  <tr key={row.stableActivityId} className={`border-b ${row.status === "delayed" ? "bg-red-50" : row.status === "ahead" ? "bg-green-50" : ""}`}>
                    <td className="p-2">{row.name}{row.isMilestone ? <span className="ml-1 text-[10px] text-gray-500">(milestone)</span> : null}</td>
                    <td className="p-2 text-gray-600">{row.isMilestone ? "Milestone" : row.isSummary ? "Summary" : "Activity"}</td>
                    <td className="p-2 text-gray-600">{fmtDay(row.baselineStart)}</td>
                    <td className="p-2 text-gray-600">{fmtDay(row.baselineFinish)}</td>
                    <td className="p-2">{fmtDay(row.currentStart)}</td>
                    <td className="p-2">{fmtDay(row.currentFinish)}</td>
                    <td className="p-2 text-gray-600">{fmtDay(row.actualStart)}</td>
                    <td className="p-2 text-gray-600">{fmtDay(row.actualFinish)}</td>
                    <td className="p-2 text-gray-600">{row.startVarianceCalendarDays != null ? (row.startVarianceCalendarDays > 0 ? "+" : "") + row.startVarianceCalendarDays + "/" + (row.startVarianceWorkingDays != null ? (row.startVarianceWorkingDays > 0 ? "+" : "") + row.startVarianceWorkingDays : "\u2014") : "\u2014"}</td>
                    <td className="p-2 text-gray-600">{row.finishVarianceCalendarDays != null ? (row.finishVarianceCalendarDays > 0 ? "+" : "") + row.finishVarianceCalendarDays + "/" + (row.finishVarianceWorkingDays != null ? (row.finishVarianceWorkingDays > 0 ? "+" : "") + row.finishVarianceWorkingDays : "\u2014") : "\u2014"}</td>
                    <td className="p-2 text-gray-600">{row.durationVarianceDays != null ? (row.durationVarianceDays > 0 ? "+" : "") + row.durationVarianceDays : "\u2014"}d</td>
                    <td className="p-2"><span className={`inline-block px-1.5 py-0.5 rounded text-xs font-medium ${statusTone(row.status)}`}>{row.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border rounded p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-medium">Baseline vs current Gantt comparison</h2>
              <div className="text-xs text-gray-600">Solid bars = current/forecast schedule · Outline bars = baseline · Red = delayed</div>
            </div>
            <GanttChart
              programme={{
                id: programmeId,
                status: data.status,
                startDate: data.startDate ?? null,
                activities: ganttActivities,
                scheduledActivities: currentScheduled,
                dependencies: [],
                calendar: comparison?.calendar ?? { timezone: "UTC", workingDays: [1, 2, 3, 4, 5], holidays: [], exceptions: [] },
              }}
              selectedActivityId={null}
              onActivitySelect={() => {}}
              baselineScheduledActivities={showBaseline ? baselineScheduled : []}
              showBaseline={showBaseline}
            />
            <div className="rounded border border-gray-200 bg-gray-50 p-2 text-xs text-gray-600 max-w-xl">
              Dates and floats are calculated by the scheduling engine. Baseline bars reflect the captured baseline
              snapshot; current bars reflect the live recalculated schedule. Variance is measured against the baseline
              using the programme working calendar. This view does not approve variations, extensions of time, or
              payments, and does not treat activity completion as contractual milestone approval.
            </div>
          </div>

          <div className="border rounded p-4">
            <h2 className="font-medium mb-2">Schedule revision history</h2>
            <p className="text-sm text-gray-600">
              Baseline capture and revision events are recorded in the programme audit history. Use the Revisions page
              to review proposed and approved revisions; approved revisions remain distinguishable from unapproved
              proposals and never silently replace existing baselines.
            </p>
            <Link className="underline text-sm" to={`/projects/${projectId}/revisions`}>Open revisions</Link>
          </div>
        </>
      )}

      {isApproved && baselines.length > 0 && !comparison && (
        <div className="border rounded p-4 text-sm text-gray-600">
          Select a baseline to compare against the current programme. Variance, delayed activities, milestones and
          critical-path changes will be shown here.
        </div>
      )}
    </div>
  );
}
