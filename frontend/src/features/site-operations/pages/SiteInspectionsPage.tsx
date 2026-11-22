import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";

export function SiteInspectionsPage() {
  const { projectId } = useParams();
  const [rows,setRows]=useState<any[]>([]); const [error,setError]=useState<string|null>(null);
  const [pending,setPending]=useState<AttachedLink[]>([]);
  const [form,setForm]=useState<any>({ inspectionDate:new Date().toISOString().slice(0,10), inspectionType:"General", location:"", observations:"", outcome:"PENDING", visibility:"INTERNAL" });
  const load=async()=>{ if(!projectId) return; try{ setRows((await siteOpsApi.listInspections(projectId)).data.inspections||[]);}catch(e:any){setError(String(e?.message||e));}};
  useEffect(()=>{void load();},[projectId]);
  const create=async()=>{ if(!projectId) return; try{ await siteOpsApi.createInspection(projectId, { ...form, evidenceLinks: pending }); setPending([]); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const addAction=async(id:string)=>{ const description=prompt("Corrective action description"); if(!description) return; try{ await siteOpsApi.addCorrective(id,{description}); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const setActionStatus=async(id:string,status:string)=>{ try{ await siteOpsApi.updateCorrective(id,{status}); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const attach=async(id:string,links:AttachedLink[])=>{ try{ await siteOpsApi.addInspectionEvidence(id,links as any); await load(); }catch(e:any){setError(String(e?.message||e));}};
  return <div className="space-y-4"><PageHeader title="Site Inspections & Quality Control" description="Practical inspection records and corrective actions (not formal external certification). Attach photos/documents via existing evidence storage." />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card><h3 className="font-semibold mb-2">Create inspection</h3><div className="grid md:grid-cols-3 gap-2 text-sm">
      <input type="date" className="border rounded px-2 py-1" value={form.inspectionDate} onChange={e=>setForm({...form,inspectionDate:e.target.value})}/>
      <input className="border rounded px-2 py-1" placeholder="Inspection type" value={form.inspectionType} onChange={e=>setForm({...form,inspectionType:e.target.value})}/>
      <input className="border rounded px-2 py-1" placeholder="Location/area" value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/>
      <textarea className="border rounded px-2 py-1 md:col-span-3" placeholder="Checklist/observations" value={form.observations} onChange={e=>setForm({...form,observations:e.target.value})}/>
      <select className="border rounded px-2 py-1" value={form.outcome} onChange={e=>setForm({...form,outcome:e.target.value})}>{["PENDING","PASS","FAIL","CONDITIONAL"].map(o=><option key={o}>{o}</option>)}</select>
      <select className="border rounded px-2 py-1" value={form.visibility} onChange={e=>setForm({...form,visibility:e.target.value})}><option value="INTERNAL">INTERNAL</option><option value="SHARED_WITH_CLIENT">SHARED_WITH_CLIENT</option></select>
    </div>{projectId?<div className="mt-2"><EvidenceAttach projectId={projectId} label="Attach inspection evidence" onAttached={l=>setPending(p=>[...p,...l])}/>{pending.map(p=><EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName}/>)}</div>:null}<button className="mt-2 rounded bg-ms-primary px-2 py-1 text-white" onClick={create}>Create</button></Card>
    <Card><h3 className="font-semibold mb-2">Inspection history</h3>{rows.length?<ul className="space-y-2 text-sm">{rows.map((r:any)=><li key={r.id} className="border rounded p-2"><div className="font-medium">{r.inspectionType} — {new Date(r.inspectionDate).toLocaleDateString()} — {r.outcome} — {r.visibility}</div><div>{r.observations||r.location||""}</div><div>Evidence: {(r.EvidenceLinks||[]).map((e:any)=><EvidenceThumb key={e.id||e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName}/>)}</div>{projectId?<EvidenceAttach projectId={projectId} label="Add evidence" onAttached={l=>void attach(r.id,l)}/>:null}<div className="mt-1"><button className="underline mr-2" onClick={()=>addAction(r.id)}>Add corrective action</button></div><ul className="ml-4 list-disc">{(r.CorrectiveActions||[]).map((a:any)=><li key={a.id}>{a.description} — {a.status} <select value={a.status} onChange={e=>setActionStatus(a.id,e.target.value)} className="border rounded ml-1">{["OPEN","IN_PROGRESS","RESOLVED","VERIFIED","CLOSED"].map(s=><option key={s}>{s}</option>)}</select></li>)}</ul></li>)}</ul>:<p className="text-sm text-stone-600">No inspections.</p>}</Card>
  </div>;
}
