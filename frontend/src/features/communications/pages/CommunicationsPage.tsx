import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { commsApi } from "../api/communicationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../../site-operations/components/EvidenceAttach";

export function CommunicationsPage() {
  const { projectId } = useParams();
  const [rows,setRows]=useState<any[]>([]); const [loading,setLoading]=useState(true); const [error,setError]=useState<string|null>(null);
  const [filters,setFilters]=useState({ status:"", category:"", priority:"" });
  const [pending,setPending]=useState<AttachedLink[]>([]);
  const [form,setForm]=useState<any>({ subject:"", description:"", category:"RFI", priority:"MEDIUM", visibility:"SHARED", responsibleParty:"", dueDate:"", possibleVariation:false, possibleDelay:false, requiresAcknowledgement:false });
  const q = useMemo(()=>{ const p=new URLSearchParams(); Object.entries(filters).forEach(([k,v])=>v&&p.set(k,v)); const s=p.toString(); return s?`?${s}`:""; },[filters]);
  const load=async()=>{ if(!projectId) return; setLoading(true); setError(null); try{ setRows((await commsApi.list(projectId,q)).data.communications||[]);}catch(e:any){setError(String(e?.message||e));}finally{setLoading(false);} };
  useEffect(()=>{void load();},[projectId,q]);
  const create=async()=>{ if(!projectId||!form.subject.trim()) return; try{ await commsApi.create(projectId,{ ...form, dueDate: form.dueDate||null, evidenceLinks: pending }); setForm({...form,subject:"",description:"",dueDate:""}); setPending([]); await load(); }catch(e:any){setError(String(e?.message||e));}};
  return <div className="space-y-4">
    <PageHeader title="Project Communications & Decision Register" description="RFIs, clarifications, instructions and formal correspondence. Recording an instruction is not a contract/price/date/EOT/payment/escrow/variation approval." actions={<Link className="underline" to={`/projects/${projectId}`}>Project workspace</Link>} />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card><h3 className="font-semibold mb-2">Raise communication</h3><div className="grid md:grid-cols-3 gap-2 text-sm">
      <input className="border rounded px-2 py-1 md:col-span-2" placeholder="Subject" value={form.subject} onChange={e=>setForm({...form,subject:e.target.value})}/>
      <select className="border rounded px-2 py-1" value={form.category} onChange={e=>setForm({...form,category:e.target.value, requiresAcknowledgement: e.target.value==="INSTRUCTION"?true:form.requiresAcknowledgement})}>{["RFI","CLARIFICATION","INSTRUCTION","GENERAL","DECISION"].map(c=><option key={c}>{c}</option>)}</select>
      <textarea className="border rounded px-2 py-1 md:col-span-3" placeholder="Detailed description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
      <select className="border rounded px-2 py-1" value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{["LOW","MEDIUM","HIGH","CRITICAL"].map(p=><option key={p}>{p}</option>)}</select>
      <select className="border rounded px-2 py-1" value={form.visibility} onChange={e=>setForm({...form,visibility:e.target.value})}><option value="SHARED">SHARED</option><option value="INTERNAL">INTERNAL</option></select>
      <input type="date" className="border rounded px-2 py-1" value={form.dueDate} onChange={e=>setForm({...form,dueDate:e.target.value})}/>
      <input className="border rounded px-2 py-1" placeholder="Responsible party" value={form.responsibleParty} onChange={e=>setForm({...form,responsibleParty:e.target.value})}/>
      <label className="text-xs"><input type="checkbox" checked={form.possibleVariation} onChange={e=>setForm({...form,possibleVariation:e.target.checked})}/> Possible variation (flag/link only; no contract change)</label>
      <label className="text-xs"><input type="checkbox" checked={form.possibleDelay} onChange={e=>setForm({...form,possibleDelay:e.target.checked})}/> Possible delay (no EOT approval)</label>
      <label className="text-xs"><input type="checkbox" checked={form.requiresAcknowledgement || form.category==="INSTRUCTION"} onChange={e=>setForm({...form,requiresAcknowledgement:e.target.checked})}/> Requires acknowledgement</label>
    </div>{projectId?<div className="mt-2"><EvidenceAttach projectId={projectId} label="Attach supporting evidence" onAttached={l=>setPending(p=>[...p,...l])}/>{pending.map(p=><EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName}/>)}</div>:null}
    <button className="mt-2 rounded bg-ms-primary px-3 py-1 text-white" onClick={create}>Create draft</button></Card>
    <Card><div className="flex flex-wrap gap-2 mb-2 text-sm"><select className="border rounded px-2 py-1" value={filters.status} onChange={e=>setFilters({...filters,status:e.target.value})}><option value="">All statuses</option>{["DRAFT","SUBMITTED","AWAITING_RESPONSE","RESPONDED","ACKNOWLEDGED","CLOSED","REOPENED"].map(s=><option key={s}>{s}</option>)}</select>
      <select className="border rounded px-2 py-1" value={filters.category} onChange={e=>setFilters({...filters,category:e.target.value})}><option value="">All categories</option>{["RFI","CLARIFICATION","INSTRUCTION","GENERAL","DECISION"].map(s=><option key={s}>{s}</option>)}</select>
      <select className="border rounded px-2 py-1" value={filters.priority} onChange={e=>setFilters({...filters,priority:e.target.value})}><option value="">All priorities</option>{["LOW","MEDIUM","HIGH","CRITICAL"].map(s=><option key={s}>{s}</option>)}</select></div>
      {loading?<p className="text-sm">Loading…</p>: rows.length? <ul className="space-y-2 text-sm">{rows.map((r:any)=><li key={r.id} className="border rounded p-2"><div className="font-medium"><Link className="underline" to={`/projects/${projectId}/communications/${r.id}`}>{r.reference}</Link> — {r.subject}</div><div>{r.category} · {r.status} · {r.priority} · {r.visibility} {r.dueDate?`· Due ${new Date(r.dueDate).toLocaleDateString()}`:""}</div><div className="text-xs text-stone-600">Raised by {r.RaisedBy?.fullName||""} · Messages {r._count?.Messages ?? 0} · Evidence {r._count?.EvidenceLinks ?? 0} {r.possibleVariation?"· possible variation flagged":""} {r.possibleDelay?"· possible delay flagged":""}</div></li>)}</ul> : <p className="text-sm text-stone-600">No communications found.</p>}
    </Card>
  </div>;
}
