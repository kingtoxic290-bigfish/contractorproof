import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { EvidenceThumb } from "../components/EvidenceAttach";

export function SiteEvidenceLibraryPage() {
  const { projectId } = useParams();
  const [items,setItems]=useState<any[]>([]); const [q,setQ]=useState(""); const [type,setType]=useState(""); const [error,setError]=useState<string|null>(null);
  useEffect(()=>{ if(!projectId) return; siteOpsApi.evidenceLibrary(projectId).then(r=>setItems(r.data.items||[])).catch((e:any)=>setError(String(e?.message||e))); },[projectId]);
  const filtered = useMemo(()=>items.filter(i=> (!q || (i.fileName||"").toLowerCase().includes(q.toLowerCase()) || (i.uploadedBy?.fullName||"").toLowerCase().includes(q.toLowerCase())) && (!type || (i.usedIn||[]).some((u:any)=>u.type===type))),[items,q,type]);
  return <div className="space-y-4"><PageHeader title="Project Evidence Library" description="Project-scoped evidence and where it is used (authorization enforced)." />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card><div className="flex gap-2 text-sm mb-2"><input className="border rounded px-2 py-1" placeholder="Filter by file/uploader" value={q} onChange={e=>setQ(e.target.value)}/><select className="border rounded px-2 py-1" value={type} onChange={e=>setType(e.target.value)}><option value="">All usage types</option>{["DIARY","INSPECTION","ISSUE","PROGRESS"].map(t=><option key={t}>{t}</option>)}</select></div>
      {filtered.length? <ul className="space-y-2 text-sm">{filtered.map((i:any)=><li key={i.id} className="border rounded p-2"><div className="font-medium"><EvidenceThumb evidenceId={i.id} fileName={i.fileName}/> <span className="text-xs text-stone-600">{i.mimeType} · {new Date(i.createdAt).toLocaleString()} · {i.uploadedBy?.fullName||""}</span></div><div className="text-xs">Used in: {(i.usedIn||[]).length? (i.usedIn||[]).map((u:any)=>`${u.type}:${u.label||u.id}`).join(" | "):"Not attached to site records shown"}</div></li>)}</ul> : <p className="text-sm text-stone-600">No evidence records found (or none visible).</p>}
    </Card>
  </div>;
}
