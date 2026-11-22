import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { listAssignments, listTasks, createTask, listAttendance, recordAttendance, endAssignment, assignWorker, listWorkers, getWorkloadOverview } from "../api/workforceApi";
import { apiRequest } from "../../../services/api/client";
import { useAuth } from "../../../hooks/useAuth";

function pickId(v: any): string | null { if (!v) return null; if (typeof v === "string") return v; return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null; }

export function WorkforcePage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const canManage = hasRole("CONTRACTOR", "ADMIN");
  const [assignments, setAssignments] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [attendance, setAttendance] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [contractorId, setContractorId] = useState<string | null>((useAuth() as any)?.user?.contractorId || null);
  const [workload, setWorkload] = useState<any>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [taskForm, setTaskForm] = useState({ title: "", description: "" });
  const [attForm, setAttForm] = useState({ workerId: "", status: "PRESENT", hoursWorked: "", notes: "", date: new Date().toISOString().slice(0,10) });
  const [assignForm, setAssignForm] = useState({ workerId: "", role: "", startDate: new Date().toISOString().slice(0,10), endDate: "", replaceActive: false });

  useEffect(() => { let c=false; (async()=>{ if (contractorId || !canManage) return; for (const path of ["/contractors/me","/contractor/me"]) { try { const r:any=await apiRequest(path); const id=pickId(r)||pickId(r?.contractor)||pickId(r?.data); if (id && !c) setContractorId(id);} catch {} } })(); return ()=>{c=true}; }, [contractorId, canManage]);

  const load = async () => {
    if (!projectId) return;
    setErr(null);
    try {
      const [a,t,att] = await Promise.all([listAssignments(projectId), listTasks(projectId), listAttendance(projectId, attForm.date || undefined)]);
      setAssignments(((a as any).data?.assignments)||[]);
      setTasks(((t as any).data?.tasks)||[]);
      setAttendance(((att as any).data?.attendance)||[]);
      if (canManage && contractorId) {
        try { const w = await listWorkers(contractorId); setWorkers(((w as any).data?.workers)||[]); } catch {}
        try { const wl = await getWorkloadOverview(contractorId); setWorkload((wl as any)?.data?.workload||null); } catch {}
      }
    } catch(e:any){ setErr(String(e?.message||e)); }
  };

  useEffect(()=>{void load();},[projectId, contractorId]);

  const createNewTask = async () => {
    if (!projectId) return;
    await createTask(projectId, { title: taskForm.title, description: taskForm.description });
    setTaskForm({title:"",description:""});
    await load();
  };
  const recordAtt = async () => {
    if (!projectId) return; setMsg(null); setErr(null);
    try {
      await recordAttendance(projectId, { workerId: attForm.workerId, status: attForm.status, hoursWorked: attForm.hoursWorked === "" ? null : Number(attForm.hoursWorked), notes: attForm.notes || null, date: attForm.date || undefined });
      setMsg("Attendance recorded/corrected."); setAttForm(f=>({...f, hoursWorked:"", notes:""})); await load();
    } catch(e:any){ setErr(String(e?.message||e)); }
  };

  const doAssign = async () => {
    if (!projectId || !assignForm.workerId) return; setMsg(null); setErr(null);
    try {
      const r:any = await assignWorker(projectId, { workerId: assignForm.workerId, role: assignForm.role || null, startDate: assignForm.startDate || undefined, endDate: assignForm.endDate || null, replaceActive: assignForm.replaceActive });
      const warns = r?.data?.assignment?.overlapWarnings || [];
      setMsg(warns.length ? `Worker assigned. Informational overlap warnings: ${warns.length}.` : "Worker assigned to this project (other project assignments unaffected).");
      setAssignForm(f=>({...f, role:"", endDate:"", replaceActive:false})); await load();
    } catch(e:any){ setErr(String(e?.message||e)); }
  };

  const doEndAssignment = async (assignmentId: string) => {
    if (!window.confirm("End this exact assignment? This preserves history and does not affect the worker's assignments on other projects.")) return;
    setMsg(null); setErr(null);
    try { await endAssignment(assignmentId, {}); setMsg("Assignment ended."); await load(); } catch(e:any){ setErr(String(e?.message||e)); }
  };

  const active = useMemo(()=>assignments.filter((a:any)=>a.isActive),[assignments]);
  const history = useMemo(()=>assignments.filter((a:any)=>!a.isActive),[assignments]);
  const eligible = useMemo(()=>workers.filter((w:any)=>String(w.status||"ACTIVE")==="ACTIVE"),[workers]);
  const workerWorkload = (workerId:string)=> (workload?.workers||[]).find((w:any)=>String(w.id)===String(workerId));

  return (
    <section className="space-y-6">
      <PageHeader title="Workforce Management" description="Assign workers, manage attendance, and review workload/responsibilities for this project. Allocation uses existing validated backend services and preserves history." actions={<div className="flex gap-2 text-sm"><Link className="underline" to="/contractor/team">Team</Link>{projectId && <Link className="underline" to={`/projects/${projectId}`}>Project workspace</Link>}{projectId && <Link className="underline" to={`/projects/${projectId}/site-operations`}>Daily operations</Link>}</div>} />
      {err ? <Card><p className="text-sm text-red-600">Error: {err}</p></Card> : null}
      {msg ? <Card><p className="text-sm text-green-700">{msg}</p></Card> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Project workforce allocation</h3>
          {canManage ? <div className="mb-3 grid gap-2 text-sm border rounded p-2">
            <div className="font-medium">Assign worker to this project</div>
            <select className="border rounded px-2 py-1" value={assignForm.workerId} onChange={e=>setAssignForm({...assignForm,workerId:e.target.value})}><option value="">Select eligible worker</option>{eligible.map((w:any)=><option key={w.id} value={w.id}>{w.firstName} {w.lastName} {w.role?`(${w.role})`:""} — {w.status}</option>)}</select>
            <input className="border rounded px-2 py-1" placeholder="Role on project (optional)" value={assignForm.role} onChange={e=>setAssignForm({...assignForm,role:e.target.value})} />
            <div className="grid grid-cols-2 gap-2"><input type="date" className="border rounded px-2 py-1" value={assignForm.startDate} onChange={e=>setAssignForm({...assignForm,startDate:e.target.value})} /><input type="date" className="border rounded px-2 py-1" value={assignForm.endDate} onChange={e=>setAssignForm({...assignForm,endDate:e.target.value})} placeholder="End date (optional)" /></div>
            <label className="text-xs"><input type="checkbox" checked={assignForm.replaceActive} onChange={e=>setAssignForm({...assignForm,replaceActive:e.target.checked})} /> Replace this worker's existing active assignment <b>on this project only</b> (preserves history). Does not affect other projects.</label>
            <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={doAssign}>Assign worker</button>
          </div> : <p className="text-sm text-stone-600 mb-2">Assignment actions require authorized contractor/admin access.</p>}
          <h4 className="font-medium text-sm mb-1">Active assignments</h4>
          {active.length===0 ? <p className="text-sm">No active assignments.</p> : <ul className="space-y-1 text-sm">{active.map((a:any)=>{ const wl=workerWorkload(a.workerId); const multi=(wl?.assignments||[]).filter((x:any)=>x.isActive).length>1; return <li key={a.id} className="border rounded p-2"><div className="flex justify-between gap-2"><div><Link className="underline font-medium" to={`/contractor/team/workers/${encodeURIComponent(a.workerId)}`}>{a.Worker?.firstName} {a.Worker?.lastName}</Link> — {a.role||a.Worker?.role||"—"} {multi?<span className="text-xs text-amber-700 ml-1">multi-project</span>:null}<div className="text-xs text-stone-500">Start {String(a.startDate||"").slice(0,10)}{a.endDate?` · End ${String(a.endDate).slice(0,10)}`:""} · assignment {a.id}</div></div>{canManage && <button className="border rounded px-2 py-0.5 text-xs h-fit" onClick={()=>void doEndAssignment(a.id)}>End</button>}</div></li>; })}</ul>}
          <h4 className="font-medium text-sm mt-3 mb-1">Assignment history</h4>
          {history.length===0 ? <p className="text-sm text-stone-600">No ended assignments.</p> : <ul className="space-y-1 text-xs">{history.slice(0,15).map((a:any)=>(<li key={a.id}>{a.Worker?.firstName} {a.Worker?.lastName} — ended {a.endDate?String(a.endDate).slice(0,10):"—"} (kept)</li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Tasks</h3>
          <div className="mb-2 space-y-1">
            <input className="w-full rounded border px-2 py-1" placeholder="Title" value={taskForm.title} onChange={e=>setTaskForm({...taskForm,title:e.target.value})} />
            <input className="w-full rounded border px-2 py-1" placeholder="Description" value={taskForm.description} onChange={e=>setTaskForm({...taskForm,description:e.target.value})} />
            {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={createNewTask}>Create Task</button>}
          </div>
          {tasks.length===0 ? <p>No tasks.</p> : <ul className="space-y-1">{tasks.map((t:any)=>(<li key={t.id}>{t.title} - {t.status}</li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Attendance (authorized)</h3>
          <div className="mb-2 grid gap-2 text-sm">
            <input type="date" className="rounded border px-2 py-1" value={attForm.date} onChange={e=>setAttForm({...attForm,date:e.target.value})} />
            <select className="rounded border px-2 py-1" value={attForm.workerId} onChange={e=>setAttForm({...attForm,workerId:e.target.value})}><option value="">Select worker</option>{(active.length?active.map((a:any)=>a.Worker).filter(Boolean):eligible).map((w:any)=><option key={w.id} value={w.id}>{w.firstName} {w.lastName}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><select className="rounded border px-2 py-1" value={attForm.status} onChange={e=>setAttForm({...attForm,status:e.target.value})}>{["PRESENT","ABSENT","HALF_DAY","OVERTIME"].map(s=><option key={s} value={s}>{s}</option>)}</select><input className="rounded border px-2 py-1" placeholder="Hours (optional)" value={attForm.hoursWorked} onChange={e=>setAttForm({...attForm,hoursWorked:e.target.value})} /></div>
            <input className="rounded border px-2 py-1" placeholder="Notes / correction reason (optional)" value={attForm.notes} onChange={e=>setAttForm({...attForm,notes:e.target.value})} />
            {canManage && <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={recordAtt}>Record / correct attendance</button>}
          </div>
          <button className="text-xs underline mb-2" onClick={()=>void load()}>Refresh for selected date</button>
          {attendance.length===0 ? <p className="text-sm">No attendance recorded for selected date.</p> : <ul className="space-y-1 text-sm">{attendance.map((a:any)=>(<li key={a.id}><Link className="underline" to={`/contractor/team/workers/${encodeURIComponent(a.workerId)}`}>{a.Worker?.firstName} {a.Worker?.lastName}</Link> — {a.status} {a.hoursWorked!=null?`(${a.hoursWorked}h)`:''}{a.notes?` — ${a.notes}`:''}</li>))}</ul>}
          <p className="text-xs text-stone-500 mt-2">Attendance history is preserved; corrections upsert by worker/project/date. Attendance never infers activity completion.</p>
        </Card>
      </div>
      {canManage && workload ? <Card>
        <h3 className="mb-2 text-lg font-semibold">Worker workload & programme responsibilities (informational)</h3>
        {(workload.conflicts||[]).length ? <ul className="text-sm space-y-1 mb-2">{(workload.conflicts||[]).filter((c:any)=>(c.projects||[]).some((p:any)=>String(p.projectId)===String(projectId)) || (c.workerId && active.some((a:any)=>String(a.workerId)===String(c.workerId)))).map((c:any,i:number)=><li key={i}><b>{c.workerName}</b> — {c.message}</li>)}</ul> : <p className="text-sm text-stone-600">No workload warnings for workers currently active on this project.</p>}
        <div className="text-sm space-y-1">{active.map((a:any)=>{ const w=workerWorkload(a.workerId); const acts=(w?.programmeActivities||[]).filter((x:any)=>String(x.projectId)===String(projectId)); if(!acts.length) return null; return <div key={a.id} className="border-t pt-1"><b>{a.Worker?.firstName} {a.Worker?.lastName}</b>: {acts.slice(0,8).map((x:any)=>`${x.name}${x.status?` (${x.status}${x.actualProgress!=null?` ${x.actualProgress}%`:''})`:''}${x.overdue?' [overdue]':''}`).join('; ')}{projectId && <span> — <Link className="underline" to={`/projects/${projectId}/programme`}>programme</Link></span>}</div>; })}</div>
        <p className="text-xs text-stone-500 mt-2">{workload.note} Responsibility changes must use validated programme activity editing; approved baselines remain immutable.</p>
      </Card> : null}
    </section>
  );
}
