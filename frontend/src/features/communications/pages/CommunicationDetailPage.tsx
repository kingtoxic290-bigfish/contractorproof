import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { commsApi } from "../api/communicationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../../site-operations/components/EvidenceAttach";

export function CommunicationDetailPage() {
  const { projectId, id } = useParams();
  const [row,setRow]=useState<any>(null); const [text,setText]=useState(""); const [reason,setReason]=useState(""); const [error,setError]=useState<string|null>(null);
  const [pending,setPending]=useState<AttachedLink[]>([]);
  const load=async()=>{ if(!id) return; try{ setRow((await commsApi.get(id)).data.communication); setError(null);}catch(e:any){setError(String(e?.message||e));}};
  useEffect(()=>{void load();},[id]);
  const act=async(a:"submit"|"respond"|"acknowledge"|"close"|"reopen")=>{ if(!id) return; try{ await commsApi.act(id,a,{ body:text, reason, evidenceLinks: pending }); setText(""); setReason(""); setPending([]); await load(); }catch(e:any){setError(String(e?.message||e));}};
  if (error && !row) return <Card><p className="text-red-600">{error}</p><Link className="underline" to={`/projects/${projectId}/communications`}>Back</Link></Card>;
  if (!row) return <div>Loading communication…</div>;
  return <div className="space-y-4">
    <PageHeader title={`${row.reference}: ${row.subject}`} description={`${row.category} · ${row.status} · ${row.priority} · ${row.visibility}`} actions={<Link className="underline" to={`/projects/${projectId}/communications`}>Back to register</Link>} />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card><div className="text-sm space-y-1"><div><b>Description:</b> {row.description}</div><div><b>Responsible:</b> {row.responsibleParty||"—"} · <b>Due:</b> {row.dueDate?new Date(row.dueDate).toLocaleDateString():"—"}</div><div><b>Flags:</b> {row.possibleVariation?"Possible variation (no contract change applied). ":""}{row.possibleDelay?"Possible delay (no EOT approval). ":""}{row.requiresAcknowledgement?"Requires acknowledgement.":""}</div><div><b>Linked:</b> activity {row.stableActivityId||"—"} · issue {row.siteIssueId? <Link className="underline" to={`/projects/${projectId}/site-operations/issues`}>{row.siteIssueId}</Link> : "—"} · diary {row.siteDiaryId? <Link className="underline" to={`/projects/${projectId}/site-operations/diary`}>{row.siteDiaryId}</Link> : "—"} · programme {row.programmeId? <Link className="underline" to={`/projects/${projectId}/programme`}>open programme</Link> : "—"}</div><div className="text-amber-900 text-xs">Instructions/responses are recorded communications only; they do not approve variations, change contract price/dates, approve EOT, change payment milestones, or release escrow.</div></div></Card>
    <Card><h3 className="font-semibold mb-2">Response / action</h3>
      <textarea aria-label="Response or notes" className="border rounded px-2 py-1 w-full text-sm" placeholder="Response or notes (appended to history)" value={text} onChange={e=>setText(e.target.value)}/>
      <input aria-label="Reopen reason" className="border rounded px-2 py-1 w-full text-sm mt-1" placeholder="Reason (required for reopen)" value={reason} onChange={e=>setReason(e.target.value)}/>
      {projectId?<EvidenceAttach projectId={projectId} label="Attach evidence to this action" onAttached={l=>setPending(p=>[...p,...l])}/>:null}
      <div className="mt-1">{pending.map(p=><EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName}/>)}</div>
      <div className="flex flex-wrap gap-2 mt-2 text-sm">
        {row.status==="DRAFT"?<button className="underline" onClick={()=>act("submit")}>Submit</button>:null}
        {["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"].includes(row.status)?<button className="underline" onClick={()=>act("respond")}>Respond</button>:null}
        {row.requiresAcknowledgement && ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"].includes(row.status)?<button className="underline" onClick={()=>act("acknowledge")}>Acknowledge</button>:null}
        {row.status!=="CLOSED"?<button className="underline" onClick={()=>act("close")}>Close</button>:<button className="underline" onClick={()=>act("reopen")}>Reopen (reason required)</button>}
      </div>
    </Card>
    <Card><h3 className="font-semibold mb-2">Chronological correspondence</h3><ul className="space-y-2 text-sm">{(row.Messages||[]).map((m:any)=><li key={m.id} className="border rounded p-2"><div className="text-xs text-stone-600">{new Date(m.createdAt).toLocaleString()} · {m.messageType} · status {m.statusAfter||""}</div><div>{m.body}</div></li>)}</ul></Card>
    <Card><h3 className="font-semibold mb-2">Append-only history</h3><ul className="space-y-1 text-xs">{(row.History||[]).map((h:any)=><li key={h.id}>{new Date(h.createdAt).toLocaleString()} — {h.action} {h.fromStatus||""}→{h.toStatus||""} {h.reason?`(reason: ${h.reason})`:""} {h.details||""}</li>)}</ul></Card>
    <Card><h3 className="font-semibold mb-2">Evidence</h3><div>{(row.EvidenceLinks||[]).map((e:any)=><EvidenceThumb key={e.id||e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName||e.caption}/>) || "None"}</div></Card>
  </div>;
}
