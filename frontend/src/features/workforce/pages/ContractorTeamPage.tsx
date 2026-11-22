import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { getContractorOverview, getWorkloadOverview } from "../api/workforceApi";
import { apiRequest } from "../../../services/api/client";

function pickId(v: any): string | null {
  if (!v) return null;
  if (typeof v === "string") return v;
  return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null;
}

export function ContractorTeamPage() {
  const { user, hasRole } = useAuth();
  const [contractorId, setContractorId] = useState<string | null>((user as any)?.contractorId || null);
  const [date, setDate] = useState(new Date().toISOString().slice(0,10));
  const [overview, setOverview] = useState<any>(null);
  const [workload, setWorkload] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(""); const [status, setStatus] = useState(""); const [assigned, setAssigned] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (contractorId) return;
      try {
        // Try common own-contractor shapes; if unavailable, user can open from project/workspace context.
        for (const path of ["/contractors/me", "/contractor/me", "/auth/me/contractor"]) {
          try { const r: any = await apiRequest(path); const id = pickId(r) || pickId(r?.contractor) || pickId(r?.data) || pickId(r?.data?.contractor); if (id) { if (!cancelled) setContractorId(id); return; } } catch {}
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [contractorId]);

  const load = async () => {
    if (!contractorId) { setLoading(false); return; }
    setLoading(true); setError(null);
    try {
      const [o,w] = await Promise.all([getContractorOverview(contractorId, date), getWorkloadOverview(contractorId).catch(()=>null)]);
      setOverview((o as any)?.data?.overview || null);
      setWorkload((w as any)?.data?.workload || null);
    } catch(e:any){ setError(String(e?.message||e)); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ void load(); }, [contractorId, date]);

  const workers = useMemo(()=> (overview?.workers||[]).filter((w:any)=> {
    const name = `${w.firstName||""} ${w.lastName||""} ${w.role||""} ${w.trade||""}`.toLowerCase();
    if (q && !name.includes(q.toLowerCase())) return false;
    if (status && String(w.status||"") !== status) return false;
    if (assigned === "assigned" && !(w.activeProjectCount>0)) return false;
    if (assigned === "unassigned" && w.activeProjectCount>0) return false;
    return true;
  }), [overview,q,status,assigned]);

  if (!hasRole("CONTRACTOR","ADMIN")) return <Card><p>Team management is available to authorized contractor users.</p></Card>;

  return (
    <section className="space-y-6">
      <PageHeader title="Contractor Team" description="Manage your workforce, project allocations, attendance and workload warnings using existing workforce records. Private to authorized contractor/admin users." actions={<div className="flex gap-2"><input type="date" className="border rounded px-2 py-1" value={date} onChange={e=>setDate(e.target.value)} /><button className="border rounded px-2 py-1" onClick={()=>void load()}>Refresh</button></div>} />
      {!contractorId ? <Card><p className="text-sm">Could not determine your contractor profile automatically. Open a project workforce page from an assigned project, or ask an admin to confirm your contractor account mapping. (No identity mapping is invented.)</p><Link className="underline text-sm" to="/contractor/workspace">Back to workspace</Link></Card> : null}
      {error ? <Card><p className="text-red-600 text-sm">Error: {error}</p></Card> : null}
      {loading && contractorId ? <Card><p className="text-sm">Loading team overview…</p></Card> : null}
      {overview ? <>
        <div className="grid gap-3 md:grid-cols-4">
          {[[ "Active workers", overview.summary?.activeWorkers ],["Inactive workers", overview.summary?.inactiveWorkers],["Assigned to projects", overview.summary?.assignedWorkers],["Unassigned active", overview.summary?.unassignedActiveWorkers],["Attendance recorded", overview.summary?.attendanceRecorded],["Present", overview.summary?.present],["Absent", overview.summary?.absent],["Multi-project workers", overview.summary?.multiProjectWorkers]].map(([k,v])=> <Card key={String(k)}><div className="text-xs text-stone-600">{k}</div><div className="text-2xl font-semibold">{v ?? 0}</div></Card>)}
        </div>
        {(workload?.conflicts||[]).length ? <Card><h3 className="font-semibold mb-2">Workload warnings (human review)</h3><ul className="text-sm space-y-1">{workload.conflicts.map((c:any,i:number)=><li key={i}><b>{c.workerName||c.workerId}</b> — {c.message}</li>)}</ul><p className="text-xs text-stone-500 mt-2">{workload.note}</p></Card> : <Card><p className="text-sm text-stone-600">No multi-project assignment warnings detected from active assignment records. Overlapping activities/capacity are not auto-calculated where underlying data is unavailable.</p></Card>}
        <Card>
          <div className="flex flex-wrap gap-2 mb-3 text-sm">
            <input className="border rounded px-2 py-1" placeholder="Search name/role/trade" value={q} onChange={e=>setQ(e.target.value)} />
            <select className="border rounded px-2 py-1" value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option value="ACTIVE">Active</option><option value="INACTIVE">Inactive</option></select>
            <select className="border rounded px-2 py-1" value={assigned} onChange={e=>setAssigned(e.target.value)}><option value="">All allocation states</option><option value="assigned">Assigned</option><option value="unassigned">Unassigned</option></select>
          </div>
          <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b"><th className="py-1 pr-2">Worker</th><th className="py-1 pr-2">Role/trade</th><th className="py-1 pr-2">Status</th><th className="py-1 pr-2">Active projects</th><th className="py-1 pr-2">Attendance ({date})</th><th className="py-1 pr-2">Assignments</th></tr></thead><tbody>{workers.map((w:any)=><tr key={w.id} className="border-b align-top"><td className="py-1 pr-2"><Link className="underline font-semibold" to={`/contractor/team/workers/${encodeURIComponent(w.id)}`}>{w.firstName} {w.lastName}</Link><div className="text-xs text-stone-500">{w.id}</div></td><td className="py-1 pr-2">{w.role||w.trade||"—"}</td><td className="py-1 pr-2">{w.status||"—"}</td><td className="py-1 pr-2">{w.activeProjectCount||0}</td><td className="py-1 pr-2">{w.attendance?.status||"—"}</td><td className="py-1 pr-2 text-xs">{(w.assignments||[]).slice(0,4).map((a:any)=>`${a.Project?.name||a.projectId}${a.isActive?"":" (ended)"}`).join("; ")||"—"}</td></tr>)}</tbody></table></div>
          {workers.length===0 ? <p className="text-sm text-stone-600 mt-2">No workers match the current filters.</p> : null}
          <p className="text-xs text-stone-500 mt-2">Private worker contact details and workforce records are shown only through authorized contractor/admin workflows and must not be exposed to clients. Open a worker profile for assignments, attendance history, and edits.</p>
        </Card>
      </> : null}
    </section>
  );
}
