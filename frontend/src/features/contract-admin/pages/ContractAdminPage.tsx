import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { contractAdminApi, type ContractAdminVariation, type EotApplication } from "../api/contractAdminApi";

const money = (minor?: number|null, currency="TZS") => minor == null ? "—" : `${currency} ${(minor/1).toLocaleString()}`;
const days = (n?: number|null) => n == null ? "—" : `${n} day(s)`;
const statusTone = (s: string) => (["APPROVED"].includes(s)?"text-ms-primary": ["REJECTED","WITHDRAWN","SUPERSEDED"].includes(s)?"text-rose-700": ["CLARIFICATION_REQUESTED"].includes(s)?"text-amber-700":"text-slate-700");

export function ContractAdminPage() {
  const { projectId = "" } = useParams();
  const { user } = useAuth() as any;
  const token = (useAuth() as any)?.token ?? (localStorage.getItem("token") || "");
  const [tab, setTab] = useState<"variations"|"eot">("variations");
  const [variations, setVariations] = useState<ContractAdminVariation[]>([]);
  const [eots, setEots] = useState<EotApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string|null>(null);
  const [busy, setBusy] = useState<string|null>(null);
  const [vForm, setVForm] = useState({ title:"", description:"", reason:"", claimedCostMinor:"", boqImpactSummary:"", scheduleImpactSummary:"" });
  const [eForm, setEForm] = useState({ title:"", delayEventDescription:"", contractualBasis:"", claimedDays:"", mitigationNotes:"", programmeImpactSummary:"" });
  const canAct = useMemo(()=> ["CONTRACTOR","ADMIN","CLIENT","CONSULTANT_ENGINEER","PROCUREMENT_OFFICER","AUDITOR"].includes(user?.role||""), [user?.role]);

  const load = useCallback(async ()=>{
    if (!token || !projectId) return;
    setLoading(true); setError(null);
    try {
      const [v,e] = await Promise.all([contractAdminApi.listVariations(projectId), contractAdminApi.listEot(projectId)]);
      setVariations(v||[]); setEots(e||[]);
    } catch (e:any) { setError(e?.message || "Failed to load contract administration"); }
    finally { setLoading(false); }
  }, [token, projectId]);
  useEffect(()=>{ void load(); }, [load]);

  async function createVariation(e: React.FormEvent) {
    e.preventDefault(); if (!token) return;
    setBusy("create-v"); setError(null);
    try {
      await contractAdminApi.createVariation(projectId, { ...vForm, claimedCostMinor: vForm.claimedCostMinor===""? null:Number(vForm.claimedCostMinor) });
      setVForm({ title:"", description:"", reason:"", claimedCostMinor:"", boqImpactSummary:"", scheduleImpactSummary:"" });
      await load();
    } catch (e:any) { setError(e?.message || "Failed to create variation"); } finally { setBusy(null); }
  }
  async function createEot(e: React.FormEvent) {
    e.preventDefault(); if (!token) return;
    setBusy("create-e"); setError(null);
    try {
      await contractAdminApi.createEot(projectId, { ...eForm, claimedDays: eForm.claimedDays===""? null:Number(eForm.claimedDays) });
      setEForm({ title:"", delayEventDescription:"", contractualBasis:"", claimedDays:"", mitigationNotes:"", programmeImpactSummary:"" });
      await load();
    } catch (e:any) { setError(e?.message || "Failed to create EOT"); } finally { setBusy(null); }
  }
  async function varAction(id:string, action:any, body:any={}) { setBusy(`v:${id}:${action}`); setError(null); try { await contractAdminApi.transitionVariation(id, action, body); await load(); } catch(e:any){ setError(e?.message||"Action failed"); } finally { setBusy(null); } }
  async function eotAction(id:string, action:any, body:any={}) { setBusy(`e:${id}:${action}`); setError(null); try { await contractAdminApi.transitionEot(id, action, body); await load(); } catch(e:any){ setError(e?.message||"Action failed"); } finally { setBusy(null); } }

  return (
    <div className="space-y-4">
      <PageHeader title="Contract Administration" description="Variations and extensions of time with backend-authoritative approvals, immutable history, and controlled contractual impact. No escrow release, payment approval, or payment milestone mutation is performed automatically." actions={<Link className="text-sm text-slate-700 underline" to={`/projects/${projectId}`}>Back to project</Link>} />
      {error ? <Card><div className="text-sm text-rose-700">{error}</div></Card> : null}
      <Card>
        <div className="flex gap-2">
          <button className={`rounded-md px-3 py-2 text-sm ${tab==="variations"?"bg-slate-900 text-white":"bg-slate-100"}`} onClick={()=>setTab("variations")}>Variations ({variations.length})</button>
          <button className={`rounded-md px-3 py-2 text-sm ${tab==="eot"?"bg-slate-900 text-white":"bg-slate-100"}`} onClick={()=>setTab("eot")}>Extensions of Time ({eots.length})</button>
        </div>
      </Card>

      {tab === "variations" ? <>
        {(user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <Card>
          <div className="font-medium">Create variation (draft)</div>
          <form className="mt-3 grid gap-2 md:grid-cols-2" onSubmit={createVariation}>
            <input className="rounded border p-2 text-sm md:col-span-2" placeholder="Title" value={vForm.title} onChange={e=>setVForm(f=>({...f,title:e.target.value}))} required />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Description" value={vForm.description} onChange={e=>setVForm(f=>({...f,description:e.target.value}))} required />
            <input className="rounded border p-2 text-sm" placeholder="Reason / contractual basis" value={vForm.reason} onChange={e=>setVForm(f=>({...f,reason:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Claimed amount (minor units)" value={vForm.claimedCostMinor} onChange={e=>setVForm(f=>({...f,claimedCostMinor:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="BOQ impact summary" value={vForm.boqImpactSummary} onChange={e=>setVForm(f=>({...f,boqImpactSummary:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Schedule impact summary" value={vForm.scheduleImpactSummary} onChange={e=>setVForm(f=>({...f,scheduleImpactSummary:e.target.value}))} />
            <div className="md:col-span-2"><button disabled={busy==="create-v"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Create draft</button></div>
          </form>
        </Card> : null}
        <Card>
          <div className="font-medium">Variation register</div>
          {loading ? <div className="mt-2 text-sm text-slate-500">Loading…</div> : variations.length===0 ? <div className="mt-2 text-sm text-slate-500">No contract variations yet.</div> : (
            <div className="mt-3 space-y-3">
              {variations.map(v => (
                <div key={v.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><Link className="font-medium text-slate-900 underline" to={`/projects/${projectId}/contract-admin/variations/${v.id}`}>{v.reference}: {v.title}</Link><div className="text-xs text-slate-500">v{v.version} · {new Date(v.updatedAt).toLocaleString()}</div></div>
                    <div className={`text-sm font-medium ${statusTone(v.status)}`}>{v.status}</div>
                  </div>
                  <div className="mt-1 text-sm text-slate-700">{v.description}</div>
                  <div className="mt-2 grid gap-2 text-xs text-slate-600 md:grid-cols-4">
                    <div>Claimed: <b>{money(v.claimedCostMinor,v.currency)}</b></div>
                    <div>Assessed: <b>{money(v.assessedCostMinor,v.currency)}</b></div>
                    <div>Approved: <b>{money(v.approvedCostMinor,v.currency)}</b></div>
                    <div>Items: <b>{v.Items?.length||0}</b></div>
                  </div>
                  {v.clarificationRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Clarification requested: {v.clarificationRequest}</div> : null}
                  {v.decisionReason ? <div className="mt-2 text-xs text-slate-600">Decision: {v.decisionReason}</div> : null}
                  {canAct ? <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {["DRAFT","CLARIFICATION_REQUESTED"].includes(v.status) && (user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>varAction(v.id,"submit",{expectedVersion:v.version})}>Submit</button> : null}
                    {v.status==="SUBMITTED" && ["ADMIN","CLIENT","CONSULTANT_ENGINEER","PROCUREMENT_OFFICER","AUDITOR"].includes(user?.role||"") ? <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>varAction(v.id,"review",{expectedVersion:v.version})}>Move to review</button> : null}
                    {["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(v.status) && ["ADMIN","CLIENT","CONSULTANT_ENGINEER","PROCUREMENT_OFFICER","AUDITOR"].includes(user?.role||"") ? <>
                      <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{ const reason=prompt("Clarification request (required):"); if(reason) varAction(v.id,"clarify",{expectedVersion:v.version,reason}); }}>Request clarification</button>
                      <button disabled={!!busy} className="rounded border border-rose-200 px-2 py-1 text-rose-700" onClick={()=>{ const reason=prompt("Rejection reason (required):"); if(reason) varAction(v.id,"reject",{expectedVersion:v.version,reason}); }}>Reject</button>
                      <button disabled={!!busy} className="rounded bg-ms-primary px-2 py-1 text-white" onClick={()=>{ const reason=prompt("Approval reason (required):"); if(!reason) return; const amount=prompt("Approved amount in minor units (blank = assessed/claimed):", String(v.assessedCostMinor ?? v.claimedCostMinor ?? "")); varAction(v.id,"approve",{expectedVersion:v.version,reason,approvedCostMinor: amount===""||amount==null? undefined:Number(amount), approvalIdempotencyKey:`ui:${v.id}:${v.version}:${Date.now()}`}); }}>Approve</button>
                    </> : null}
                    {["DRAFT","SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(v.status) && (user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <button disabled={!!busy} className="rounded border px-2 py-1 text-slate-600" onClick={()=>varAction(v.id,"withdraw",{expectedVersion:v.version})}>Withdraw</button> : null}
                  </div> : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </> : <>
        {(user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <Card>
          <div className="font-medium">Create extension of time application (draft)</div>
          <form className="mt-3 grid gap-2 md:grid-cols-2" onSubmit={createEot}>
            <input className="rounded border p-2 text-sm md:col-span-2" placeholder="Title" value={eForm.title} onChange={e=>setEForm(f=>({...f,title:e.target.value}))} required />
            <textarea className="rounded border p-2 text-sm md:col-span-2" placeholder="Delay event description" value={eForm.delayEventDescription} onChange={e=>setEForm(f=>({...f,delayEventDescription:e.target.value}))} required />
            <input className="rounded border p-2 text-sm" placeholder="Contractual basis" value={eForm.contractualBasis} onChange={e=>setEForm(f=>({...f,contractualBasis:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Claimed days" value={eForm.claimedDays} onChange={e=>setEForm(f=>({...f,claimedDays:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Mitigation notes" value={eForm.mitigationNotes} onChange={e=>setEForm(f=>({...f,mitigationNotes:e.target.value}))} />
            <input className="rounded border p-2 text-sm" placeholder="Programme impact summary" value={eForm.programmeImpactSummary} onChange={e=>setEForm(f=>({...f,programmeImpactSummary:e.target.value}))} />
            <div className="md:col-span-2"><button disabled={busy==="create-e"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Create draft</button></div>
          </form>
        </Card> : null}
        <Card>
          <div className="font-medium">EOT register</div>
          {loading ? <div className="mt-2 text-sm text-slate-500">Loading…</div> : eots.length===0 ? <div className="mt-2 text-sm text-slate-500">No EOT applications yet.</div> : (
            <div className="mt-3 space-y-3">
              {eots.map(v => (
                <div key={v.id} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div><Link className="font-medium text-slate-900 underline" to={`/projects/${projectId}/contract-admin/eot/${v.id}`}>{v.reference}: {v.title}</Link><div className="text-xs text-slate-500">v{v.version} · {new Date(v.updatedAt).toLocaleString()}</div></div>
                    <div className={`text-sm font-medium ${statusTone(v.status)}`}>{v.status}</div>
                  </div>
                  <div className="mt-1 text-sm text-slate-700">{v.delayEventDescription}</div>
                  <div className="mt-2 grid gap-2 text-xs text-slate-600 md:grid-cols-5">
                    <div>Claimed: <b>{days(v.claimedDays)}</b></div><div>Assessed: <b>{days(v.assessedDays)}</b></div><div>Approved: <b>{days(v.approvedDays)}</b></div>
                    <div>Original completion: <b>{v.originalCompletionDate ? new Date(v.originalCompletionDate).toLocaleDateString() : "—"}</b></div>
                    <div>Revised completion: <b>{v.revisedCompletionDate ? new Date(v.revisedCompletionDate).toLocaleDateString() : "—"}</b></div>
                  </div>
                  {v.LinkedVariation ? <div className="mt-1 text-xs text-slate-500">Linked variation: {v.LinkedVariation.reference} ({v.LinkedVariation.status})</div> : null}
                  {v.clarificationRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Clarification requested: {v.clarificationRequest}</div> : null}
                  {v.decisionReason ? <div className="mt-2 text-xs text-slate-600">Decision: {v.decisionReason}</div> : null}
                  {canAct ? <div className="mt-3 flex flex-wrap gap-2 text-xs">
                    {["DRAFT","CLARIFICATION_REQUESTED"].includes(v.status) && (user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>eotAction(v.id,"submit",{expectedVersion:v.version})}>Submit</button> : null}
                    {v.status==="SUBMITTED" && ["ADMIN","CLIENT","CONSULTANT_ENGINEER","PROCUREMENT_OFFICER","AUDITOR"].includes(user?.role||"") ? <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>eotAction(v.id,"review",{expectedVersion:v.version})}>Move to review</button> : null}
                    {["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(v.status) && ["ADMIN","CLIENT","CONSULTANT_ENGINEER","PROCUREMENT_OFFICER","AUDITOR"].includes(user?.role||"") ? <>
                      <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{ const reason=prompt("Clarification request (required):"); if(reason) eotAction(v.id,"clarify",{expectedVersion:v.version,reason}); }}>Request clarification</button>
                      <button disabled={!!busy} className="rounded border border-rose-200 px-2 py-1 text-rose-700" onClick={()=>{ const reason=prompt("Rejection reason (required):"); if(reason) eotAction(v.id,"reject",{expectedVersion:v.version,reason}); }}>Reject</button>
                      <button disabled={!!busy} className="rounded bg-ms-primary px-2 py-1 text-white" onClick={()=>{ const reason=prompt("Approval reason (required):"); if(!reason) return; const approved=prompt("Approved days (blank = assessed/claimed):", String(v.assessedDays ?? v.claimedDays ?? "")); eotAction(v.id,"approve",{expectedVersion:v.version,reason,approvedDays: approved===""||approved==null? undefined:Number(approved), approvalIdempotencyKey:`ui:${v.id}:${v.version}:${Date.now()}`}); }}>Approve</button>
                    </> : null}
                    {["DRAFT","SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"].includes(v.status) && (user?.role==="CONTRACTOR"||user?.role==="ADMIN") ? <button disabled={!!busy} className="rounded border px-2 py-1 text-slate-600" onClick={()=>eotAction(v.id,"withdraw",{expectedVersion:v.version})}>Withdraw</button> : null}
                  </div> : null}
                </div>
              ))}
            </div>
          )}
        </Card>
      </>}
    </div>
  );
}
