import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getPlanningSummary } from "../api/programmePlanningApi";

function Stat({ label, value, tone }: { label: string; value: any; tone?: string }) {
  return <div className="rounded border p-3 bg-white"><div className="text-xs text-gray-600">{label}</div><div className={`text-xl font-semibold ${tone||""}`}>{value ?? "—"}</div></div>;
}

export default function PlanningSummaryPage() {
  const { projectId = "" } = useParams();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!projectId) return; getPlanningSummary(projectId).then(setData).catch((e)=>setError(String(e?.message||e))).finally(()=>setLoading(false)); }, [projectId]);
  if (loading) return <div className="p-4">Loading project health…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">No data.</div>;
  if (!data.available) return <div className="p-4 space-y-2"><h1 className="text-xl font-semibold">Project planning summary</h1><p className="text-sm text-gray-600">{data.reason||"Programme data is not available yet."}</p><Link className="underline text-sm" to={`/projects/${projectId}/programme`}>Open programme</Link></div>;
  const s = data.summary || {};
  const activities = data.activities || [];
  const overdue = activities.filter((a:any)=>a.overdue);
  const upcoming = activities.filter((a:any)=>a.upcoming);
  const critical = activities.filter((a:any)=>a.isCritical);
  const avg = Number(s.averagePercentComplete ?? 0);
  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2"><h1 className="text-xl font-semibold">Project planning summary</h1><div className="flex gap-3 text-sm"><Link className="underline" to={`/projects/${projectId}/programme`}>Programme & Gantt</Link><Link className="underline" to={`/projects/${projectId}/calendar`}>Calendar</Link><Link className="underline" to="/my-tasks">My tasks</Link></div></div>
      <div className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">Physical progress and forecast dates are calculated from programme/execution records. They do <b>not</b> approve payment, release escrow, approve EOT, change contract terms, or confirm contractual completion.</div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Stat label="Overall reported progress" value={`${avg}%`} />
        <Stat label="Activities completed" value={s.completed} />
        <Stat label="Activities in progress" value={s.inProgress} />
        <Stat label="Activities not started" value={s.notStarted} />
        <Stat label="Overdue activities" value={s.overdue} tone={s.overdue ? "text-red-700" : ""} />
        <Stat label="Critical activities" value={critical.length} tone={critical.length ? "text-red-700" : ""} />
        <Stat label="Upcoming (14 days)" value={s.upcoming} />
        <Stat label="Forecast completion (calculated)" value={data.forecastCompletionDate ? data.forecastCompletionDate.slice(0,10) : "—"} />
      </div>
      <div className="text-xs text-gray-600">{data.forecastLabel}</div>
      <div className="grid md:grid-cols-3 gap-4">
        <section className="border rounded p-3"><h2 className="font-medium mb-2">Overdue activities</h2>{overdue.length===0?<p className="text-sm text-gray-600">No overdue activities from current programme data.</p>:<ul className="text-sm space-y-1">{overdue.slice(0,10).map((a:any)=><li key={a.activityId||a.stableActivityId} className="border-b py-1"><b>{a.name}</b> — finish {String(a.plannedFinishDate||a.finishDate||"").slice(0,10)} · {String(a.status||"NOT_STARTED").replace("_"," ")} {a.percentComplete??0}%</li>)}</ul>}<p className="text-xs text-gray-500 mt-2">Overdue means planned finish has passed and the activity is not completed in current records.</p></section>
        <section className="border rounded p-3"><h2 className="font-medium mb-2">Critical activities</h2>{critical.length===0?<p className="text-sm text-gray-600">No critical activities flagged by the current schedule, or schedule data is unavailable.</p>:<ul className="text-sm space-y-1">{critical.slice(0,10).map((a:any)=><li key={a.activityId||a.stableActivityId} className="border-b py-1"><b>{a.name}</b> — finish {String(a.plannedFinishDate||a.finishDate||"").slice(0,10)}</li>)}</ul>}<p className="text-xs text-gray-500 mt-2">Critical activities are identified by the existing scheduling engine; delays may affect the programme finish date.</p></section>
        <section className="border rounded p-3"><h2 className="font-medium mb-2">Upcoming deadlines</h2>{upcoming.length===0?<p className="text-sm text-gray-600">No activities due in the next 14 days.</p>:<ul className="text-sm space-y-1">{upcoming.slice(0,10).map((a:any)=><li key={a.activityId||a.stableActivityId} className="border-b py-1"><b>{a.name}</b> — finish {String(a.plannedFinishDate||a.finishDate||"").slice(0,10)}</li>)}</ul>}<p className="text-xs text-gray-500 mt-2">Upcoming deadlines are based on planned finish dates and current progress status.</p></section>
      </div>
      {Array.isArray(activities) && activities.length>0 ? <section className="border rounded p-3 overflow-x-auto"><h2 className="font-medium mb-2">Activity progress (planned vs actual)</h2><table className="w-full text-xs"><thead><tr className="border-b text-left"><th className="p-1">Activity</th><th className="p-1">Responsible</th><th className="p-1">Status</th><th className="p-1">%</th><th className="p-1">Planned finish</th><th className="p-1">Actual finish</th><th className="p-1">Variance (days)</th></tr></thead><tbody>{activities.map((a:any)=><tr key={a.activityId||a.stableActivityId} className={`border-b ${a.overdue?"bg-red-50":""}`}><td className="p-1">{a.name}{a.isCritical?" (critical)":""}</td><td className="p-1">{a.responsibleLabel||"—"}</td><td className="p-1">{String(a.status||"NOT_STARTED").replace("_"," ")}</td><td className="p-1">{a.percentComplete??0}</td><td className="p-1">{String(a.plannedFinishDate||a.finishDate||"—").slice(0,10)}</td><td className="p-1">{a.actualFinishDate?String(a.actualFinishDate).slice(0,10):"—"}</td><td className="p-1">{a.finishVarianceCalendarDays ?? "—"}</td></tr>)}</tbody></table></section> : null}
    </div>
  );
}
