import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { getProject } from "../api/projectsApi";
import type { PublicProject } from "../types";
import { getProjectActionCentre, type ActionCentre } from "../../action-centre/api/actionCentreApi";
import { ActionList } from "../../action-centre/components/ActionList";
import { listPayments } from "../../payments/api/paymentsApi";
import { commsApi } from "../../communications/api/communicationsApi";
import { reportingApi } from "../../reporting/api/reportingApi";
import { completionHandoverApi } from "../../completion-handover/api/completionHandoverApi";
import { postHandoverApi } from "../../post-handover/api/postHandoverApi";
import { apiRequest } from "../../../services/api/client";

const fmtDate = (v?: string | null) => v ? new Date(v).toLocaleDateString() : "—";
const money = (minor?: number | null, currency = "TZS") => minor == null ? "—" : `${currency} ${(minor/100).toLocaleString(undefined,{maximumFractionDigits:2})}`;
const PROGRESS_LABELS: Record<string,string> = { PLANNED:"Planned", REPORTED:"Reported (physical)", APPROVED:"Approved", VERIFIED:"Verified" };
const PAYMENT_STATUS_HELP: Record<string,string> = {
  DRAFT:"Draft/request prepared — not approved for execution.",
  APPROVED:"Approved instruction — not yet submitted to provider.",
  SUBMITTED:"Submitted to provider — outcome may still be pending.",
  PROVIDER_PENDING:"Provider processing — outcome not yet confirmed.",
  PENDING:"Pending/processing — not confirmed.",
  PROVIDER_CONFIRMED:"Provider confirmed transaction (authoritative confirmation record).",
  CONFIRMED:"Confirmed transaction.",
  FAILED:"Failed — review reason; do not assume retried/submitted.",
  UNKNOWN:"Unknown/uncertain outcome — reconciliation required; do not retry blindly.",
  CANCELLED:"Cancelled.",
  REVERSED:"Reversed/refunded per provider/payment records.",
};

