import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { getPortfolioActionCentre } from "../../action-centre/api/actionCentreApi";
import { getProjectExecution, recordActivityProgress, getProgramme } from "../api/programmePlanningApi";
import { apiRequest } from "../../../services/api/client";
import { listProjects } from "../../projects/api/projectsApi";
import { EvidenceAttach, EvidenceThumb } from "../../site-operations/components/EvidenceAttach";

type Filter = "all"|"overdue"|"due_today"|"upcoming"|"in_progress"|"completed";

export default function MyTasksPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string|null>(null);
  const [rows, setRows] = useState<any[]>([]);
  const [identityNote, setIdentityNote] = useState<string>("");
  const [filter, setFilter] = useState<Filter>("all");
  const [selected, setSelected] = useState<any|null>(null);
  const [form, setForm] = useState<any>({ status:"IN_PROGRESS", percentComplete:0, actualStartDate:"", actualFinishDate:"", progressNote:"", delayHoldReason:"", correctionReason:"" });
  const [evidence, setEvidence] = useState<any[]>([]);
  const [saving, setSaving] = useState(false);
  const today = new Date().toISOString().slice(0,10);

  const load = async () => {
    setLoading(true); setError(null);
    try {
      let projects: any[] = [];
      try { projects = await listProjects(); } catch { try { projects = ((await getPortfolioActionCentre()).data?.projects)||[]; } catch {} }
      const out: any[] = []; let note = "";
      for (const p of projects) {
        try {
          const prog = await getProgramme(p.id);
          if (!prog?.id) continue;
          let identityFiltered = false; let assignedIds: Set<string>|null = null;
          try {
            const mine: any = await apiRequest(`/programme/project/${encodeURIComponent(p.id)}/my-activities`);
            identityFiltered = !!mine?.identityFiltered;
            if (identityFiltered) assignedIds = new Set((mine.activities||[]).map((a:any)=>String(a.id)));
            if (mine?.note) note = mine.note;
          } catch {}
          if (prog.status !== "APPROVED") continue;
          const exec = await getProjectExecution(prog.id);
          for (const a of (exec.activities||[])) {
            if (assignedIds && !assignedIds.has(String(a.activityId))) continue;
            const finish = a.plannedFinishDate ? String(a.plannedFinishDate).slice(0,10) : null;
            const overdue = !!(finish && a.status !== "COMPLETED" && finish < today);
            const dueToday = !!(finish && a.status !== "COMPLETED" && finish === today);
            const upcoming = !!(finish && a.status !== "COMPLETED" && finish > today && finish <= new Date(Date.now()+14*86400000).toISOString().slice(0,10));
            out.push({ ...a, projectId:p.id, projectName:p.name, programmeId:prog.id, overdue, dueToday, upcoming, identityFiltered });
          }
        } catch {}
      }
      setIdentityNote(note);
      setRows(out.sort((a,b)=>Number(b.overdue)-Number(a.overdue)||String(a.plannedFinishDate||"").localeCompare(String(b.plannedFinishDate||""))));
    } catch(e:any){ setError(String(e?.message||e)); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ void load(); },[]);

  const submit = async () => {
    if (!selected || saving) return; setSaving(true); setError(null);
    try {
      await recordActivityProgress(selected.programmeId, selected.activityId, { status: form.status, percentComplete: Number(form.percentComplete), actualStartDate: form.actualStartDate||null, actualFinishDate: form.actualFinishDate||null, progressNote: form.progressNote||null, delayHoldReason: form.delayHoldReason||null, correctionReason: form.correctionReason||null, evidence });
      setEvidence([]); setForm({...form, progressNote:"", delayHoldReason:"", correctionReason:""}); await load();
    } catch(e:any){ setError(String(e?.message||e)); }
    finally { setSaving(false); }
  };

  const counts = useMemo(()=>({ overdue: rows.filter(r=>r.overdue).length, dueToday: rows.filter(r=>r.dueToday).length, upcoming: rows.filter(r=>r.upcoming).length, inProgress: rows.filter(r=>r.status==="IN_PROGRESS").length, completed: rows.filter(r=>r.status==="COMPLETED").length }),[rows]);
  const shown = rows.filter(r=> filter==="all"?r.status!=="COMPLETED"||true : filter==="overdue"?r.overdue : filter==="due_today"?r.dueToday : filter==="upcoming"?r.upcoming : filter==="in_progress"?r.status==="IN_PROGRESS" : r.status==="COMPLETED");

  if (loading) return <div className="p-4">Loading my tasks…</div>;
  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2"><h1 className="text-xl font-semibold">My tasks</h1><button className="border rounded px-2 py-1 text-sm" onClick={()=>void load()}>Refresh</button></div>
      <p className="text-sm text-gray-600">Activities from approved programmes across projects you can access. Progress updates use existing append-only history and evidence validation; correction reason is required when reducing progress (backend-enforced). Backend authorization decides who may update an activity.</p>
      {identityNote ? <div className="text-sm rounded border border-amber-200 bg-amber-50 p-2 text-amber-900">{identityNote}</div> : null}
      {error ? <div className="text-sm text-red-600">Error: {error}</div> : null}
      <div className="flex flex-wrap gap-2 text-sm">
        {([["all","All"],["overdue",`Overdue (${counts.overdue})`],["due_today",`Due today (${counts.dueToday})`],["upcoming",`Upcoming (${counts.upcoming})`],["in_progress",`In progress (${counts.inProgress})`],["completed",`Completed (${counts.completed})`]] as const).map(([k,l])=><button key={k} className={`border rounded px-2 py-1 ${filter===k?"bg-blue-600 text-white":""}`} onClick={()=>setFilter(k)}>{l}</button>)}
      </div>
      {shown.length===0 ? <div className="text-sm text-gray-600">No tasks match this view.</div> : (
        <div className="overflow-x-auto border rounded"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-2">Project</th><th className="p-2">Activity</th><th className="p-2">Finish</th><th className="p-2">Status</th><th className="p-2">%</th><th className="p-2"></th></tr></thead><tbody>{shown.map((r:any)=><tr key={`${r.programmeId}:${r.activityId}`} className={`border-b ${r.overdue?"bg-red-50":r.dueToday?"bg-amber-50":""}`}><td className="p-2"><Link className="underline" to={`/projects/${r.projectId}/programme`}>{r.projectName}</Link></td><td className="p-2">{r.name}{r.overdue?<span className="ml-2 text-xs text-red-700">Overdue</span>:r.dueToday?<span className="ml-2 text-xs text-amber-800">Due today</span>:null}</td><td className="p-2">{String(r.plannedFinishDate||"—").slice(0,10)}</td><td className="p-2">{String(r.status).replace("_"," ")}</td><td className="p-2">{r.percentComplete}%</td><td className="p-2"><button className="underline" onClick={()=>{setSelected(r); setForm({ status: r.status==="NOT_STARTED"?"IN_PROGRESS":r.status, percentComplete:r.percentComplete||0, actualStartDate:r.actualStartDate?String(r.actualStartDate).slice(0,10):"", actualFinishDate:r.actualFinishDate?String(r.actualFinishDate).slice(0,10):"", progressNote:"", delayHoldReason:"", correctionReason:"" });}}>Update</button></td></tr>)}</tbody></table></div>
      )}
      {selected ? <div className="border rounded p-3 space-y-2"><h2 className="font-medium">Update progress — {selected.name}</h2><div className="grid md:grid-cols-4 gap-2 text-sm"><select className="border p-2 rounded" value={form.status} onChange={e=>setForm({...form,status:e.target.value})}>{["NOT_STARTED","IN_PROGRESS","ON_HOLD","COMPLETED"].map(s=><option key={s} value={s}>{s.replace("_"," ")}</option>)}</select><input className="border p-2 rounded" type="number" min={0} max={100} value={form.percentComplete} onChange={e=>setForm({...form,percentComplete:e.target.value})} placeholder="Progress %" /><input className="border p-2 rounded" type="date" value={form.actualStartDate} onChange={e=>setForm({...form,actualStartDate:e.target.value})} /><input className="border p-2 rounded" type="date" value={form.actualFinishDate} onChange={e=>setForm({...form,actualFinishDate:e.target.value})} /><input className="border p-2 rounded md:col-span-2" placeholder="Progress note" value={form.progressNote} onChange={e=>setForm({...form,progressNote:e.target.value})} /><input className="border p-2 rounded" placeholder="Delay/hold reason" value={form.delayHoldReason} onChange={e=>setForm({...form,delayHoldReason:e.target.value})} /><input className="border p-2 rounded" placeholder="Correction reason (required if reducing progress)" value={form.correctionReason} onChange={e=>setForm({...form,correctionReason:e.target.value})} /></div><EvidenceAttach projectId={selected.projectId} label="Attach site photos/documents" onAttached={(l)=>setEvidence(p=>[...p,...l])} />{evidence.map((e:any)=><EvidenceThumb key={e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName}/>) }<div className="flex gap-2"><button className="bg-blue-600 text-white rounded px-3 py-2 text-sm disabled:opacity-50" disabled={saving} onClick={()=>void submit()}>{saving?"Saving...":"Save progress"}</button><button className="border rounded px-3 py-2 text-sm" onClick={()=>setSelected(null)}>Close</button></div></div> : null}
    </div>
  );
}
