import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { finalAccountApi } from "../api/finalAccountApi";

const money = (v:any,c="TZS") => Number.isInteger(v) ? `${c} ${Number(v).toLocaleString()}` : (v?.status || "Unavailable / requires reconciliation");
const tone = (s:string)=> (["AGREED"].includes(s)?"text-ms-primary": ["DISPUTED","REJECTED"].includes(s)?"text-rose-700": ["CLARIFICATION_REQUESTED","CORRECTION_REQUESTED","RESUBMITTED"].includes(s)?"text-amber-700":"text-slate-700");

export function FinalAccountPage() {
  const { projectId = "" } = useParams();
  const [computation, setComputation] = useState<any>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState<string|null>(null);
  const [busy, setBusy] = useState<string|null>(null);
  const [narrative, setNarrative] = useState("");

  const load = useCallback(async ()=>{
    if (!projectId) return; setError(null);
    try {
      const [c,l] = await Promise.all([finalAccountApi.compute(projectId), finalAccountApi.list(projectId)]);
      setComputation((c as any)?.computation ?? c);
      setRows(((l as any)?.finalAccounts ?? l) || []);
    } catch(e:any){ setError(e?.message||"Failed to load final account"); }
  },[projectId]);
  useEffect(()=>{ void load(); },[load]);

  async function createDraft(){ setBusy("create"); setError(null); try { await finalAccountApi.create(projectId, { contractorNarrative: narrative, refreshComputation:true }); setNarrative(""); await load(); } catch(e:any){ setError(e?.message||"Failed"); } finally { setBusy(null);} }
  async function act(row:any, action:any){ setBusy(`${row.id}:${action}`); setError(null); try {
    let body:any = { expectedVersion: row.version };
    if (action==="request-clarification"||action==="request-correction"||action==="reject"||action==="agree"||action==="dispute"||action==="withdraw") {
      const reason = prompt(`${action} reason${["request-clarification","request-correction","reject","agree","dispute"].includes(action)?" (required)":""}:`); if (["request-clarification","request-correction","reject","agree","dispute"].includes(action) && !reason) return; body.reason = reason || undefined;
    }
    if (action==="dispute") { const amt = prompt("Disputed amount (integer minor units, optional):"); if (amt) body.disputedAmountMinor = Number(amt); }
    if (action==="agree") { const amt = prompt("Agreed final amount (integer minor units, blank = proposed):", String(row.proposedFinalAmountMinor ?? "")); if (amt) body.agreedFinalAmountMinor = Number(amt); }
    await finalAccountApi.transition(row.id, action, body); await load();
  } catch(e:any){ setError(e?.message||"Action failed"); } finally { setBusy(null);} }

  const f = computation?.figures || {}; const b = computation?.breakdowns || {}; const ccy = computation?.currency || "TZS";
  return (
    <div className="space-y-4">
      <PageHeader title="Final Account" description="Auditable financial reconciliation and contractual recordkeeping. Agreement records reconciliation only and never releases escrow, executes payments, creates approvals/instructions, mutates milestones/payment-agreement values/variations, or auto-deducts costs. Contractor-private finance is excluded." actions={<Link className="text-sm underline" to={`/projects/${projectId}`}>Back to project</Link>} />
      {error ? <Card><div className="text-sm text-rose-700">{error}</div></Card> : null}
      <Card>
        <div className="font-medium">Financial reconciliation (authoritative sources)</div>
        <div className="mt-3 grid gap-3 md:grid-cols-4 text-sm">
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Original contract value</div><div className="font-semibold">{money(f.originalContractValueMinor?.value, ccy)}</div><div className="text-xs text-slate-500">{f.originalContractValueMinor?.note}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Approved variation impact</div><div className="font-semibold">{money(f.approvedVariationIncreasesOmissionsMinor?.value, ccy)}</div><div className="text-xs text-slate-500">{f.approvedVariationIncreasesOmissionsMinor?.source}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Revised/approved agreement value</div><div className="font-semibold">{money(f.revisedContractValueMinor?.value, ccy)}</div><div className="text-xs text-slate-500">v{f.approvedPaymentAgreementValueMinor?.version ?? "—"}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Remaining contractual balance</div><div className="font-semibold">{money(f.remainingContractualBalanceMinor?.value, ccy)}</div><div className="text-xs text-slate-500">Revised minus actually paid; no payment implied.</div></div>
        </div>
        <div className="mt-3 grid gap-3 md:grid-cols-4 text-sm">
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Requested</div><div className="font-semibold">{money(f.paymentRequests?.requestedMinor, ccy)}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Approved / instructed-held</div><div className="font-semibold">{money(f.paymentRequests?.approvedMinor, ccy)} / {money(f.paymentRequests?.instructedOrPendingMinor, ccy)}</div><div className="text-xs text-slate-500">Held/awaiting existing action ≠ paid.</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Actually paid/disbursed</div><div className="font-semibold text-ms-primary">{money(f.amountsActuallyPaidOrDisbursedMinor?.value, ccy)}</div></div>
          <div className="rounded border p-3"><div className="text-xs text-slate-500">Retention/deductions</div><div className="font-semibold">{money(f.retentionDeductionsAdjustmentsMinor?.value, ccy)}</div><div className="text-xs text-slate-500">Not auto-deducted; document explicitly.</div></div>
        </div>
        <div className="mt-3 text-xs text-slate-600">Escrow/funding context: {b.escrowFunding?.note} {Number.isInteger(b.escrowFunding?.confirmedDepositMinor)?`Confirmed ${money(b.escrowFunding.confirmedDepositMinor,ccy)}, reserved ${money(b.escrowFunding.reservedMinor,ccy)}, confirmed payment ledger ${money(b.escrowFunding.confirmedPaymentMinor,ccy)}.`:""}</div>
      </Card>
      <Card>
        <div className="font-medium">Completion/handover relationship and unresolved matters</div>
        <div className="mt-2 text-sm">Practical completion accepted: <b>{String(!!b.completionHandover?.practicalCompletionAccepted)}</b> · Final completion accepted: <b>{String(!!b.completionHandover?.finalCompletionAccepted)}</b> · Outstanding handover required: <b>{b.completionHandover?.outstandingHandoverRequired ?? 0}</b> · Open/rectified defects: <b>{b.completionHandover?.openOrRectifiedDefects ?? 0}</b>. Final-account agreement does not imply final completion.</div>
        {(computation?.unresolvedMatters||[]).length ? <ul className="mt-2 space-y-1 text-sm">{(computation.unresolvedMatters||[]).slice(0,30).map((u:any,i:number)=><li key={i} className="rounded border border-amber-200 bg-amber-50 p-2">{u.type}: <b>{u.ref}</b> ({u.status || u.severity || ""}) — disclosed unresolved matter/blocker by significance; not automatically preventing agreement unless contractually decided.</li>)}</ul> : <div className="mt-2 text-sm text-slate-500">No unresolved completion/contractual matters detected from available records.</div>}
      </Card>
      <Card>
        <div className="font-medium">Contractor preparation</div>
        <textarea className="mt-2 w-full rounded border p-2 text-sm" placeholder="Contractor narrative / explanation of outstanding balances, disputed items, unresolved matters" value={narrative} onChange={e=>setNarrative(e.target.value)} />
        <div className="mt-2"><button disabled={busy==="create"} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50" onClick={createDraft}>Create draft from authoritative computation</button></div>
      </Card>
      <Card>
        <div className="font-medium">Final-account records, submission snapshots, and decisions</div>
        {rows.length===0 ? <div className="mt-2 text-sm text-slate-500">No final-account records.</div> : <div className="mt-3 space-y-3">{rows.map(r=>(
          <div key={r.id} className="rounded border p-3">
            <div className="flex flex-wrap justify-between gap-2"><div><div className="font-medium">{r.reference} · v{r.version}</div><div className="text-xs text-slate-500">{new Date(r.updatedAt).toLocaleString()} · {r.currency}</div></div><div className={`text-sm font-medium ${tone(r.status)}`}>{r.status}</div></div>
            <div className="mt-2 grid gap-2 text-sm md:grid-cols-4"><div>Proposed: <b>{money(r.proposedFinalAmountMinor,r.currency)}</b></div><div>Agreed: <b>{money(r.agreedFinalAmountMinor,r.currency)}</b></div><div>Disputed: <b>{money(r.disputedAmountMinor,r.currency)}</b></div><div>Reconciliation diff: <b>{money(r.reconciliationDifferenceMinor,r.currency)}</b></div></div>
            {r.contractorNarrative ? <div className="mt-1 text-sm">{r.contractorNarrative}</div> : null}
            {r.clarificationRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-xs text-amber-800">Clarification/correction requested: {r.clarificationRequest}</div> : null}
            {r.clientDecisionReason ? <div className="mt-1 text-xs text-slate-600">Client decision: {r.clientDecisionReason}</div> : null}
            {r.submittedSnapshot ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Submitted snapshot (immutable record)</summary><pre className="mt-1 max-h-48 overflow-auto rounded bg-slate-50 p-2 text-[11px]">{JSON.stringify({ submittedAt:r.submittedSnapshot.submittedAt, action:r.submittedSnapshot.action, proposedFinalAmountMinor:r.submittedSnapshot.proposedFinalAmountMinor, itemCount:r.submittedSnapshot.items?.length, sourceCounts:r.submittedSnapshot.computation?.authoritativeSources }, null, 2)}</pre></details> : null}
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {["DRAFT","CLARIFICATION_REQUESTED","CORRECTION_REQUESTED"].includes(r.status) ? <><button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(r, r.status==="DRAFT"?"submit":"resubmit")}>{r.status==="DRAFT"?"Submit":"Resubmit"}</button><button disabled={!!busy} className="rounded border px-2 py-1" onClick={async()=>{setBusy(`u:${r.id}`); try{await finalAccountApi.update(r.id,{expectedVersion:r.version, refreshComputation:true, contractorNarrative:r.contractorNarrative||undefined}); await load();}catch(e:any){setError(e?.message||"Failed")}finally{setBusy(null)}}}>Refresh computation</button></> : null}
              {["SUBMITTED","RESUBMITTED"].includes(r.status) ? <><button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(r,"request-clarification")}>Request clarification</button><button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(r,"request-correction")}>Request correction</button><button disabled={!!busy} className="rounded border px-2 py-1 text-rose-700" onClick={()=>act(r,"dispute")}>Dispute</button><button disabled={!!busy} className="rounded border px-2 py-1 text-rose-700" onClick={()=>act(r,"reject")}>Reject</button><button disabled={!!busy} className="rounded bg-ms-primary px-2 py-1 text-white" onClick={()=>act(r,"agree")}>Agree (record only)</button></> : null}
              {!["AGREED","REJECTED","WITHDRAWN"].includes(r.status) ? <button disabled={!!busy} className="rounded border px-2 py-1" onClick={()=>act(r,"withdraw")}>Withdraw</button> : null}
            </div>
            {r.History?.length ? <details className="mt-2"><summary className="cursor-pointer text-xs text-slate-500">Decision/submission history ({r.History.length})</summary><div className="mt-1 space-y-1">{r.History.map((h:any)=><div key={h.id} className="border-l-2 pl-2 text-xs"><b>{h.action}</b> {h.fromStatus||"—"}→{h.toStatus||"—"} v{h.version??"—"} · {new Date(h.createdAt).toLocaleString()}{h.reason?` · ${h.reason}`:""}</div>)}</div></details> : null}
          </div>
        ))}</div>}
      </Card>
      <Card>
        <div className="font-medium">Source-linked breakdowns (read-only)</div>
        <div className="mt-2 text-sm">Milestones: {b.milestones?.length ?? 0} · Payment instructions: {b.paymentInstructions?.length ?? 0} · Approved variation records: {b.variations?.length ?? 0} · Applied contractual amendments: {b.appliedVariationAmendments?.length ?? 0} · Completion apps: {b.completionHandover?.applications?.length ?? 0}. Figures marked unavailable are not inferred.</div>
      </Card>
    </div>
  );
}
