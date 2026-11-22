import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { completionHandoverApi } from "../api/completionHandoverApi";

function tone(s:string){ if (["ACCEPTED","VERIFIED_CLOSED"].includes(s)) return "text-ms-primary"; if (["REJECTED","REOPENED","BLOCKER"].includes(s)) return "text-rose-700"; if (["CORRECTION_REQUESTED","WARNING","RECTIFIED"].includes(s)) return "text-amber-700"; return "text-slate-700"; }

export function CompletionHandoverPage() {
  const { projectId = "" } = useParams();
  useAuth();
  const [tab, setTab] = useState<"readiness"|"applications"|"handover"|"defects">("readiness");
  const [readiness, setReadiness] = useState<any>(null);
  const [apps, setApps] = useState<any[]>([]);
  const [items, setItems] = useState<any[]>([]);
  const [defects, setDefects] = useState<any[]>([]);
  const [error, setError] = useState<string|null>(null);
  const [busy, setBusy] = useState<string|null>(null);
  const [appForm, setAppForm] = useState({ type:"PRACTICAL_COMPLETION", proposedCompletionDate:"", completionStatement:"", outstandingWorkSummary:"" });
  const [handoverForm, setHandoverForm] = useState({ category:"AS_BUILT_DRAWINGS", title:"", description:"", responsibleLabel:"", required:true });
  const [defectForm, setDefectForm] = useState({ description:"", location:"", category:"", severity:"MEDIUM", responsibleLabel:"" });
  const canManage = useMemo(()=>true,[ ]); // backend enforces

  const load = useCallback(async ()=>{
    if (!projectId) return;
    setError(null);
    try {
      const [r,a,h,d] = await Promise.all([
        completionHandoverApi.readiness(projectId),
        completionHandoverApi.listApplications(projectId),
        completionHandoverApi.listHandover(projectId),
        completionHandoverApi.listDefects(projectId),
      ]);
      setReadiness((r as any)?.readiness ?? r);
      setApps((a as any)?.applications ?? (Array.isArray(a)?a:[]));
      setItems((h as any)?.items ?? (Array.isArray(h)?h:[]));
      setDefects((d as any)?.defects ?? (Array.isArray(d)?d:[]));
    } catch (e:any) { setError(e?.message || "Failed to load completion/handover"); }
  }, [projectId]);
  useEffect(()=>{ void load(); }, [load]);

  async function createApplication(e:React.FormEvent){ e.preventDefault(); setBusy("app"); setError(null); try { await completionHandoverApi.createApplication(projectId, { ...appForm, proposedCompletionDate: new Date(appForm.proposedCompletionDate).toISOString() }); setAppForm({ type:"PRACTICAL_COMPLETION", proposedCompletionDate:"", completionStatement:"", outstandingWorkSummary:"" }); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }
  async function appAction(id:string, action:any, body:any={}){ setBusy(`a:${id}:${action}`); setError(null); try { await completionHandoverApi.transitionApplication(id, action, body); await load(); } catch(e:any){ setError(e?.message||"Action failed"); } finally { setBusy(null);} }
  async function createHandover(e:React.FormEvent){ e.preventDefault(); setBusy("h"); setError(null); try { await completionHandoverApi.createHandover(projectId, handoverForm); setHandoverForm({ category:"AS_BUILT_DRAWINGS", title:"", description:"", responsibleLabel:"", required:true }); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }
  async function setHandoverStatus(row:any,status:string){ setBusy(`h:${row.id}`); setError(null); try { const reason = (status==="REJECTED")? (prompt("Reason (required):")||"") : undefined; if (status==="REJECTED" && !reason) return; await completionHandoverApi.updateHandover(row.id,{ status, reason }); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }
  async function createDefect(e:React.FormEvent){ e.preventDefault(); setBusy("d"); setError(null); try { await completionHandoverApi.createDefect(projectId, defectForm); setDefectForm({ description:"", location:"", category:"", severity:"MEDIUM", responsibleLabel:"" }); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }
  async function setDefectStatus(row:any,status:string){ setBusy(`d:${row.id}`); setError(null); try { let body:any={ status }; if (status==="RECTIFIED") body.rectificationNotes = prompt("Rectification notes (optional):")||undefined; if (["REOPENED","REJECTED"].includes(status)) { const reason=prompt("Reason (required):"); if(!reason) return; body.reason=reason; } await completionHandoverApi.updateDefect(row.id, body); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }

  const blockers = readiness?.blockers || []; const warnings = readiness?.warnings || [];
  return (
    <div className="space-y-4">
      <PageHeader title="Completion & Handover" description="Practical/final completion and defects closure are distinct explicit authorized decisions. Completion does not automatically release escrow, approve payments, change payment milestones, or close defects." actions={<Link className="text-sm underline" to={`/projects/${projectId}`}>Back to project</Link>} />
      {error ? <Card><div className="text-sm text-rose-700">{error}</div></Card> : null}
      <Card><div className="flex flex-wrap gap-2">{[["readiness","Readiness"],["applications","Applications"],["handover","Handover checklist"],["defects","Defects"]].map(([k,l])=><button key={k} className={`rounded-md px-3 py-2 text-sm ${tab===k?"bg-slate-900 text-white":"bg-slate-100"}`} onClick={()=>setTab(k as any)}>{l}</button>)}</div></Card>

      {tab==="readiness" ? <Card>
        <div className="font-medium">Completion readiness</div>
        <div className="mt-2 text-sm text-slate-600">{readiness?.summary?.note || "Readiness never auto-completes a project."}</div>
        <div className="mt-3 grid gap-3 md:grid-cols-4 text-sm">
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Blockers</div><div className="text-lg font-semibold text-rose-700">{readiness?.summary?.blockers ?? 0}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Warnings</div><div className="text-lg font-semibold text-amber-700">{readiness?.summary?.warnings ?? 0}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Handover required open</div><div className="text-lg font-semibold">{readiness?.handoverSummary?.requiredOpen ?? 0}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Open/rectified defects</div><div className="text-lg font-semibold">{readiness?.defectSummary?.open ?? 0}</div></div>
        </div>
        {readiness?.completionLinkedPayment ? <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"><b>Completion-linked payment exposure (informational only):</b> {readiness.completionLinkedPayment.note} {readiness.completionLinkedPayment.linkedMilestoneCandidates?.length ? `Candidates: ${readiness.completionLinkedPayment.linkedMilestoneCandidates.map((m:any)=>m.name).join(", ")}.` : ""}</div> : null}
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div><div className="font-medium text-rose-700">Blockers</div>{blockers.length===0?<div className="mt-1 text-sm text-slate-500">No blockers detected.</div>:<ul className="mt-1 space-y-2">{blockers.map((b:any,i:number)=><li key={i} className="rounded border border-rose-200 p-2 text-sm"><div className="font-medium">{b.title}</div><div className="text-xs text-slate-600">{b.area} · {b.detail}</div>{b.to?<Link className="text-xs underline" to={b.to}>Open</Link>:null}</li>)}</ul>}</div>
          <div><div className="font-medium text-amber-700">Warnings</div>{warnings.length===0?<div className="mt-1 text-sm text-slate-500">No warnings.</div>:<ul className="mt-1 space-y-2">{warnings.slice(0,40).map((b:any,i:number)=><li key={i} className="rounded border border-amber-200 p-2 text-sm"><div className="font-medium">{b.title}</div><div className="text-xs text-slate-600">{b.area} · {b.detail}</div>{b.to?<Link className="text-xs underline" to={b.to}>Open</Link>:null}</li>)}</ul>}</div>
        </div>
      </Card> : null}

      {tab==="applications" ? <>
        <Card><div className="font-medium">Create completion application (contractor/admin)</div>
          <form className="mt-3 grid gap-2 md:grid-cols-2" onSubmit={createApplication}>
            <select className="rounded border p-2 text-sm" value={appForm.type} onChange={e=>setAppForm(f=>({...f,type:e.target.value}))}><option value="PRACTICAL_COMPLETION">Practical completion</option><option value="FINAL_COMPLETION">Final completion</option></select>
            <input className="rounded border p-2 text-sm" type="date" value={appForm.proposedCompletionDate} onChange={e=>setAppForm(f=>({...f,proposedCompletionDate:e.target.value}))} required />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Completion statement" value={appForm.completionStatement} onChange={e=>setAppForm(f=>({...f,completionStatement:e.target.value}))} required />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Outstanding work list/summary" value={appForm.outstandingWorkSummary} onChange={e=>setAppForm(f=>({...f,outstandingWorkSummary:e.target.value}))} />
            <div className="md:col-span-2"><button disabled={busy==="app"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Create draft</button></div>
          </form>
        </Card>
        <Card><div className="font-medium">Applications</div>
          {apps.length===0 ? <div className="mt-2 text-sm text-slate-500">No completion applications.</div> : <div className="mt-2 space-y-3">{apps.map((a:any)=><div key={a.id} className="rounded border p-3"><div className="flex justify-between gap-2"><div><div className="font-medium">{a.reference} · {a.type}</div><div className="text-xs text-slate-500">Proposed {new Date(a.proposedCompletionDate).toLocaleDateString()} · v{a.version}</div></div><div className={`text-sm font-medium ${tone(a.status)}`}>{a.status}</div></div><div className="mt-1 text-sm">{a.completionStatement}</div>{a.outstandingWorkSummary ? <div className="mt-1 text-xs text-slate-600">Outstanding work: {a.outstandingWorkSummary}</div>:null}{a.correctionRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Correction requested: {a.correctionRequest}</div>:null}{a.decisionReason ? <div className="mt-1 text-xs text-slate-600">Decision: {a.decisionReason}</div>:null}
            {canManage ? <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {["DRAFT","CORRECTION_REQUESTED"].includes(a.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>appAction(a.id,"submit",{expectedVersion:a.version})}>Submit</button>:null}
              {a.status==="SUBMITTED"?<>
                <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const reason=prompt("Correction request (required):"); if(reason) appAction(a.id,"request-correction",{expectedVersion:a.version,reason});}}>Request correction</button>
                <button disabled={!!busy} className="rounded bg-ms-primary px-2 py-1 text-white" onClick={()=>{const reason=prompt("Acceptance reason (required):"); if(reason) appAction(a.id,"accept",{expectedVersion:a.version,reason});}}>Accept</button>
                <button disabled={!!busy} className="rounded border border-rose-200 px-2 py-1 text-rose-700" onClick={()=>{const reason=prompt("Rejection reason (required):"); if(reason) appAction(a.id,"reject",{expectedVersion:a.version,reason});}}>Reject</button>
              </>:null}
              {["DRAFT","SUBMITTED","CORRECTION_REQUESTED"].includes(a.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>appAction(a.id,"withdraw",{expectedVersion:a.version})}>Withdraw</button>:null}
            </div>:null}
            {a.History?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Decision/history ({a.History.length})</summary><div className="mt-1 space-y-1">{a.History.map((h:any)=><div key={h.id} className="border-l-2 pl-2 text-xs"><b>{h.action}</b> {h.fromStatus||"—"}→{h.toStatus||"—"} · {new Date(h.createdAt).toLocaleString()}{h.reason?` · ${h.reason}`:""}</div>)}</div></details>:null}
          </div>)}</div>}
        </Card>
      </> : null}

      {tab==="handover" ? <>
        <Card><div className="font-medium">Add handover item</div>
          <form className="mt-3 grid gap-2 md:grid-cols-2" onSubmit={createHandover}>
            <select className="rounded border p-2 text-sm" value={handoverForm.category} onChange={e=>setHandoverForm(f=>({...f,category:e.target.value}))}>{[["AS_BUILT_DRAWINGS","As-built drawings/records"],["O_AND_M_MANUALS","O&M manuals"],["WARRANTIES_CERTIFICATES","Warranties/certificates"],["EQUIPMENT_ASSET_SCHEDULE","Equipment/asset schedules"],["KEYS_ACCESS_DEVICES","Keys/access devices"],["TRAINING_DEMONSTRATION","Training/demonstrations"],["OUTSTANDING_WORK","Outstanding work/agreed actions"],["OTHER","Other"]].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
            <input className="rounded border p-2 text-sm" placeholder="Responsible party" value={handoverForm.responsibleLabel} onChange={e=>setHandoverForm(f=>({...f,responsibleLabel:e.target.value}))} />
            <input className="rounded border p-2 text-sm md:col-span-2" placeholder="Title" value={handoverForm.title} onChange={e=>setHandoverForm(f=>({...f,title:e.target.value}))} required />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Description" value={handoverForm.description} onChange={e=>setHandoverForm(f=>({...f,description:e.target.value}))} />
            <label className="text-sm flex items-center gap-2"><input type="checkbox" checked={handoverForm.required} onChange={e=>setHandoverForm(f=>({...f,required:e.target.checked}))} /> Required item</label>
            <div className="md:col-span-2"><button disabled={busy==="h"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Add handover item</button></div>
          </form>
        </Card>
        <Card><div className="font-medium">Handover register</div>
          {items.length===0?<div className="mt-2 text-sm text-slate-500">No handover items.</div>:<div className="mt-2 space-y-2">{items.map((it:any)=><div key={it.id} className="rounded border p-3"><div className="flex justify-between gap-2"><div><div className="font-medium">{it.title}</div><div className="text-xs text-slate-500">{it.category} · {it.required?"Required":"Optional"} {it.responsibleLabel?`· ${it.responsibleLabel}`:""}</div></div><div className={`text-sm font-medium ${tone(it.status)}`}>{it.status}</div></div>{it.description?<div className="mt-1 text-sm">{it.description}</div>:null}{it.decisionReason?<div className="mt-1 text-xs text-slate-600">Decision: {it.decisionReason}</div>:null}<div className="mt-2 flex flex-wrap gap-2 text-xs">{["REQUIRED","REJECTED"].includes(it.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>setHandoverStatus(it,"SUBMITTED")}>Mark submitted</button>:null}{it.status==="SUBMITTED"?<><button disabled={!!busy} className="rounded border px-2 py-1 text-ms-primary" onClick={()=>setHandoverStatus(it,"ACCEPTED")}>Accept</button><button disabled={!!busy} className="rounded border px-2 py-1 text-rose-700" onClick={()=>setHandoverStatus(it,"REJECTED")}>Reject</button></>:null}{it.status!=="NOT_APPLICABLE"?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>setHandoverStatus(it,"NOT_APPLICABLE")}>N/A</button>:null}</div></div>)}</div>}
        </Card>
      </> : null}

      {tab==="defects" ? <>
        <Card><div className="font-medium">Report defect (formal handover defect; distinct from ordinary site issue)</div>
          <form className="mt-3 grid gap-2 md:grid-cols-2" onSubmit={createDefect}>
            <input className="rounded border p-2 text-sm" placeholder="Location" value={defectForm.location} onChange={e=>setDefectForm(f=>({...f,location:e.target.value}))} />
            <select className="rounded border p-2 text-sm" value={defectForm.severity} onChange={e=>setDefectForm(f=>({...f,severity:e.target.value}))}>{["LOW","MEDIUM","HIGH","CRITICAL"].map(s=><option key={s} value={s}>{s}</option>)}</select>
            <input className="rounded border p-2 text-sm" placeholder="Category" value={defectForm.category} onChange={e=>setDefectForm(f=>({...f,category:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Responsible party" value={defectForm.responsibleLabel} onChange={e=>setDefectForm(f=>({...f,responsibleLabel:e.target.value}))} />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Description" value={defectForm.description} onChange={e=>setDefectForm(f=>({...f,description:e.target.value}))} required />
            <div className="md:col-span-2"><button disabled={busy==="d"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Report defect</button></div>
          </form>
        </Card>
        <Card><div className="font-medium">Defects register</div>
          <div className="mt-1 text-xs text-slate-500">Defects do not silently alter contract value or payment entitlements. Practical completion does not automatically close defects. Rectification and client verification/closure are tracked separately with append-only history.</div>
          {defects.length===0?<div className="mt-2 text-sm text-slate-500">No defects.</div>:<div className="mt-2 space-y-2">{defects.map((d:any)=><div key={d.id} className="rounded border p-3"><div className="flex justify-between gap-2"><div><div className="font-medium">{d.reference} · {d.severity}</div><div className="text-xs text-slate-500">{d.category||"Defect"} {d.location?`· ${d.location}`:""} {d.responsibleLabel?`· ${d.responsibleLabel}`:""} {d.LinkedSiteIssue?`· linked site issue: ${d.LinkedSiteIssue.title}`:""}</div></div><div className={`text-sm font-medium ${tone(d.status)}`}>{d.status}</div></div><div className="mt-1 text-sm">{d.description}</div>{d.agreedRectificationDate?<div className="mt-1 text-xs text-slate-600">Agreed rectification: {new Date(d.agreedRectificationDate).toLocaleDateString()}</div>:null}{d.rectificationNotes?<div className="mt-1 text-xs text-slate-600">Rectification: {d.rectificationNotes}</div>:null}{d.reopenReason?<div className="mt-1 text-xs text-amber-700">Reopened: {d.reopenReason}</div>:null}
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {["OPEN","REOPENED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>setDefectStatus(d,"RECTIFIED")}>Mark rectified</button>:null}
              {d.status==="RECTIFIED"?<><button disabled={!!busy} className="rounded border px-2 py-1 text-ms-primary" onClick={()=>setDefectStatus(d,"VERIFIED_CLOSED")}>Verify/close</button><button disabled={!!busy} className="rounded border px-2 py-1 text-amber-700" onClick={()=>setDefectStatus(d,"REOPENED")}>Reopen</button></>:null}
              {["OPEN","RECTIFIED","REOPENED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1 text-rose-700" onClick={()=>setDefectStatus(d,"REJECTED")}>Reject</button>:null}
            </div>
            {d.History?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Status/decision history ({d.History.length})</summary><div className="mt-1 space-y-1">{d.History.map((h:any)=><div key={h.id} className="border-l-2 pl-2 text-xs"><b>{h.action}</b> {h.fromStatus||"—"}→{h.toStatus||"—"} · {new Date(h.createdAt).toLocaleString()}{h.reason?` · ${h.reason}`:""}</div>)}</div></details>:null}
          </div>)}</div>}
        </Card>
      </> : null}
    </div>
  );
}