export function ProjectWorkspacePage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const isClient = hasRole("CLIENT");
  const isContractor = hasRole("CONTRACTOR");
  const [project, setProject] = useState<PublicProject | null>(null);
  const [actions, setActions] = useState<ActionCentre | null>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [comms, setComms] = useState<any[]>([]);
  const [reports, setReports] = useState<any>(null);
  const [snapshots, setSnapshots] = useState<any[]>([]);
  const [completionReadiness, setCompletionReadiness] = useState<any>(null);
  const [completionApps, setCompletionApps] = useState<any[]>([]);
  const [defects, setDefects] = useState<any[]>([]);
  const [handoverItems, setHandoverItems] = useState<any[]>([]);
  const [postHandover, setPostHandover] = useState<any>(null);
  const [programme, setProgramme] = useState<any>(null);
  const [variations, setVariations] = useState<any[]>([]);
  const [eots, setEots] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [urgency, setUrgency] = useState("");
  const [typeFilter, setTypeFilter] = useState("");

  useEffect(() => {
    if (!projectId) { setError("Missing projectId"); setLoading(false); return; }
    let cancelled = false;
    setLoading(true); setError(null);
    const safe = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => { try { return await fn(); } catch { return fallback; } };
    (async () => {
      try {
        const [p,a,pay,c,rpt,snaps,readiness,capps,defs,hi,ph,prog,vars,eotRows] = await Promise.all([
          getProject(projectId),
          safe(()=>getProjectActionCentre(projectId), null as any),
          safe(()=>listPayments(projectId).then((r:any)=>r?.data?.paymentInstructions ?? []), [] as any[]),
          safe(()=>commsApi.list(projectId).then((r:any)=>r?.data?.communications ?? []), [] as any[]),
          safe(()=>reportingApi.projectPerformance(projectId).catch(()=>null), null as any),
          safe(()=>reportingApi.listSnapshots(projectId).then((r:any)=>r?.snapshots ?? r?.data?.snapshots ?? []), [] as any[]),
          safe(()=>completionHandoverApi.readiness(projectId).then((r:any)=>r?.readiness ?? r), null as any),
          safe(()=>completionHandoverApi.listApplications(projectId).then((r:any)=>r?.applications ?? []), [] as any[]),
          safe(()=>completionHandoverApi.listDefects(projectId).then((r:any)=>r?.defects ?? []), [] as any[]),
          safe(()=>completionHandoverApi.listHandover(projectId).then((r:any)=>r?.items ?? []), [] as any[]),
          safe(()=>postHandoverApi.overview(projectId), null as any),
          safe(()=>apiRequest(`/programme/projects/${encodeURIComponent(projectId)}`).then((r:any)=>r?.programme ?? r?.data?.programme ?? r).catch(()=>null), null as any),
          safe(()=>apiRequest(`/contract-admin/projects/${encodeURIComponent(projectId)}/variations`).then((r:any)=>Array.isArray(r)?r:(r?.variations ?? r?.data?.variations ?? [])), [] as any[]),
          safe(()=>apiRequest(`/contract-admin/projects/${encodeURIComponent(projectId)}/eots`).then((r:any)=>Array.isArray(r)?r:(r?.eots ?? r?.applications ?? r?.data?.eots ?? r?.data?.applications ?? [])), [] as any[]),
        ]);
        if (cancelled) return;
        setProject(p); setActions(a?.data ?? null); setPayments(pay); setComms(c); setReports(rpt); setSnapshots(snaps);
        setCompletionReadiness(readiness); setCompletionApps(capps); setDefects(defs); setHandoverItems(hi); setPostHandover(ph); setProgramme(prog); setVariations(vars); setEots(eotRows);
      } catch (e:any) { if (!cancelled) setError(String(e?.message||e)); }
      finally { if (!cancelled) setLoading(false); }
    })();
    return () => { cancelled = true; };
  }, [projectId]);

  if (loading) return <div className="p-4">Loading project workspace…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error} <div className="mt-2"><Link className="underline" to={isClient ? "/projects" : "/contractor/workspace"}>Back</Link></div></div>;
  if (!project || !projectId) return <div className="p-4">Project not found.</div>;

  const actionsAll = actions?.actions || [];
  const filtered = actionsAll.filter(a => (!urgency || a.urgency === urgency) && (!typeFilter || a.type === typeFilter));
  const decisionItems = actionsAll.filter(a => ["AWAITING_RESPONSE","OVERDUE","DUE_TODAY"].includes(a.urgency));
  const sharedComms = comms.filter(c => isClient ? c.visibility !== "INTERNAL" : true);
  const commsNeedingClient = sharedComms.filter(c => ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"].includes(c.status));
  const visiblePayments = payments;
  const pendingPayments = visiblePayments.filter((p:any)=>["DRAFT","APPROVED","SUBMITTED","PROVIDER_PENDING","PENDING","FAILED","UNKNOWN"].includes(String(p.status||"").toUpperCase()));
  const openDefects = defects.filter((d:any)=>!["CLOSED","VERIFIED"].includes(String(d.status||"").toUpperCase()));
  const openHandover = handoverItems.filter((h:any)=>h.required && !["APPROVED","ACCEPTED","COMPLETED","SATISFIED"].includes(String(h.status||"").toUpperCase()));
  const pendingVariations = variations.filter((v:any)=>["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED","PENDING","DRAFT"].includes(String(v.status||"").toUpperCase()));
  const pendingEots = eots.filter((e:any)=>["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED","PENDING","DRAFT"].includes(String(e.status||"").toUpperCase()));
  const pendingCompletionApps = completionApps.filter((a:any)=>["SUBMITTED","CORRECTION_REQUESTED","PENDING","UNDER_REVIEW"].includes(String(a.status||"").toUpperCase()));
  const sharedSnapshots = (snapshots||[]).filter((s:any)=> isClient ? (s.visibility === "SHARED_WITH_CLIENT" || s.status === "SHARED" || s.scope === "CLIENT_PROGRESS") : true);
  const reportPerf = reports?.performance ?? reports?.data?.performance ?? reports?.summary ?? null;
  const baseline = programme?.currentApprovedBaseline || programme?.approvedBaseline || (Array.isArray(programme?.baselines)?programme.baselines.find((b:any)=>b.status==="APPROVED"||b.isApproved):null);
  const upcomingMilestones = Array.isArray(programme?.activities||programme?.tasks) ? (programme.activities||programme.tasks).filter((a:any)=>a.isMilestone).slice(0,6) : [];
  const types = [...new Set(actionsAll.map(a=>a.type))].sort();

  const nav = [
    { label: "Project overview details", to: `/projects/${projectId}/overview`, show: true },
    { label: "Progress & reports", to: `/projects/${projectId}/reports`, show: true, note: "Reported physical progress is not contractual completion or payment approval." },
    { label: "Earned value (EVM)", to: `/projects/${projectId}/evm`, show: true, note: "PV/EV/AC from approved baselines and authorized records; progress is not contractual completion or payment approval." },
    { label: "Project control", to: `/projects/${projectId}/project-control`, show: true, note: "Integrated BOQ, quantities, measurements, expenses, EVM and reconciliation exceptions." },
    { label: "Programme & milestones", to: `/projects/${projectId}/programme`, show: true },
    { label: "Communications & decisions", to: `/projects/${projectId}/communications`, show: true },
    { label: "Contract admin (variations & EOT)", to: `/projects/${projectId}/contract-admin`, show: true },
    { label: "Payments", to: `/projects/${projectId}/payments`, show: true, note: "Client-safe status view; existing approval/provider workflows remain authoritative." },
    { label: "Completion & handover", to: `/projects/${projectId}/completion-handover`, show: true },
    { label: "Defects, DLP & warranties", to: `/projects/${projectId}/post-handover`, show: true },
    { label: "Final account", to: `/projects/${projectId}/final-account`, show: true },
    { label: "Shared documents & evidence", to: `/evidence?projectId=${projectId}`, show: true, note: "Shows records you are authorized to access; internal/private records are excluded by backend." },
    { label: "Site operations (shared view)", to: `/projects/${projectId}/site-operations`, show: !isClient || true },
    { label: "Workforce & attendance (contractor-private)", to: `/projects/${projectId}/workforce`, show: isContractor || hasRole("ADMIN") },
    { label: "Finance (contractor-private)", to: `/projects/${projectId}/finance`, show: isContractor || hasRole("ADMIN") },
  ].filter(n=>n.show);

  const statusChip = (s?: string|null) => <span className="rounded bg-stone-100 px-2 py-0.5 text-xs">{String(s||"—").replace(/_/g," ")}</span>;

  return (
    <section className="space-y-6">
      <PageHeader
        title={isClient ? `Project Home — ${project.name}` : `Project Workspace — ${project.name}`}
        description={isClient ? "One place to understand project status, review shared evidence, and handle decisions that need your attention. Information and actions are based on existing authorized records." : "Project operating hub. Actions are derived from persisted records; backend authorization is authoritative."}
        actions={<Link className="underline text-sm" to={isClient ? "/projects" : isContractor ? "/contractor/workspace" : "/projects"}>Back</Link>}
      />

      <Card>
        <h3 className="font-semibold mb-2">Project status</h3>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-sm">
          <div><div className="text-xs text-stone-500">Project</div><div className="font-medium">{project.name}</div><div className="text-xs text-stone-500">Status: {(project as any).lifecycleStatus || "—"}</div></div>
          <div><div className="text-xs text-stone-500">Agreed contract (authoritative records)</div><div>Ref: {(project as any).nestContractReference || (project as any).nestTenderReference || "Unavailable"}</div><div>Status: {(project as any).contractStatus || "Unavailable"}</div><div>Start: {fmtDate((project as any).contractStartDate)} · End: {fmtDate((project as any).contractEndDate)}</div></div>
          <div><div className="text-xs text-stone-500">Approved programme</div><div>{baseline ? `Approved baseline ${baseline.version || baseline.id || ""}`.trim() : (programme ? "Programme exists (approval status in programme module)" : "Unavailable")}</div><div>Upcoming milestones shown: {upcomingMilestones.length || "Unavailable"}</div></div>
          <div><div className="text-xs text-stone-500">Reported physical progress</div><div>{reportPerf?.physicalProgress ?? reportPerf?.reportedProgress ?? reports?.reportedProgress ?? "Unavailable"}</div><div className="text-xs text-stone-500">Reporting date: {fmtDate(reports?.reportingDate || reports?.asOf || reports?.generatedAt)}</div><div className="text-xs text-amber-700">Reported progress ≠ contractual completion/payment approval.</div></div>
        </div>
      </Card>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div><h3 className="font-semibold">Decision Centre — needs your attention</h3><p className="text-xs text-stone-600">Prioritized from existing authorized records. Each item links to its source record and supported action. No duplicate actions are created by this view.</p></div>
          <div className="flex gap-2 text-xs">
            <select className="border rounded px-2 py-1" value={urgency} onChange={e=>setUrgency(e.target.value)}><option value="">All urgency</option>{["OVERDUE","DUE_TODAY","AWAITING_RESPONSE","UPCOMING"].map(u=><option key={u} value={u}>{u.replace(/_/g," ")}</option>)}</select>
            <select className="border rounded px-2 py-1" value={typeFilter} onChange={e=>setTypeFilter(e.target.value)}><option value="">All types</option>{types.map(t=><option key={t} value={t}>{t.replace(/_/g," ")}</option>)}</select>
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-4 text-sm mb-3">
          <div className="rounded bg-red-50 p-2">Overdue: <b>{actions?.summary?.overdue ?? decisionItems.filter(a=>a.urgency==="OVERDUE").length}</b></div>
          <div className="rounded bg-amber-50 p-2">Due today: <b>{actions?.summary?.dueToday ?? 0}</b></div>
          <div className="rounded bg-stone-100 p-2">Awaiting response: <b>{actions?.summary?.awaitingResponse ?? 0}</b></div>
          <div className="rounded bg-blue-50 p-2">Total actions: <b>{actions?.summary?.total ?? actionsAll.length}</b></div>
        </div>
        <ActionList items={filtered.length ? filtered : (isClient ? decisionItems : filtered)} empty="No outstanding decisions or actions found for this project from current authorized records." />
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h3 className="font-semibold mb-2">Communications & responses</h3>
          <p className="text-xs text-stone-600 mb-2">Shared communications only (internal records excluded for clients by backend). Messages do not automatically become contractual instructions/amendments.</p>
          {commsNeedingClient.length ? <ul className="space-y-1 text-sm">{commsNeedingClient.slice(0,6).map((c:any)=><li key={c.id} className="border rounded p-2"><Link className="underline font-medium" to={`/projects/${projectId}/communications/${c.id}`}>{c.subject || c.reference || c.id}</Link> <div className="text-xs">{statusChip(c.status)} {c.category||""} {c.dueDate?`· Due ${fmtDate(c.dueDate)}`:""}</div></li>)}</ul> : <p className="text-sm text-stone-600">No communications currently awaiting a response.</p>}
          <Link className="inline-block mt-2 text-sm underline" to={`/projects/${projectId}/communications`}>Open communications register</Link>
        </Card>

        <Card>
          <h3 className="font-semibold mb-2">Contract changes & approvals</h3>
          <div className="text-sm space-y-1">
            <div><b>Variations needing attention:</b> {pendingVariations.length}</div>
            <div><b>EOT applications needing attention:</b> {pendingEots.length}</div>
          </div>
          <ul className="space-y-1 text-sm mt-2">{[...pendingVariations.slice(0,4).map((v:any)=>({id:v.id,label:`Variation ${v.reference||v.id}`,status:v.status,to:`/projects/${projectId}/contract-admin`})), ...pendingEots.slice(0,4).map((e:any)=>({id:e.id,label:`EOT ${e.reference||e.id}`,status:e.status,to:`/projects/${projectId}/contract-admin`}))].map((x:any)=><li key={x.id} className="border rounded p-2"><Link className="underline" to={x.to}>{x.label}</Link> {statusChip(x.status)}</li>)}</ul>
          <p className="text-xs text-stone-600 mt-2">Claimed, assessed and approved values/periods are kept distinct in source records. Use existing authorized approve/reject/clarify/correct actions in Contract Admin (with backend validation).</p>
          <Link className="inline-block mt-2 text-sm underline" to={`/projects/${projectId}/contract-admin`}>Open contract administration</Link>
        </Card>

        <Card>
          <h3 className="font-semibold mb-2">Payments & financial status (client-safe)</h3>
          <p className="text-xs text-amber-700 mb-2">Distinctions matter: request ≠ approval ≠ provider submission ≠ confirmed payment. Escrow held and paid/confirmed are separate states where recorded. This view does not initiate transfers, retry uncertain submissions, release escrow, or alter agreements.</p>
          {visiblePayments.length ? <ul className="space-y-1 text-sm">{visiblePayments.slice(0,8).map((p:any)=>{ const st=String(p.status||p.state||"").toUpperCase(); return <li key={p.id||p.instructionId} className="border rounded p-2"><div className="font-medium">{money(p.amountMinor ?? p.amount?.minor, p.currency || "TZS")} {statusChip(st)}</div><div className="text-xs text-stone-600">{PAYMENT_STATUS_HELP[st] || "Status from existing payment records."}{p.providerReference||p.bankReference?` Ref: ${p.providerReference||p.bankReference}`:""}{p.escrowStatus?` · Escrow: ${p.escrowStatus}`:""}</div></li>; })}</ul> : <p className="text-sm text-stone-600">No payment records visible for this project, or you are not authorized to view them.</p>}
          {pendingPayments.length ? <p className="text-xs mt-2">Outstanding/unresolved payment items: <b>{pendingPayments.length}</b> (review in Payments).</p> : null}
          <Link className="inline-block mt-2 text-sm underline" to={`/projects/${projectId}/payments`}>Open payments</Link>
        </Card>

        <Card>
          <h3 className="font-semibold mb-2">Completion, handover & defects</h3>
          <div className="text-sm space-y-1">
            <div>Completion applications needing attention: <b>{pendingCompletionApps.length}</b></div>
            <div>Outstanding required handover items: <b>{openHandover.length}</b></div>
            <div>Open/active defects: <b>{openDefects.length}</b></div>
            <div>Readiness summary: <span className="text-xs text-stone-600">{completionReadiness ? (completionReadiness.summary || completionReadiness.status || JSON.stringify(completionReadiness).slice(0,120)) : "Unavailable"}</span></div>
          </div>
          <div className="mt-2 flex gap-3 text-sm"><Link className="underline" to={`/projects/${projectId}/completion-handover`}>Completion & handover</Link><Link className="underline" to={`/projects/${projectId}/post-handover`}>DLP & warranties</Link></div>
          {postHandover ? <p className="text-xs text-stone-600 mt-2">Post-handover overview loaded (authoritative). Final completion/retention/escrow/payment changes are never automatic.</p> : <p className="text-xs text-stone-600 mt-2">Post-handover overview unavailable or not applicable.</p>}
        </Card>
      </div>

      <Card>
        <h3 className="font-semibold mb-2">Progress & shared evidence (source-labeled)</h3>
        <div className="grid gap-3 lg:grid-cols-3 text-sm">
          <div><div className="font-medium">{PROGRESS_LABELS.PLANNED}</div><div className="text-xs text-stone-600">Approved programme/baseline and planned dates from programme records.</div><Link className="underline text-sm" to={`/projects/${projectId}/programme`}>Open programme</Link></div>
          <div><div className="font-medium">{PROGRESS_LABELS.REPORTED}</div><div className="text-xs text-stone-600">Reported physical progress/evidence from shared operational records and reports. Not contractual completion/payment approval.</div><Link className="underline text-sm" to={`/projects/${projectId}/reports`}>Open reports</Link></div>
          <div><div className="font-medium">{PROGRESS_LABELS.APPROVED}/{PROGRESS_LABELS.VERIFIED}</div><div className="text-xs text-stone-600">Approved contractual changes and verified records appear only where source state is approved/verified.</div><Link className="underline text-sm" to={`/projects/${projectId}/contract-admin`}>Contract admin</Link></div>
        </div>
        <div className="mt-3">
          <div className="font-medium text-sm">Published/shared reports & snapshots</div>
          {sharedSnapshots.length ? <ul className="text-sm space-y-1 mt-1">{sharedSnapshots.slice(0,6).map((s:any)=><li key={s.id} className="border rounded p-2"><span className="font-medium">{s.title || s.name || `Snapshot ${s.id}`}</span> {statusChip(s.status||s.visibility)} {s.createdAt||s.generatedAt?`· ${fmtDate(s.createdAt||s.generatedAt)}`:""} <Link className="underline ml-2" to={`/projects/${projectId}/reports`}>View</Link></li>)}</ul> : <p className="text-sm text-stone-600 mt-1">No shared report snapshots visible.</p>}
        </div>
      </Card>

      <Card>
        <h3 className="font-semibold mb-2">Documents & source records</h3>
        <p className="text-xs text-stone-600 mb-2">Open only records you are authorized to access. Contractor-private drafts/costs/supplier negotiations/internal notes, workforce documents, attendance and internal finance are not exposed through client-safe views.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {nav.map((it) => (
            <div key={it.label} className="border rounded p-3">
              <div className="font-medium text-sm">{it.label}</div>
              {it.note ? <p className="text-xs text-stone-600 mt-1">{it.note}</p> : null}
              <Link className="mt-2 inline-block text-sm underline text-blue-700" to={it.to}>Open</Link>
            </div>
          ))}
        </div>
      </Card>

      <Card><h3 className="font-semibold">Privacy & authorization</h3><p className="text-sm text-stone-600">Backend authorization is authoritative. Client views show only authorized project/shared records. Contractor-private programme commentary, worker assignments, attendance, internal operational notes, private finance and supplier negotiations are excluded by backend rules. Frontend navigation is not a security boundary.</p></Card>
    </section>
  );
}
