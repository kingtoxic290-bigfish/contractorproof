import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { reportingApi } from "../api/reportingApi";

function statusTone(s?: string|null){ if (s==="critical") return "text-rose-700"; if (s==="warning"||s==="unavailable") return "text-amber-700"; return "text-ms-primary"; }
function fmt(v:any){ if (v==null || v==="") return "—"; if (typeof v==="number") return v.toLocaleString(); if (typeof v==="boolean") return v?"Yes":"No"; return String(v); }
export function ProjectReportingPage(){
  const { projectId="" } = useParams();
  const [preset,setPreset]=useState("MONTHLY");
  const [start,setStart]=useState(""); const [end,setEnd]=useState("");
  const [report,setReport]=useState<any>(null); const [snapshots,setSnapshots]=useState<any[]>([]);
  const [loading,setLoading]=useState(true); const [error,setError]=useState<string|null>(null); const [busy,setBusy]=useState<string|null>(null);
  const q = useMemo(()=>{ const o:Record<string,string>={ preset }; if (start) o.start=start; if (end) o.end=end; return o; },[preset,start,end]);
  async function load(){ if(!projectId) return; setLoading(true); setError(null); try { const [r,s]=await Promise.all([reportingApi.projectPerformance(projectId,q), reportingApi.listSnapshots(projectId).catch(()=>({snapshots:[]}))]); setReport(r); setSnapshots(s?.snapshots||[]);} catch(e:any){ setError(e?.message||"Failed to load report"); } finally { setLoading(false);} }
  useEffect(()=>{ void load(); },[projectId]);
  async function run(key:string,fn:()=>Promise<any>){ setBusy(key); setError(null); try{ await fn(); await load(); } catch(e:any){ setError(e?.message||"Action failed"); } finally{ setBusy(null);} }
  return <div className="space-y-4 print:space-y-2">
    <PageHeader title="Project Performance Report" description="Authoritative report from persisted project records. Planned progress, reported physical progress, contractual changes, financial commitments and actual payments are distinct. Reported physical progress never implies contractual completion or payment approval." actions={<div className="flex gap-2"><Link className="text-sm underline" to={`/projects/${projectId}`}>Project</Link><button className="rounded border px-3 py-1 text-sm" onClick={()=>window.print()}>Print / export</button></div>} />
    <Card><div className="flex flex-wrap items-end gap-2 text-sm">
      <label>Period<select className="ml-2 rounded border p-2" value={preset} onChange={e=>setPreset(e.target.value)}><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="CUSTOM">Custom</option><option value="AS_OF">As of now</option></select></label>
      <label>Start<input className="ml-2 rounded border p-2" type="date" value={start} onChange={e=>setStart(e.target.value)} /></label>
      <label>End<input className="ml-2 rounded border p-2" type="date" value={end} onChange={e=>setEnd(e.target.value)} /></label>
      <button disabled={!!busy||loading} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={()=>void load()}>Refresh</button>
      <button disabled={!!busy} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>run('snap',()=>reportingApi.createSnapshot(projectId,{ scope: report?.audience==="CLIENT_PROJECT"?"CLIENT_PROGRESS":"PROJECT_PERFORMANCE", preset, start:start||undefined, end:end||undefined, title:`${report?.projectName||"Project"} report` }))}>Save snapshot</button>
      <button disabled={!!busy} className="rounded border px-3 py-2 disabled:opacity-50" onClick={()=>run('share',()=>reportingApi.createSnapshot(projectId,{ scope:"CLIENT_PROGRESS", preset, start:start||undefined, end:end||undefined, shareNow:true, title:`${report?.projectName||"Project"} client progress report` }))}>Save & share client-safe snapshot</button>
    </div></Card>
    {error?<Card><div className="text-sm text-rose-700">{error}</div></Card>:null}
    {loading||!report?<Card><div className="text-sm text-slate-500">Loading…</div></Card>:<>
      <Card><div className="font-medium">{report.projectName} <span className="text-xs text-slate-500">({report.lifecycleStatus}) · audience {report.audience}</span></div><div className="mt-1 text-xs text-slate-500">Generated {new Date(report.generatedAt).toLocaleString()} · Period start {report.reportingPeriod?.start?new Date(report.reportingPeriod.start).toLocaleDateString():"—"} · end {report.reportingPeriod?.end?new Date(report.reportingPeriod.end).toLocaleDateString():"—"}</div><ul className="mt-2 list-disc pl-5 text-xs text-slate-600 space-y-1">{(report.disclaimers||[]).map((d:string,i:number)=><li key={i}>{d}</li>)}</ul></Card>
      {(report.sections||[]).map((s:any)=><Card key={s.key}><div className="flex items-center justify-between gap-2"><div className="font-medium">{s.title}</div><div className="flex gap-2 text-xs">{(s.sourceRefs||[]).slice(0,2).map((r:any)=>r.path?<Link key={r.type+r.path} className="underline" to={r.path}>{r.label||r.type}</Link>:<span key={r.type}>{r.label||r.type}</span>)}</div></div>{s.summary?<div className="mt-1 text-xs text-slate-600">{s.summary}</div>:null}{s.unavailableReason?<div className="mt-2 text-sm text-amber-700">{s.unavailableReason}</div>:null}
        {(s.indicators||[]).length?<div className="mt-3 grid gap-2 md:grid-cols-2 xl:grid-cols-4">{s.indicators.map((i:any)=><div key={i.key} className="rounded border p-2"><div className="text-xs text-slate-500">{i.label}</div><div className={`text-lg font-semibold ${statusTone(i.status)}`}>{fmt(i.value)}{i.unit?` ${i.unit}`:""}</div><div className="text-[11px] text-slate-500">{i.meaning}</div><div className="text-[11px] text-slate-400">Source: {i.source}</div>{i.notes?<div className="text-[11px] text-amber-700">{i.notes}</div>:null}</div>)}</div>:null}
        {(s.items||[]).length?<div className="mt-3 overflow-x-auto"><table className="w-full text-xs"><thead><tr className="border-b text-left text-slate-500"><th className="p-1">Type</th><th className="p-1">Detail</th><th className="p-1">Status</th><th className="p-1">Link</th></tr></thead><tbody>{s.items.slice(0,20).map((it:any,i:number)=><tr key={i} className="border-b align-top"><td className="p-1">{it.type||it.area||"—"}</td><td className="p-1">{it.title||it.name||it.reference||it.summary||it.detail||it.description||JSON.stringify(it).slice(0,120)}</td><td className="p-1">{it.status||it.urgency||it.percentComplete!=null?`${it.percentComplete}%`:"—"}</td><td className="p-1">{it.path||it.to?<Link className="underline" to={it.path||it.to}>Open</Link>:"—"}</td></tr>)}</tbody></table></div>:null}
      </Card>)}
      <Card><div className="font-medium">Report history / snapshots</div><div className="mt-1 text-xs text-slate-500">Snapshots are immutable records of values/source refs at generation time. They do not rewrite when source records later change.</div>
        <div className="mt-2 space-y-2">{snapshots.length===0?<div className="text-sm text-slate-500">No snapshots.</div>:snapshots.map((s:any)=><div key={s.id} className="rounded border p-2 text-sm flex flex-wrap items-center justify-between gap-2"><div><div className="font-medium">{s.title||s.scope} <span className="text-xs text-slate-500">v{s.version} · {s.status} · {s.visibility}</span></div><div className="text-xs text-slate-500">Created {new Date(s.createdAt).toLocaleString()} · period {s.periodStart?new Date(s.periodStart).toLocaleDateString():"—"}→{s.periodEnd?new Date(s.periodEnd).toLocaleDateString():"—"}</div></div><div className="flex gap-2 text-xs"><button className="rounded border px-2 py-1" onClick={()=>run(`view-${s.id}`, async()=>{ const r=await reportingApi.getSnapshot(projectId,s.id); setReport(r.snapshot?.calculated || r.snapshot); })}>View snapshot</button>{s.scope==="CLIENT_PROGRESS" && s.status!=="SHARED"?<button className="rounded border px-2 py-1" onClick={()=>run(`share-${s.id}`,()=>reportingApi.shareSnapshot(projectId,s.id))}>Share</button>:null}</div></div>)}</div>
      </Card>
    </>}
  </div>;
}
