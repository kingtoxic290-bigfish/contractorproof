import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { postHandoverApi } from "../api/postHandoverApi";

function fmt(d?: string|null){ return d?new Date(d).toLocaleDateString():"—"; }
export function ContractorPostHandoverPortfolioPage(){
  const [data,setData]=useState<any>(null); const [error,setError]=useState<string|null>(null);
  useEffect(()=>{ postHandoverApi.portfolio().then(setData).catch((e:any)=>setError(e?.message||"Failed to load portfolio")); },[]);
  return <div className="space-y-4">
    <PageHeader title="Post-Handover Portfolio" description="Cross-project view of DLP periods, open defect claims, and warranties for assigned contractor projects. Final completion/release decisions remain explicit and authorized." />
    {error?<Card><div className="text-sm text-rose-700">{error}</div></Card>:null}
    {!data?<Card><div className="text-sm text-slate-500">Loading…</div></Card>:<>
      <Card><div className="font-medium">Warranties</div><div className="mt-2 space-y-2">{(data.warranties||[]).length===0?<div className="text-sm text-slate-500">No warranties.</div>:(data.warranties||[]).map((w:any)=><div key={w.id} className="rounded border p-2 text-sm flex justify-between gap-2"><div><Link className="font-medium underline" to={`/projects/${w.projectId}/post-handover`}>{w.projectName||w.projectId}</Link> · {w.assetOrItem} · {w.warrantyProvider||w.supplier||"—"}</div><div className="text-xs text-slate-600">Expires {fmt(w.expiryDate)} {w.daysUntilExpiry!=null?`(${w.daysUntilExpiry}d)`:""}</div></div>)}</div></Card>
      <Card><div className="font-medium">Open defect claims / DLP items</div><div className="mt-2 space-y-2">{(data.defects||[]).length===0?<div className="text-sm text-slate-500">No open claims.</div>:(data.defects||[]).map((d:any)=><div key={d.id} className="rounded border p-2 text-sm flex justify-between gap-2"><div><Link className="font-medium underline" to={`/projects/${d.projectId}/post-handover`}>{d.projectName||d.projectId}</Link> · {d.reference} · {d.severity}</div><div className="text-xs text-slate-600">{d.status} · {d.claimType} · {d.liabilityDecision}</div></div>)}</div></Card>
      <Card><div className="font-medium">Defects liability periods</div><div className="mt-2 space-y-2">{(data.periods||[]).length===0?<div className="text-sm text-slate-500">No periods recorded.</div>:(data.periods||[]).map((p:any)=><div key={p.id} className="rounded border p-2 text-sm flex justify-between gap-2"><div><Link className="font-medium underline" to={`/projects/${p.projectId}/post-handover`}>{p.projectName||p.projectId}</Link></div><div className="text-xs text-slate-600">{p.status} · {fmt(p.startDate)} → {fmt(p.endDate)} {p.requiresConfirmation?"· requires confirmation":""}</div></div>)}</div></Card>
    </>}
  </div>;
}
