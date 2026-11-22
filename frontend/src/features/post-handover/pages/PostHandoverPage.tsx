import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { postHandoverApi } from "../api/postHandoverApi";

function fmt(d?: string | null) { return d ? new Date(d).toLocaleDateString() : "—"; }
function daysUntil(d?: string | null) { if (!d) return null; return Math.ceil((new Date(d).getTime() - Date.now()) / (24*60*60*1000)); }
function badge(s?: string | null) {
  const v = String(s || "");
  if (["VERIFIED_CLOSED","RESOLVED","COMPLETED","ACTIVE"].includes(v)) return "bg-ms-primary-soft text-ms-primary border-ms-primary-soft";
  if (["EXPIRED","DISPUTED","REOPENED","CRITICAL","REJECTED","REQUIRES_CONFIRMATION"].includes(v)) return "bg-rose-50 text-rose-700 border-rose-200";
  if (["EXPIRING","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","ACKNOWLEDGED","SCHEDULED","SUBMITTED","IN_PROGRESS","CLAIMED"].includes(v)) return "bg-amber-50 text-amber-700 border-amber-200";
  return "bg-slate-50 text-slate-700 border-slate-200";
}

export function PostHandoverPage() {
  const { projectId = "" } = useParams();
  const [tab, setTab] = useState<"overview"|"periods"|"claims"|"warranties"|"inspections"|"final">("overview");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dlpForm, setDlpForm] = useState({ title: "Defects Liability Period", sourceEvent: "PRACTICAL_COMPLETION_ACCEPTANCE", startDate: "", endDate: "", contractualSourceRef: "", reason: "" });
  const [wForm, setWForm] = useState({ assetOrItem: "", supplier: "", manufacturer: "", warrantyProvider: "", coverageDescription: "", startDate: "", expiryDate: "", certificateReference: "", claimContact: "" });
  const [iForm, setIForm] = useState({ title: "", description: "", requiredDate: "", contractualBasis: "", isContractualObligation: false, responsibleParty: "" });
  const [claimForm, setClaimForm] = useState({ description: "", location: "", severity: "MEDIUM", claimType: "CONTRACTOR_LIABILITY_CLAIM", liabilityPeriodId: "", handoverItemId: "", warrantyItemId: "", agreedResponseDate: "", agreedRectificationDate: "", responsibleLabel: "", visibility: "SHARED_WITH_CLIENT", evidenceIds: "" });

  const load = useCallback(async () => {
    if (!projectId) return; setLoading(true); setError(null);
    try { setData(await postHandoverApi.overview(projectId)); } catch (e: any) { setError(e?.message || "Failed to load post-handover data"); } finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => { void load(); }, [load]);

  async function act(key: string, fn: () => Promise<any>) { setBusy(key); setError(null); try { await fn(); await load(); } catch (e: any) { setError(e?.message || "Action failed"); } finally { setBusy(null); } }

  const overview = data || {}; const periods = overview.periods || []; const defects = overview.defects || []; const warranties = overview.warranties || []; const inspections = overview.inspections || []; const fc = overview.finalCompletionReadiness || {};

  const claimStats = useMemo(() => ({
    open: defects.filter((d: any) => !["VERIFIED_CLOSED","REJECTED"].includes(d.status)).length,
    resolved: defects.filter((d: any) => d.status === "VERIFIED_CLOSED").length,
    disputed: defects.filter((d: any) => d.status === "DISPUTED" || d.liabilityDecision === "DISPUTED").length,
  }), [defects]);

  return (
    <div className="space-y-4">
      <PageHeader title="DLP & Warranties" description="Post-handover defects liability, warranty, inspection, and final-completion readiness records. Final completion remains an explicit authorized decision and is never auto-granted." actions={<Link className="text-sm underline" to={`/projects/${projectId}`}>Back to project</Link>} />
      {error ? <Card><div className="text-sm text-rose-700">{error}</div></Card> : null}
      <Card><div className="flex flex-wrap gap-2">{[["overview","Overview"],["periods","Liability periods"],["claims","Defect claims"],["warranties","Warranties"],["inspections","Inspections"],["final","Final completion review"]].map(([k,l]) => <button key={k} className={`rounded-md px-3 py-2 text-sm ${tab===k?"bg-slate-900 text-white":"bg-slate-100"}`} onClick={() => setTab(k as any)}>{l}</button>)}</div></Card>
      {loading ? <Card><div className="text-sm text-slate-500">Loading…</div></Card> : null}

      {!loading && tab === "overview" ? <>
        <div className="grid gap-3 md:grid-cols-4">{[
          ["Open claims", claimStats.open, "text-slate-900"],["Resolved defects", claimStats.resolved, "text-ms-primary"],["Disputed", claimStats.disputed, "text-rose-700"],["Warranties expiring (60d)", warranties.filter((w:any)=>{const d=daysUntil(w.expiryDate); return d!=null&&d>=0&&d<=60;}).length, "text-amber-700"],
        ].map(([l,v,c]:any)=><Card key={l}><div className="text-xs text-slate-500">{l}</div><div className={`text-2xl font-semibold ${c}`}>{v}</div></Card>)}</div>
        <Card><div className="font-medium">Defects liability period</div>
          {periods.length===0 ? <div className="mt-2 text-sm text-slate-500">No defects liability period recorded. Dates are never inferred; create/confirm explicitly.</div> : periods.slice(0,1).map((p:any)=><div key={p.id} className="mt-2 rounded border p-3 text-sm"><div className="flex items-center justify-between gap-2"><div className="font-medium">{p.title}</div><span className={`rounded border px-2 py-0.5 text-xs ${badge(overview.effectivePeriodStatus || p.status)}`}>{overview.effectivePeriodStatus || p.status}</span></div><div className="mt-1 text-xs text-slate-600">Start: {fmt(p.startDate)} · End: {fmt(p.endDate)} · Source: {p.sourceEvent} {p.requiresConfirmation ? "· Requires contractual confirmation" : ""}</div>{p.confirmationNote ? <div className="mt-1 text-xs text-amber-700">{p.confirmationNote}</div> : null}{p.contractualSourceRef ? <div className="mt-1 text-xs text-slate-500">Contractual ref: {p.contractualSourceRef}</div> : null}</div>)}
        </Card>
      </> : null}

      {!loading && tab === "periods" ? <Card><div className="font-medium">Create/record defects liability period</div>
        <div className="mt-1 text-xs text-slate-500">No universal duration is assumed and dates are never inferred from programme completion. Missing dates require confirmation. Extensions/suspensions require explicit authorized contractual decision and reason.</div>
        <div className="mt-3 grid gap-2 md:grid-cols-2 text-sm">
          <input className="rounded border p-2" placeholder="Title" value={dlpForm.title} onChange={e=>setDlpForm(f=>({...f,title:e.target.value}))} />
          <select className="rounded border p-2" value={dlpForm.sourceEvent} onChange={e=>setDlpForm(f=>({...f,sourceEvent:e.target.value}))}>{["PRACTICAL_COMPLETION_ACCEPTANCE","FINAL_COMPLETION_ACCEPTANCE","CONTRACTUAL_DATE","OTHER_AUTHORIZED"].map(v=><option key={v}>{v}</option>)}</select>
          <input className="rounded border p-2" type="date" value={dlpForm.startDate} onChange={e=>setDlpForm(f=>({...f,startDate:e.target.value}))} />
          <input className="rounded border p-2" type="date" value={dlpForm.endDate} onChange={e=>setDlpForm(f=>({...f,endDate:e.target.value}))} />
          <input className="rounded border p-2 md:col-span-2" placeholder="Contractual source reference / document" value={dlpForm.contractualSourceRef} onChange={e=>setDlpForm(f=>({...f,contractualSourceRef:e.target.value}))} />
          <input className="rounded border p-2 md:col-span-2" placeholder="Reason / note" value={dlpForm.reason} onChange={e=>setDlpForm(f=>({...f,reason:e.target.value}))} />
          <div className="md:col-span-2"><button disabled={!!busy} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={()=>act("dlp-create", async()=>{ await postHandoverApi.createDlp(projectId, { ...dlpForm, startDate: dlpForm.startDate||undefined, endDate: dlpForm.endDate||undefined }); setDlpForm(f=>({...f,startDate:"",endDate:"",contractualSourceRef:"",reason:""})); })}>Record period</button></div>
        </div>
        <div className="mt-4 space-y-2">{periods.map((p:any)=><div key={p.id} className="rounded border p-3 text-sm"><div className="flex items-center justify-between"><div className="font-medium">{p.title}</div><span className={`rounded border px-2 py-0.5 text-xs ${badge(p.status)}`}>{p.status}</span></div><div className="text-xs text-slate-600 mt-1">{fmt(p.startDate)} → {fmt(p.endDate)} · {p.requiresConfirmation?"Requires confirmation":"Confirmed/recorded"}</div>{p.Amendments?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Amendment history ({p.Amendments.length})</summary><div className="mt-1 space-y-1">{p.Amendments.map((a:any)=><div key={a.id} className="border-l-2 pl-2 text-xs">{a.action} · {new Date(a.authorizedAt).toLocaleString()} · {a.reason||"—"} {a.contractualBasis?`· ${a.contractualBasis}`:""}</div>)}</div></details> : null}<div className="mt-2 flex gap-2 text-xs">{["ACTIVE","NOT_STARTED","REQUIRES_CONFIRMATION"].includes(p.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const reason=prompt("Reason (required):"); if(reason) act(`dlp-s:${p.id}`,()=>postHandoverApi.amendDlp(p.id,{action:"SUSPENDED",status:"SUSPENDED",reason}));}}>Suspend</button>:null}{p.status==="SUSPENDED"?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const reason=prompt("Reason (required):"); if(reason) act(`dlp-r:${p.id}`,()=>postHandoverApi.amendDlp(p.id,{action:"RESUMED",status:"ACTIVE",reason}));}}>Resume</button>:null}</div></div>)}</div>
      </Card> : null}

      {!loading && tab === "claims" ? <Card><div className="font-medium">Post-handover defect claims</div>
        <div className="mt-1 text-xs text-slate-500">Claims reuse the existing defects register/history. Acknowledgment, inspection, rectification, and client/admin verification are tracked separately. Outside-liability or routine maintenance outcomes are recorded explicitly and do not auto-change contract/payment.</div>
        <details className="mt-3 rounded border p-3"><summary className="cursor-pointer text-sm font-medium">Report post-handover defect claim</summary>
          <div className="mt-1 text-xs text-slate-500">Attach project evidence by evidence ID(s) (reuse existing evidence uploads/library). Do not duplicate photo/file storage. Claims do not auto-release retention/escrow or auto-decide legal liability.</div>
          <div className="mt-3 grid gap-2 md:grid-cols-2 text-sm">
            <select className="rounded border p-2" value={claimForm.claimType} onChange={e=>setClaimForm(f=>({...f,claimType:e.target.value}))}>{["CONTRACTOR_LIABILITY_CLAIM","MANUFACTURER_SUPPLIER_WARRANTY","ROUTINE_MAINTENANCE","OUTSIDE_CONTRACTUAL_LIABILITY","UNDETERMINED"].map(v=><option key={v}>{v}</option>)}</select>
            <select className="rounded border p-2" value={claimForm.severity} onChange={e=>setClaimForm(f=>({...f,severity:e.target.value}))}>{["LOW","MEDIUM","HIGH","CRITICAL"].map(v=><option key={v}>{v}</option>)}</select>
            <input className="rounded border p-2" placeholder="Location" value={claimForm.location} onChange={e=>setClaimForm(f=>({...f,location:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Responsible party label (optional)" value={claimForm.responsibleLabel} onChange={e=>setClaimForm(f=>({...f,responsibleLabel:e.target.value}))} />
            <select className="rounded border p-2" value={claimForm.liabilityPeriodId} onChange={e=>setClaimForm(f=>({...f,liabilityPeriodId:e.target.value}))}><option value="">Liability period (optional)</option>{periods.map((p:any)=><option key={p.id} value={p.id}>{p.title} · {p.status}</option>)}</select>
            <select className="rounded border p-2" value={claimForm.handoverItemId} onChange={e=>setClaimForm(f=>({...f,handoverItemId:e.target.value}))}><option value="">Handover item (optional)</option>{(overview.handoverItems||[]).map((h:any)=><option key={h.id} value={h.id}>{h.title || h.category || h.id}</option>)}</select>
            <select className="rounded border p-2" value={claimForm.warrantyItemId} onChange={e=>setClaimForm(f=>({...f,warrantyItemId:e.target.value}))}><option value="">Warranty item (optional)</option>{warranties.map((w:any)=><option key={w.id} value={w.id}>{w.assetOrItem} · {w.warrantyProvider||w.supplier||"provider"}</option>)}</select>
            <select className="rounded border p-2" value={claimForm.visibility} onChange={e=>setClaimForm(f=>({...f,visibility:e.target.value}))}>{["SHARED_WITH_CLIENT","INTERNAL"].map(v=><option key={v}>{v}</option>)}</select>
            <label className="text-xs text-slate-600">Agreed response date<input className="mt-1 w-full rounded border p-2" type="date" value={claimForm.agreedResponseDate} onChange={e=>setClaimForm(f=>({...f,agreedResponseDate:e.target.value}))} /></label>
            <label className="text-xs text-slate-600">Agreed rectification date<input className="mt-1 w-full rounded border p-2" type="date" value={claimForm.agreedRectificationDate} onChange={e=>setClaimForm(f=>({...f,agreedRectificationDate:e.target.value}))} /></label>
            <input className="rounded border p-2 md:col-span-2" placeholder="Evidence IDs, comma-separated (from project evidence library)" value={claimForm.evidenceIds} onChange={e=>setClaimForm(f=>({...f,evidenceIds:e.target.value}))} />
            <textarea className="rounded border p-2 md:col-span-2" rows={4} placeholder="Description (required)" value={claimForm.description} onChange={e=>setClaimForm(f=>({...f,description:e.target.value}))} />
            <div className="md:col-span-2 flex gap-2"><button disabled={!!busy || !claimForm.description.trim()} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={()=>act("claim-create", async()=>{
              const evidenceLinks = claimForm.evidenceIds.split(",").map(s=>s.trim()).filter(Boolean).map((evidenceId)=>({ evidenceId, kind: "REPORTED" }));
              await postHandoverApi.createDefect(projectId, { ...claimForm, liabilityPeriodId: claimForm.liabilityPeriodId||undefined, handoverItemId: claimForm.handoverItemId||undefined, warrantyItemId: claimForm.warrantyItemId||undefined, agreedResponseDate: claimForm.agreedResponseDate||undefined, agreedRectificationDate: claimForm.agreedRectificationDate||undefined, evidenceLinks });
              setClaimForm(f=>({...f,description:"",location:"",evidenceIds:"",agreedResponseDate:"",agreedRectificationDate:"",handoverItemId:"",warrantyItemId:""}));
            })}>Report claim</button><span className="self-center text-xs text-slate-500">Evidence ownership/project scope is validated server-side.</span></div>
          </div>
        </details>
        <div className="mt-3 space-y-2">{defects.length===0 ? <div className="text-sm text-slate-500">No defects/claims recorded.</div> : defects.map((d:any)=><div key={d.id} className="rounded border p-3 text-sm"><div className="flex items-start justify-between gap-2"><div><div className="font-medium">{d.reference} · {d.severity}</div><div className="text-xs text-slate-500">{d.location||"Location not specified"} · Claim: {d.claimType} · Liability: {d.liabilityDecision} {d.agreedResponseDate?`· Response by ${fmt(d.agreedResponseDate)}`:""} {d.agreedRectificationDate?`· Rectify by ${fmt(d.agreedRectificationDate)}`:""}</div></div><span className={`rounded border px-2 py-0.5 text-xs ${badge(d.status)}`}>{d.status}</span></div><div className="mt-1">{d.description}</div>{d.EvidenceLinks?.length ? <div className="mt-1 text-xs text-slate-500">Evidence links: {d.EvidenceLinks.map((e:any)=>e.evidenceId||e.fileName||"evidence").join(", ")}</div> : null}{d.inspectionFindings?<div className="mt-1 text-xs text-slate-600">Inspection: {d.inspectionFindings}</div>:null}{d.proposedRemedy?<div className="mt-1 text-xs text-slate-600">Proposed remedy: {d.proposedRemedy}</div>:null}{d.liabilityDecisionReason?<div className="mt-1 text-xs text-slate-600">Liability decision: {d.liabilityDecisionReason}</div>:null}<div className="mt-2 flex flex-wrap gap-2 text-xs">
          {d.status==="OPEN"?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(`d-a:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"ACKNOWLEDGED"}))}>Acknowledge</button>:null}
          {["OPEN","ACKNOWLEDGED","REOPENED","DISPUTED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const findings=prompt("Inspection findings (optional):")||undefined; const remedy=prompt("Proposed remedy (optional):")||undefined; act(`d-i:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"INSPECTED",inspectionFindings:findings,proposedRemedy:remedy}));}}>Record inspection</button>:null}
          {["INSPECTED","ACKNOWLEDGED","OPEN","REOPENED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(`d-u:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"UNDER_RECTIFICATION"}))}>Under rectification</button>:null}
          {["INSPECTED","UNDER_RECTIFICATION","ACKNOWLEDGED","OPEN","REOPENED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const notes=prompt("Rectification notes (optional):")||undefined; act(`d-r:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"RECTIFIED",rectificationNotes:notes}));}}>Mark rectified</button>:null}
          {d.status==="RECTIFIED"?<><button disabled={!!busy} className="rounded border px-2 py-1 text-ms-primary" onClick={()=>act(`d-v:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"VERIFIED_CLOSED"}))}>Verify/close</button><button disabled={!!busy} className="rounded border px-2 py-1 text-amber-700" onClick={()=>{const reason=prompt("Reopen reason (required):"); if(reason) act(`d-re:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"REOPENED",reason}));}}>Reopen</button></>:null}
          {!["VERIFIED_CLOSED","REJECTED"].includes(d.status)?<button disabled={!!busy} className="rounded border px-2 py-1 text-rose-700" onClick={()=>{const reason=prompt("Dispute reason (required):"); if(reason) act(`d-d:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{status:"DISPUTED",reason,liabilityDecision:"DISPUTED",liabilityDecisionReason:reason}));}}>Dispute</button>:null}
          <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const decision=prompt("Liability decision (CONTRACTOR_LIABLE, WARRANTY_PROVIDER_LIABLE, ROUTINE_MAINTENANCE, OUTSIDE_LIABILITY, DISPUTED):","CONTRACTOR_LIABLE"); if(!decision) return; const reason=prompt("Reason (recommended):")||undefined; act(`d-l:${d.id}`,()=>postHandoverApi.updateDefect(d.id,{liabilityDecision:decision,liabilityDecisionReason:reason,claimType: decision==="WARRANTY_PROVIDER_LIABLE"?"MANUFACTURER_SUPPLIER_WARRANTY": decision==="ROUTINE_MAINTENANCE"?"ROUTINE_MAINTENANCE": decision==="OUTSIDE_LIABILITY"?"OUTSIDE_CONTRACTUAL_LIABILITY":d.claimType }));}}>Set liability decision</button>
        </div>{d.History?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">History ({d.History.length})</summary><div className="mt-1 space-y-1">{d.History.map((h:any)=><div key={h.id} className="border-l-2 pl-2 text-xs">{h.action} · {h.fromStatus||"—"}→{h.toStatus||"—"} · {new Date(h.createdAt).toLocaleString()} {h.reason?`· ${h.reason}`:""}</div>)}</div></details>:null}</div>)}</div>
      </Card> : null}

      {!loading && tab === "warranties" ? <>
        <Card><div className="font-medium">Register warranty</div>
          <div className="mt-1 text-xs text-slate-500">Supplier/manufacturer/provider liability must remain distinct from contractor liability. Warranty expiry is informational unless contractually stated otherwise.</div>
          <div className="mt-3 grid gap-2 md:grid-cols-3 text-sm">
            <input className="rounded border p-2" placeholder="Asset/item" value={wForm.assetOrItem} onChange={e=>setWForm(f=>({...f,assetOrItem:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Supplier" value={wForm.supplier} onChange={e=>setWForm(f=>({...f,supplier:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Manufacturer" value={wForm.manufacturer} onChange={e=>setWForm(f=>({...f,manufacturer:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Warranty provider" value={wForm.warrantyProvider} onChange={e=>setWForm(f=>({...f,warrantyProvider:e.target.value}))} />
            <input className="rounded border p-2" type="date" value={wForm.startDate} onChange={e=>setWForm(f=>({...f,startDate:e.target.value}))} />
            <input className="rounded border p-2" type="date" value={wForm.expiryDate} onChange={e=>setWForm(f=>({...f,expiryDate:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Certificate/reference" value={wForm.certificateReference} onChange={e=>setWForm(f=>({...f,certificateReference:e.target.value}))} />
            <input className="rounded border p-2 md:col-span-2" placeholder="Claim contact" value={wForm.claimContact} onChange={e=>setWForm(f=>({...f,claimContact:e.target.value}))} />
            <textarea className="rounded border p-2 md:col-span-3" placeholder="Coverage / conditions summary" value={wForm.coverageDescription} onChange={e=>setWForm(f=>({...f,coverageDescription:e.target.value}))} />
            <div className="md:col-span-3"><button disabled={!!busy || !wForm.assetOrItem} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={()=>act("w-create", async()=>{ await postHandoverApi.createWarranty(projectId,{...wForm,startDate:wForm.startDate||undefined,expiryDate:wForm.expiryDate||undefined}); setWForm({assetOrItem:"",supplier:"",manufacturer:"",warrantyProvider:"",coverageDescription:"",startDate:"",expiryDate:"",certificateReference:"",claimContact:""}); })}>Add warranty</button></div>
          </div>
        </Card>
        <Card><div className="font-medium">Warranties register</div><div className="mt-3 space-y-2">{warranties.length===0?<div className="text-sm text-slate-500">No warranties recorded.</div>:warranties.map((w:any)=>{ const d=daysUntil(w.expiryDate); return <div key={w.id} className="rounded border p-3 text-sm"><div className="flex items-start justify-between gap-2"><div><div className="font-medium">{w.assetOrItem}</div><div className="text-xs text-slate-500">Supplier/provider: {w.warrantyProvider || w.supplier || w.manufacturer || "—"} · {fmt(w.startDate)} → {fmt(w.expiryDate)} {d!=null?`· ${d} day(s)`:""}</div></div><span className={`rounded border px-2 py-0.5 text-xs ${badge(d!=null&&d>=0&&d<=60?"EXPIRING":w.status)}`}>{d!=null&&d>=0&&d<=60?"EXPIRING":w.status}</span></div>{w.coverageDescription?<div className="mt-1 text-xs text-slate-600">{w.coverageDescription}</div>:null}{w.certificateReference?<div className="mt-1 text-xs text-slate-500">Ref/certificate: {w.certificateReference}</div>:null}<div className="mt-2 flex gap-2 text-xs"><button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const description=prompt("Warranty claim description (required):"); if(description) act(`wc:${w.id}`,()=>postHandoverApi.createWarrantyClaim(w.id,{description}));}}>Log warranty claim</button></div>{w.Claims?.length?<details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Warranty claims ({w.Claims.length})</summary><div className="mt-1 space-y-1">{w.Claims.map((c:any)=><div key={c.id} className="border-l-2 pl-2 text-xs flex items-center justify-between gap-2"><span>{c.reference} · {c.status} · {c.description}</span>{!["RESOLVED","CLOSED","REJECTED"].includes(c.status)?<button className="rounded border px-1.5 py-0.5" onClick={()=>{const status=prompt("Status (ACKNOWLEDGED, IN_PROGRESS, RESOLVED, REJECTED, CLOSED):","ACKNOWLEDGED"); if(status) act(`wcs:${c.id}`,()=>postHandoverApi.updateWarrantyClaim(c.id,{status,responseNotes:prompt("Response notes (optional):")||undefined}));}}>Update</button>:null}</div>)}</div></details>:null}</div>; })}</div></Card>
      </> : null}

      {!loading && tab === "inspections" ? <>
        <Card><div className="font-medium">Schedule post-handover inspection</div>
          <div className="mt-1 text-xs text-slate-500">Inspections are only contractual obligations when `contractualBasis` is explicit. Findings may create/link defects; inspections do not auto-change contract/payment/escrow.</div>
          <div className="mt-3 grid gap-2 md:grid-cols-2 text-sm">
            <input className="rounded border p-2 md:col-span-2" placeholder="Inspection title" value={iForm.title} onChange={e=>setIForm(f=>({...f,title:e.target.value}))} />
            <input className="rounded border p-2" type="date" value={iForm.requiredDate} onChange={e=>setIForm(f=>({...f,requiredDate:e.target.value}))} />
            <input className="rounded border p-2" placeholder="Responsible party" value={iForm.responsibleParty} onChange={e=>setIForm(f=>({...f,responsibleParty:e.target.value}))} />
            <input className="rounded border p-2 md:col-span-2" placeholder="Contractual basis (required for contractual obligation)" value={iForm.contractualBasis} onChange={e=>setIForm(f=>({...f,contractualBasis:e.target.value}))} />
            <textarea className="rounded border p-2 md:col-span-2" placeholder="Description / scope" value={iForm.description} onChange={e=>setIForm(f=>({...f,description:e.target.value}))} />
            <label className="text-sm flex items-center gap-2 md:col-span-2"><input type="checkbox" checked={iForm.isContractualObligation} onChange={e=>setIForm(f=>({...f,isContractualObligation:e.target.checked}))} /> Contractual obligation (only with explicit contractual basis)</label>
            <div className="md:col-span-2"><button disabled={!!busy||!iForm.title} className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={()=>act("i-create", async()=>{ await postHandoverApi.createInspection(projectId,{...iForm,requiredDate:iForm.requiredDate||undefined}); setIForm({title:"",description:"",requiredDate:"",contractualBasis:"",isContractualObligation:false,responsibleParty:""}); })}>Schedule inspection</button></div>
          </div>
        </Card>
        <Card><div className="font-medium">Inspections</div><div className="mt-3 space-y-2">{inspections.length===0?<div className="text-sm text-slate-500">No inspections scheduled.</div>:inspections.map((i:any)=><div key={i.id} className="rounded border p-3 text-sm"><div className="flex items-center justify-between gap-2"><div className="font-medium">{i.title}</div><span className={`rounded border px-2 py-0.5 text-xs ${badge(i.status)}`}>{i.status}</span></div><div className="text-xs text-slate-600 mt-1">Required: {fmt(i.requiredDate)} · {i.isContractualObligation?"Contractual obligation":"Advisory/scheduled"} {i.contractualBasis?`· ${i.contractualBasis}`:""}</div>{i.findings?<div className="mt-1 text-xs">Findings: {i.findings}</div>:null}<div className="mt-2 flex gap-2 text-xs">{i.status==="SCHEDULED"?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const findings=prompt("Findings (optional):")||undefined; act(`i-c:${i.id}`,()=>postHandoverApi.updateInspection(i.id,{status:"COMPLETED",findings,completedAt:new Date().toISOString()}));}}>Mark completed</button>:null}{i.status==="COMPLETED"?<button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>{const notes=prompt("Verification notes (optional):")||undefined; act(`i-v:${i.id}`,()=>postHandoverApi.updateInspection(i.id,{status:"VERIFIED",verificationNotes:notes}));}}>Verify</button>:null}</div></div>)}</div></Card>
      </> : null}

      {!loading && tab === "final" ? <Card><div className="font-medium">Final completion readiness review</div>
        <div className="mt-1 text-xs text-slate-500">{fc.note || "Final completion remains an explicit authorized decision. This screen provides evidence/blockers/warnings only."}</div>
        <div className="mt-3 grid gap-3 md:grid-cols-4 text-sm">
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Practical completion accepted</div><div className="font-semibold">{String(!!fc.practicalCompletionAccepted)}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Liability period status</div><div className="font-semibold">{fc.liabilityPeriodStatus || "—"}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Outstanding claims</div><div className="font-semibold">{fc.outstandingClaims ?? "—"}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Auto-grant final completion</div><div className="font-semibold text-rose-700">false</div></div>
        </div>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <div><div className="font-medium text-rose-700">Blockers / items requiring decision</div>{(fc.blockers||[]).length===0?<div className="mt-1 text-sm text-slate-500">No blockers from tracked DLP/warranty records. This is not final approval.</div>:<ul className="mt-1 space-y-2">{fc.blockers.map((b:any,i:number)=><li key={i} className="rounded border border-rose-200 p-2 text-sm"><div className="font-medium">{b.type}{b.reference?` · ${b.reference}`:""}</div><div className="text-xs text-slate-600">{b.message}</div></li>)}</ul>}</div>
          <div><div className="font-medium text-amber-700">Warnings</div>{(fc.warnings||[]).length===0?<div className="mt-1 text-sm text-slate-500">No warnings.</div>:<ul className="mt-1 space-y-2">{fc.warnings.map((w:any,i:number)=><li key={i} className="rounded border border-amber-200 p-2 text-sm"><div className="font-medium">{w.type}</div><div className="text-xs text-slate-600">{w.message}</div></li>)}</ul>}</div>
        </div>
      </Card> : null}
    </div>
  );
}
