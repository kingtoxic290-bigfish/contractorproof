import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getCalendarEvents } from "../api/programmePlanningApi";

const startOfMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const daysInMonth = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth()+1, 0)).getUTCDate();
const iso = (d: Date) => d.toISOString().slice(0,10);

export default function ProjectCalendarPage() {
  const { projectId = "" } = useParams();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string|null>(null);
  const [cursor, setCursor] = useState(()=>new Date());
  const [mode, setMode] = useState<"month"|"week"|"list">("month");
  useEffect(()=>{ if(!projectId) return; getCalendarEvents(projectId).then(setData).catch((e)=>setError(String(e?.message||e))); },[projectId]);
  const events = data?.events || [];
  const byDay = useMemo(()=>{ const m: Record<string, any[]> = {}; for (const e of events) { for (const key of ["startDate","finishDate"]) { const d=e[key]; if(!d) continue; const k=String(d).slice(0,10); (m[k]=m[k]||[]).push({...e,_kind:key==="startDate"?"starts":"finishes"});} } return m; },[events]);
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">Loading calendar…</div>;
  const monthStart = startOfMonth(cursor);
  const count = daysInMonth(cursor);
  const today = iso(new Date());
  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2"><h1 className="text-xl font-semibold">Project calendar</h1><div className="flex gap-2 text-sm"><Link className="underline" to={`/projects/${projectId}/programme`}>Programme</Link><Link className="underline" to={`/projects/${projectId}/planning`}>Planning summary</Link></div></div>
      <div className="flex flex-wrap gap-2 items-center text-sm">
        {(["month","week","list"] as const).map(m=><button key={m} className={`border rounded px-2 py-1 ${mode===m?"bg-blue-600 text-white":""}`} onClick={()=>setMode(m)}>{m}</button>)}
        <button className="border rounded px-2 py-1" onClick={()=>setCursor(new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()-1,1)))}>Prev</button>
        <span className="font-medium">{cursor.toLocaleString(undefined,{month:"long",year:"numeric"})}</span>
        <button className="border rounded px-2 py-1" onClick={()=>setCursor(new Date(Date.UTC(cursor.getUTCFullYear(),cursor.getUTCMonth()+1,1)))}>Next</button>
        <span className="text-gray-600">Working days/holidays/exceptions come from the programme calendar.</span>
      </div>
      {mode==="list" ? (
        <div className="border rounded p-3 overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-1">Activity</th><th className="p-1">Starts</th><th className="p-1">Finishes</th><th className="p-1">Type</th></tr></thead><tbody>{events.map((e:any)=><tr key={e.activityId} className="border-b"><td className="p-1">{e.name}</td><td className="p-1">{String(e.startDate||"").slice(0,10)||"—"}</td><td className="p-1">{String(e.finishDate||"").slice(0,10)||"—"}</td><td className="p-1">{e.isMilestone?"Milestone":"Activity"}{e.isCritical?" · critical":""}</td></tr>)}</tbody></table></div>
      ) : (
        <div className="grid grid-cols-7 gap-1 text-xs">
          {Array.from({length:count}, (_,i)=>{ const d=new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth(),i+1)); const k=iso(d); const dayEvents=byDay[k]||[]; return <div key={k} className={`min-h-[90px] border rounded p-1 ${k===today?"border-blue-500":""}`}><div className="font-medium">{i+1}</div>{dayEvents.slice(0,3).map((e:any,idx:number)=><div key={idx} className={`truncate ${e.isMilestone?"text-purple-700":"text-blue-700"}`}>{e._kind}: {e.name}</div>)}{dayEvents.length>3?<div className="text-gray-500">+{dayEvents.length-3} more</div>:null}</div>; })}
        </div>
      )}
      {events.length===0 ? <div className="text-sm text-gray-600">No scheduled activities found. Set a programme start date and calculate the schedule in Programme & Gantt.</div> : null}
    </div>
  );
}
