import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { contractAdminApi, type ContractAdminVariation } from "../api/contractAdminApi";

const money = (minor?: number|null, currency="TZS") => minor == null ? "—" : `${currency} ${Number(minor).toLocaleString()}`;

export function ContractAdminVariationDetailPage() {
  const { projectId = "", id = "" } = useParams();
  const token = (useAuth() as any)?.token ?? (localStorage.getItem("token") || "");
  const [row, setRow] = useState<ContractAdminVariation|null>(null);
  const [error, setError] = useState<string|null>(null);
  useEffect(() => { if (!token) return; contractAdminApi.getVariation(id).then(setRow).catch((e:any)=>setError(e?.message||"Failed to load variation")); }, [token, id]);
  if (error) return <Card><div className="text-sm text-rose-700">{error}</div></Card>;
  if (!row) return <div className="text-sm text-slate-500">Loading…</div>;
  return (
    <div className="space-y-4">
      <PageHeader title={`${row.reference}: ${row.title}`} description={`Status ${row.status} · version ${row.version}. Original/claimed/assessed/approved amounts are preserved separately. Authorized approval records contractual impact history; no escrow release, payment approval, or payment milestone mutation occurs automatically.`} actions={<Link className="text-sm underline" to={`/projects/${projectId}/contract-admin`}>Back to contract admin</Link>} />
      <Card>
        <div className="grid gap-3 text-sm md:grid-cols-4">
          <div><div className="text-xs text-slate-500">Claimed</div><b>{money(row.claimedCostMinor,row.currency)}</b></div>
          <div><div className="text-xs text-slate-500">Assessed</div><b>{money(row.assessedCostMinor,row.currency)}</b></div>
          <div><div className="text-xs text-slate-500">Approved</div><b>{money(row.approvedCostMinor,row.currency)}</b></div>
          <div><div className="text-xs text-slate-500">Decision reason</div><div>{row.decisionReason || "—"}</div></div>
        </div>
        <div className="mt-3 text-sm"><div className="text-xs text-slate-500">Description</div><div className="whitespace-pre-wrap">{row.description}</div></div>
        {row.reason ? <div className="mt-2 text-sm"><div className="text-xs text-slate-500">Reason / contractual basis</div><div>{row.reason}</div></div> : null}
        {row.clarificationRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-800">Clarification requested: {row.clarificationRequest}</div> : null}
      </Card>
      <Card>
        <div className="font-medium">BOQ / cost impact items</div>
        {!row.Items?.length ? <div className="mt-2 text-sm text-slate-500">No itemized BOQ impact lines recorded.</div> : <div className="mt-2 overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left text-xs text-slate-500"><th className="pr-2">Type</th><th className="pr-2">Description</th><th className="pr-2">BOQ item</th><th className="pr-2">Qty/Unit</th><th className="pr-2">Rate</th><th>Amount</th></tr></thead><tbody>{row.Items.map(it=><tr key={it.id} className="border-t"><td className="py-1 pr-2">{it.itemType}</td><td className="pr-2">{it.description}</td><td className="pr-2 text-xs">{it.boqItemId||"—"}</td><td className="pr-2">{it.quantity||"—"} {it.unit||""}</td><td className="pr-2">{it.rateMinor==null?"—":money(it.rateMinor,row.currency)}</td><td>{money(it.amountMinor,row.currency)}</td></tr>)}</tbody></table></div>}
        {row.boqImpactSummary ? <div className="mt-2 text-sm text-slate-600">BOQ impact summary: {row.boqImpactSummary}</div> : null}
        {row.scheduleImpactSummary ? <div className="mt-1 text-sm text-slate-600">Schedule impact summary: {row.scheduleImpactSummary}</div> : null}
      </Card>
      <Card>
        <div className="font-medium">Contractual impact history</div>
        {!row.ContractualImpacts?.length ? <div className="mt-2 text-sm text-slate-500">No applied contractual amendments recorded.</div> : <div className="mt-2 space-y-2">{row.ContractualImpacts.map(a=><div key={a.id} className="rounded border p-2 text-sm"><div className="font-medium">{a.impactType} · {a.status}</div><div className="text-xs text-slate-500">{new Date(a.approvedAt).toLocaleString()}</div><div>Contract value before/after: {money(a.beforeContractValueMinor,row.currency)} → {money(a.afterContractValueMinor,row.currency)} (delta {money(a.approvedCostDeltaMinor,row.currency)})</div>{a.reason ? <div className="text-xs text-slate-600">Reason: {a.reason}</div> : null}</div>)}</div>}
        <div className="mt-2 text-xs text-slate-500">Controlled impact only on explicit authorized approval. Payment agreement value changes are versioned/history-preserving. No escrow release, payment approval, or payment milestone mutation.</div>
      </Card>
      <Card>
        <div className="font-medium">Evidence</div>
        {!row.EvidenceLinks?.length ? <div className="mt-2 text-sm text-slate-500">No evidence links.</div> : <ul className="mt-2 list-disc pl-5 text-sm">{row.EvidenceLinks.map(e=><li key={e.id}>{e.fileName || e.evidenceId || e.id}{e.caption?` — ${e.caption}`:""}</li>)}</ul>}
      </Card>
      <Card>
        <div className="font-medium">History / audit trail</div>
        {!row.History?.length ? <div className="mt-2 text-sm text-slate-500">No history.</div> : <div className="mt-2 space-y-2">{row.History.map(h=><div key={h.id} className="border-l-2 border-slate-200 pl-3 text-sm"><div><b>{h.action}</b> {h.fromStatus||"—"} → {h.toStatus||"—"} {h.version!=null?`(v${h.version})`:""}</div><div className="text-xs text-slate-500">{h.Actor?.fullName || "—"} · {new Date(h.createdAt).toLocaleString()}</div>{h.reason ? <div className="text-xs text-slate-600">{h.reason}</div> : null}</div>)}</div>}
      </Card>
    </div>
  );
}
