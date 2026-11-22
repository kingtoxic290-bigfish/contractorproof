import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { contractAdminApi, type EotApplication } from "../api/contractAdminApi";

const days = (n?: number|null) => n == null ? "—" : `${n} day(s)`;
const dt = (v?: string|null) => v ? new Date(v).toLocaleDateString() : "—";

export function ContractAdminEotDetailPage() {
  const { projectId = "", id = "" } = useParams();
  const token = (useAuth() as any)?.token ?? (localStorage.getItem("token") || "");
  const [row, setRow] = useState<EotApplication|null>(null);
  const [error, setError] = useState<string|null>(null);
  useEffect(() => { if (!token) return; contractAdminApi.getEot(id).then(setRow).catch((e:any)=>setError(e?.message||"Failed to load EOT application")); }, [token, id]);
  if (error) return <Card><div className="text-sm text-rose-700">{error}</div></Card>;
  if (!row) return <div className="text-sm text-slate-500">Loading…</div>;
  return (
    <div className="space-y-4">
      <PageHeader title={`${row.reference}: ${row.title}`} description={`Status ${row.status} · version ${row.version}. Claimed, assessed, and approved days remain distinct. Authorized approval records contractual completion-date impact/history; no escrow release, payment approval, or payment milestone mutation occurs automatically.`} actions={<Link className="text-sm underline" to={`/projects/${projectId}/contract-admin`}>Back to contract admin</Link>} />
      <Card>
        <div className="grid gap-3 text-sm md:grid-cols-5">
          <div><div className="text-xs text-slate-500">Claimed</div><b>{days(row.claimedDays)}</b></div>
          <div><div className="text-xs text-slate-500">Assessed</div><b>{days(row.assessedDays)}</b></div>
          <div><div className="text-xs text-slate-500">Approved</div><b>{days(row.approvedDays)}</b></div>
          <div><div className="text-xs text-slate-500">Original completion</div><b>{dt(row.originalCompletionDate)}</b></div>
          <div><div className="text-xs text-slate-500">Revised completion</div><b>{dt(row.revisedCompletionDate)}</b></div>
        </div>
        <div className="mt-3 text-sm"><div className="text-xs text-slate-500">Delay event description</div><div className="whitespace-pre-wrap">{row.delayEventDescription}</div></div>
        {row.contractualBasis ? <div className="mt-2 text-sm"><div className="text-xs text-slate-500">Contractual basis</div><div>{row.contractualBasis}</div></div> : null}
        {row.mitigationNotes ? <div className="mt-2 text-sm"><div className="text-xs text-slate-500">Mitigation measures</div><div>{row.mitigationNotes}</div></div> : null}
        {row.programmeImpactSummary ? <div className="mt-2 text-sm"><div className="text-xs text-slate-500">Programme impact summary</div><div>{row.programmeImpactSummary}</div></div> : null}
        {row.LinkedVariation ? <div className="mt-2 text-sm"><div className="text-xs text-slate-500">Linked variation</div><Link className="underline" to={`/projects/${projectId}/contract-admin/variations/${row.LinkedVariation.id}`}>{row.LinkedVariation.reference}: {row.LinkedVariation.title} ({row.LinkedVariation.status})</Link></div> : null}
        {row.clarificationRequest ? <div className="mt-2 rounded bg-amber-50 p-2 text-sm text-amber-800">Clarification requested: {row.clarificationRequest}</div> : null}
        {row.decisionReason ? <div className="mt-2 text-sm text-slate-600">Decision: {row.decisionReason}</div> : null}
      </Card>
      <Card>
        <div className="font-medium">Contractual impact history</div>
        {!row.ContractualImpacts?.length ? <div className="mt-2 text-sm text-slate-500">No applied contractual amendments recorded.</div> : <div className="mt-2 space-y-2">{row.ContractualImpacts.map(a=><div key={a.id} className="rounded border p-2 text-sm"><div className="font-medium">{a.impactType} · {a.status}</div><div className="text-xs text-slate-500">{new Date(a.approvedAt).toLocaleString()}</div><div>Completion before/after: {dt(a.beforeContractEndDate)} → {dt(a.afterContractEndDate)} (approved {days(a.approvedDaysDelta)})</div>{a.reason ? <div className="text-xs text-slate-600">Reason: {a.reason}</div> : null}</div>)}</div>}
        <div className="mt-2 text-xs text-slate-500">Contract completion date changes are applied only through authorized approved EOT contractual amendments with preserved history.</div>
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
