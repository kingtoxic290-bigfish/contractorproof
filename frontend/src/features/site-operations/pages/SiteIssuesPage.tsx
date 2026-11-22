import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";

export function SiteIssuesPage() {
  const { projectId } = useParams();
  const [rows,setRows]=useState<any[]>([]); const [filter,setFilter]=useState(""); const [error,setError]=useState<string|null>(null);
  const [pending,setPending]=useState<AttachedLink[]>([]);
  const [form,setForm]=useState<any>({ title:"", description:"", category:"GENERAL", priority:"MEDIUM", impactNotes:"", delayNotes:"", visibility:"INTERNAL" });
  const load=async()=>{ if(!projectId) return; try{ setRows((await siteOpsApi.listIssues(projectId, filter?`?status=${encodeURIComponent(filter)}`:"")).data.issues||[]);}catch(e:any){setError(String(e?.message||e));}};
  useEffect(()=>{void load();},[projectId, filter]);
  const create=async()=>{ if(!projectId||!form.title) return; try{ await siteOpsApi.createIssue(projectId, { ...form, evidenceLinks: pending }); setPending([]); setForm({...form,title:"",description:"",impactNotes:"",delayNotes:""}); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const setStatus=async(id:string,status:string)=>{ try{ await siteOpsApi.updateIssue(id,{status,historyNote:`Status set to ${status}`}); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const attach=async(id:string,links:AttachedLink[])=>{ try{ await siteOpsApi.addIssueEvidence(id,links as any); await load(); }catch(e:any){setError(String(e?.message||e));}};
  return <div className="space-y-4"><PageHeader title="Site Issues, Delays & Instructions" description="Project issue register. Attach evidence; logging a delay does not grant an EOT or alter contract dates." actions={projectId ? <Link className="underline text-sm" to={`/projects/${projectId}/communications`}>Communications</Link> : null} />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card><h3 className="font-semibold mb-2">Log issue / delay / instruction</h3><div className="grid md:grid-cols-2 gap-2 text-sm">
      <input className="border rounded px-2 py-1" placeholder="Title" value={form.title} onChange={e=>setForm({...form,title:e.target.value})}/>
      <input className="border rounded px-2 py-1" placeholder="Category" value={form.category} onChange={e=>setForm({...form,category:e.target.value})}/>
      <textarea className="border rounded px-2 py-1 md:col-span-2" placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})}/>
      <select className="border rounded px-2 py-1" value={form.priority} onChange={e=>setForm({...form,priority:e.target.value})}>{["LOW","MEDIUM","HIGH","CRITICAL"].map(p=><option key={p}>{p}</option>)}</select>
      <select className="border rounded px-2 py-1" value={form.visibility} onChange={e=>setForm({...form,visibility:e.target.value})}><option value="INTERNAL">INTERNAL (private)</option><option value="SHARED_WITH_CLIENT">SHARED_WITH_CLIENT</option></select>
      <textarea className="border rounded px-2 py-1" placeholder="Impact notes" value={form.impactNotes} onChange={e=>setForm({...form,impactNotes:e.target.value})}/>
      <textarea className="border rounded px-2 py-1" placeholder="Delay notes (no contractual EOT)" value={form.delayNotes} onChange={e=>setForm({...form,delayNotes:e.target.value})}/>
    </div>{projectId?<div className="mt-2"><EvidenceAttach projectId={projectId} label="Attach issue evidence" onAttached={l=>setPending(p=>[...p,...l])}/>{pending.map(p=><EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName}/>)}</div>:null}<button className="mt-2 rounded bg-ms-primary px-3 py-1 text-white" onClick={create}>Create issue</button></Card>
    <Card><div className="flex items-center gap-2 mb-2"><h3 className="font-semibold">Issue register</h3><select className="border rounded px-2 py-1 text-sm" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All statuses</option>{["OPEN","IN_PROGRESS","BLOCKED","RESOLVED","CLOSED"].map(s=><option key={s}>{s}</option>)}</select></div>
      {rows.length?<ul className="space-y-2 text-sm">{rows.map((r:any)=><li key={r.id} className="border rounded p-2"><div className="font-medium">{r.title} — {r.status}/{r.priority} — {r.category}</div><div>{r.description}</div><div>Evidence: {(r.EvidenceLinks||[]).map((e:any)=><EvidenceThumb key={e.id||e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName}/>)}</div>{projectId?<EvidenceAttach projectId={projectId} label="Add evidence/resolution update" onAttached={l=>void attach(r.id,l)}/>:null}{r.delayNotes?<div className="text-amber-800">Delay notes: {r.delayNotes} (record only; not contractual EOT)</div>:null}<div className="mt-1">Status: <select className="border rounded" value={r.status} onChange={e=>setStatus(r.id,e.target.value)}>{["OPEN","IN_PROGRESS","BLOCKED","RESOLVED","CLOSED"].map(s=><option key={s}>{s}</option>)}</select> <span className="text-xs text-stone-600">Visibility: {r.visibility} · History: {(r.History||[]).length}</span> {projectId ? <Link className="ml-2 underline text-xs" to={`/projects/${projectId}/communications`}>Raise/track communication</Link> : null}</div></li>)}</ul>:<p className="text-sm text-stone-600">No issues.</p>}</Card>
  </div>;
}
