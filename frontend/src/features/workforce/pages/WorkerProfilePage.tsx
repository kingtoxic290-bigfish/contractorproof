import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";
import { getWorkerProfile, updateWorker, endAssignment } from "../api/workforceApi";
import { apiRequest } from "../../../services/api/client";

function pickId(v: any): string | null {
  if (!v) return null;
  if (typeof v === "string") return v;
  return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null;
}

export function WorkerProfilePage() {
  const { contractorId: routeContractorId, workerId } = useParams();
  const { hasRole } = useAuth();
  const [contractorId, setContractorId] = useState<string | null>(routeContractorId || null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (contractorId || !hasRole("CONTRACTOR", "ADMIN")) return;
      for (const path of ["/contractors/me", "/contractor/me", "/auth/me/contractor"]) {
        try { const r: any = await apiRequest(path); const id = pickId(r) || pickId(r?.contractor) || pickId(r?.data) || pickId(r?.data?.contractor); if (id && !cancelled) setContractorId(id); } catch {}
      }
    })();
    return () => { cancelled = true; };
  }, [contractorId, hasRole]);

  const load = async () => {
    if (!contractorId || !workerId) { setLoading(false); return; }
    setLoading(true); setError(null); setMsg(null);
    try {
      const r: any = await getWorkerProfile(contractorId, workerId);
      const p = r?.data?.profile || r?.profile || null;
      setProfile(p);
      if (p?.worker) setEdit({
        firstName: p.worker.firstName || "", lastName: p.worker.lastName || "", role: p.worker.role || "",
        phone: p.worker.phone || "", email: p.worker.email || "", idNumber: p.worker.idNumber || "",
        status: p.worker.status || "ACTIVE", skills: Array.isArray(p.worker.skills) ? p.worker.skills.join(", ") : "",
      });
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, [contractorId, workerId]);

  const worker = profile?.worker;
  const assignments = profile?.assignments || [];
  const attendance = profile?.attendanceHistory || [];
  const summary = profile?.attendanceSummary || null;

  const save = async () => {
    if (!contractorId || !workerId || !edit) return;
    setSaving(true); setError(null); setMsg(null);
    try {
      const skills = String(edit.skills || "").split(",").map(s => s.trim()).filter(Boolean);
      await updateWorker(contractorId, workerId, { ...edit, skills });
      setMsg("Profile updated.");
      await load();
    } catch (e: any) { setError(String(e?.message || e)); }
    finally { setSaving(false); }
  };

  const end = async (assignmentId: string, projectId: string) => {
    if (!window.confirm(`End this assignment (project ${projectId})? This preserves history and affects only this assignment.`)) return;
    setError(null); setMsg(null);
    try { await endAssignment(assignmentId, {}); setMsg("Assignment ended."); await load(); } catch (e: any) { setError(String(e?.message || e)); }
  };

  if (!hasRole("CONTRACTOR", "ADMIN")) return <Card><p>Worker profiles are available to authorized contractor/admin users only.</p></Card>;

  return (
    <section className="space-y-6">
      <PageHeader title={worker ? `${worker.firstName || ""} ${worker.lastName || ""}`.trim() || "Worker profile" : "Worker profile"} description="Authorized worker details, project assignments, and attendance history. Private workforce information — not exposed to clients." actions={<div className="flex gap-2 text-sm"><Link className="underline" to="/contractor/team">Team</Link><button className="border rounded px-2 py-1" onClick={() => void load()}>Refresh</button></div>} />
      {!contractorId ? <Card><p className="text-sm">Could not determine contractor profile automatically.</p></Card> : null}
      {error ? <Card><p className="text-red-600 text-sm">Error: {error}</p></Card> : null}
      {msg ? <Card><p className="text-green-700 text-sm">{msg}</p></Card> : null}
      {loading ? <Card><p className="text-sm">Loading…</p></Card> : null}
      {worker && edit ? <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <h3 className="font-semibold mb-2">Profile (authorized edit)</h3>
            <div className="grid gap-2 text-sm">
              <label>First name<input className="border rounded px-2 py-1 w-full" value={edit.firstName} onChange={e=>setEdit({...edit,firstName:e.target.value})} /></label>
              <label>Last name<input className="border rounded px-2 py-1 w-full" value={edit.lastName} onChange={e=>setEdit({...edit,lastName:e.target.value})} /></label>
              <label>Role/trade<input className="border rounded px-2 py-1 w-full" value={edit.role} onChange={e=>setEdit({...edit,role:e.target.value})} /></label>
              <label>Phone<input className="border rounded px-2 py-1 w-full" value={edit.phone} onChange={e=>setEdit({...edit,phone:e.target.value})} /></label>
              <label>Email<input className="border rounded px-2 py-1 w-full" value={edit.email} onChange={e=>setEdit({...edit,email:e.target.value})} /></label>
              <label>ID/reference<input className="border rounded px-2 py-1 w-full" value={edit.idNumber} onChange={e=>setEdit({...edit,idNumber:e.target.value})} /></label>
              <label>Status<select className="border rounded px-2 py-1 w-full" value={edit.status} onChange={e=>setEdit({...edit,status:e.target.value})}><option value="ACTIVE">ACTIVE</option><option value="INACTIVE">INACTIVE</option></select></label>
              <label>Skills (comma separated)<input className="border rounded px-2 py-1 w-full" value={edit.skills} onChange={e=>setEdit({...edit,skills:e.target.value})} /></label>
              <button className="rounded bg-ms-primary px-3 py-1 text-white disabled:opacity-50" disabled={saving} onClick={()=>void save()}>{saving?"Saving…":"Save profile"}</button>
              <p className="text-xs text-stone-500">Only whitelisted fields are updated. Qualifications/employment/identity mappings are not invented.</p>
            </div>
          </Card>
          <Card>
            <h3 className="font-semibold mb-2">Attendance summary</h3>
            {summary ? <div className="grid grid-cols-2 gap-2 text-sm mb-3">{Object.entries(summary).map(([k,v])=><div key={k} className="border rounded p-2"><div className="text-xs text-stone-600">{k}</div><div className="font-semibold">{String(v)}</div></div>)}</div> : <p className="text-sm text-stone-600">No attendance summary available.</p>}
            <h4 className="font-medium text-sm mb-1">Recent attendance (authorized)</h4>
            {attendance.length ? <ul className="text-sm space-y-1 max-h-64 overflow-auto">{attendance.map((a:any)=><li key={a.id} className="border-b py-1"><b>{String(a.date||"").slice(0,10)}</b> — {a.Project?.name||a.projectId} — {a.status}{a.hoursWorked!=null?` (${a.hoursWorked}h)`:""}{a.notes?` — ${a.notes}`:""}</li>)}</ul> : <p className="text-sm text-stone-600">No attendance records found.</p>}
          </Card>
        </div>
        <Card>
          <h3 className="font-semibold mb-2">Project assignments (history preserved)</h3>
          <p className="text-xs text-stone-500 mb-2">Ending an assignment affects only that exact assignment ID and does not terminate assignments on other projects. Programme activities are not auto-reassigned.</p>
          {assignments.length ? <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="text-left border-b"><th className="py-1 pr-2">Project</th><th className="py-1 pr-2">Role</th><th className="py-1 pr-2">Start</th><th className="py-1 pr-2">End</th><th className="py-1 pr-2">State</th><th className="py-1 pr-2">Actions</th></tr></thead><tbody>{assignments.map((a:any)=><tr key={a.id} className="border-b"><td className="py-1 pr-2"><Link className="underline" to={`/projects/${a.projectId}/workforce`}>{a.Project?.name||a.projectId}</Link><div className="text-xs text-stone-500">{a.projectId}</div></td><td className="py-1 pr-2">{a.role||"—"}</td><td className="py-1 pr-2">{String(a.startDate||"").slice(0,10)}</td><td className="py-1 pr-2">{a.endDate?String(a.endDate).slice(0,10):"—"}</td><td className="py-1 pr-2">{a.isActive?"ACTIVE":"ENDED"}</td><td className="py-1 pr-2">{a.isActive ? <button className="border rounded px-2 py-0.5 text-xs" onClick={()=>void end(a.id,a.projectId)}>End assignment</button> : "—"}</td></tr>)}</tbody></table></div> : <p className="text-sm text-stone-600">No assignments found.</p>}
        </Card>
      </> : null}
    </section>
  );
}
