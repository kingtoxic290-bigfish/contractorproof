import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { reportingApi } from "../api/reportingApi";

function v(indicators:any[]|null|undefined,key:string){ const i=(indicators||[]).find((x:any)=>x.key===key); if(!i) return "—"; if(i.value==null||i.value==="") return i.status==="unavailable"?"Unavailable":"—"; return typeof i.value==="number"?i.value.toLocaleString():String(i.value); }
export function ContractorPortfolioReportingPage(){
  const [preset,setPreset]=useState("MONTHLY"); const [status,setStatus]=useState(""); const [data,setData]=useState<any>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState<string|null>(null);
  async function load(){ setLoading(true); setError(null); try { const q:Record<string,string>={preset}; if(status) q.status=status; setData(await reportingApi.portfolio(q)); } catch(e:any){ setError(e?.message||"Failed to load portfolio report"); } finally { setLoading(false);} }
  useEffect(()=>{ void load(); },[]);
  return <div className="space-y-4 print:space-y-2">
    <PageHeader title="Contractor Portfolio Reporting" description="Portfolio performance across authorized assigned projects only. Uses persisted records; contractor-private finance/workforce appear only in authorized contractor/admin views. Reported physical progress never implies contractual completion or payment approval." actions={<button className="rounded border px-3 py-1 text-sm" onClick={()=>window.print()}>Print / export</button>} />
    <Card><div className="flex flex-wrap items-end gap-2 text-sm"><label>Period<select className="ml-2 rounded border p-2" value={preset} onChange={e=>setPreset(e.target.value)}><option value="WEEKLY">Weekly</option><option value="MONTHLY">Monthly</option><option value="AS_OF">As of now</option></select></label><label>Status<input className="ml-2 rounded border p-2" placeholder="optional lifecycle status" value={status} onChange={e=>setStatus(e.target.value)} /></label><button className="rounded bg-slate-900 px-3 py-2 text-white" onClick={()=>void load()}>Apply</button></div></Card>
    {error?<Card><div className="text-sm text-rose-700">{error}</div></Card>:null}
    {loading||!data?<Card><div className="text-sm text-slate-500">Loading…</div></Card>:<>
      <Card><div className="text-sm text-slate-600">Generated {new Date(data.generatedAt).toLocaleString()} · Projects {data.totals?.projects ?? 0}</div><ul className="mt-2 list-disc pl-5 text-xs text-slate-600 space-y-1">{(data.disclaimers||[]).map((d:string,i:number)=><li key={i}>{d}</li>)}</ul></Card>
      <div className="grid gap-3">{(data.projects||[]).map((p:any)=><Card key={p.projectId}><div className="flex items-center justify-between gap-2"><div><div className="font-medium"><Link className="underline" to={`/projects/${p.projectId}/reports`}>{p.projectName}</Link></div><div className="text-xs text-slate-500">{p.lifecycleStatus}</div></div><div className="flex gap-2 text-xs"><Link className="rounded border px-2 py-1" to={`/projects/${p.projectId}`}>Workspace</Link><Link className="rounded border px-2 py-1" to={`/projects/${p.projectId}/reports`}>Full report</Link></div></div>
        <div className="mt-3 grid gap-2 md:grid-cols-3 xl:grid-cols-6 text-xs">
          <div className="rounded border p-2"><div className="text-slate-500">Reported progress</div><div className="font-semibold">{v(p.programme,'reported_physical_progress_avg')}%</div></div>
          <div className="rounded border p-2"><div className="text-slate-500">Overdue activities</div><div className="font-semibold">{v(p.programme,'overdue_activities')}</div></div>
          <div className="rounded border p-2"><div className="text-slate-500">Open site issues</div><div className="font-semibold">{v(p.site,'open_site_issues')}</div></div>
          <div className="rounded border p-2"><div className="text-slate-500">Delivery issues</div><div className="font-semibold">{v(p.procurement,'delivery_issues')}</div></div>
          <div className="rounded border p-2"><div className="text-slate-500">Action items</div><div className="font-semibold">{v(p.actions,'action_items')}</div></div>
          <div className="rounded border p-2"><div className="text-slate-500">Outstanding defects</div><div className="font-semibold">{v(p.completion,'outstanding_defects')}</div></div>
        </div>
        {p.finance?<div className="mt-2 text-xs text-slate-600">Contractor-private finance (minor units): budget {v(p.finance,'approved_budget_minor')}, actual {v(p.finance,'actual_expenses_minor')}, outstanding commitments {v(p.finance,'outstanding_commitments_minor')}, consumed/reserved {v(p.finance,'total_consumed_reserved_minor')}.</div>:<div className="mt-2 text-xs text-slate-500">Finance details not shown in this audience/context.</div>}
      </Card>)}</div>
    </>}
  </div>;
}
