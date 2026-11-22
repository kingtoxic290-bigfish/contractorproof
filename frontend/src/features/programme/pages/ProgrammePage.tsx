import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { programmeExecutionApi } from "../../../services/programme-execution";
import { useAuth } from "../../../hooks/useAuth";
import { EvidenceAttach, EvidenceThumb } from "../../site-operations/components/EvidenceAttach";
import { apiRequest } from "../../../services/api/client";
import { addActivity, updateActivity, addDependency, recalculate } from "../api/programmePlanningApi";
import { listWorkers } from "../../workforce/api/workforceApi";

type Activity = { id: string; name: string; description?: string|null; durationDays: number; isMilestone?: boolean; isCritical?: boolean; parentId?: string|null; scheduledStart?: string | Date; scheduledFinish?: string | Date; startDate?: string | Date; finishDate?: string | Date; responsibleLabel?: string|null; earlyStart?: string|Date|null; lateFinish?: string|Date|null };

type Holiday = { id: string; date: string };
type CalendarException = { id: string; date: string; isWorking: boolean };

const DAY_MS = 86400000;
const parseDay = (v?: string|Date|null) => v ? new Date(typeof v === "string" ? v.slice(0,10)+"T00:00:00Z" : v) : null;
const fmtDay = (v?: string|Date|null) => { const d = parseDay(v); return d ? d.toISOString().slice(0,10) : "—"; };

export default function ProgrammePage() {
  const { projectId: routeProjectId } = useParams();
  const projectId = routeProjectId || new URLSearchParams(window.location.search).get("projectId") || "";
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<"day" | "week" | "month">("week");
  const [calendar, setCalendar] = useState<any>(null);
  const [tz, setTz] = useState("UTC");
  const [workingDays, setWorkingDays] = useState("1,2,3,4,5");
  const [holidayDate, setHolidayDate] = useState("");
  const [exceptionDate, setExceptionDate] = useState("");
  const [exceptionWorking, setExceptionWorking] = useState("false");
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);
  const [editingHolidayDate, setEditingHolidayDate] = useState("");
  const [editingExceptionId, setEditingExceptionId] = useState<string | null>(null);
  const [editingExceptionDate, setEditingExceptionDate] = useState("");
  const [editingExceptionWorking, setEditingExceptionWorking] = useState("false");

  // Phase 2C.1 execution
  const [execution, setExecution] = useState<any>(null);
  const [execError, setExecError] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [history, setHistory] = useState<any>(null);
  const [progressForm, setProgressForm] = useState<any>({ status: "IN_PROGRESS", percentComplete: 0, actualStartDate: "", actualFinishDate: "", remainingDurationDays: "", progressNote: "", delayHoldReason: "", correctionReason: "" });
  const [progressEvidence, setProgressEvidence] = useState<any[]>([]);
  const [savingProgress, setSavingProgress] = useState(false);
  const { hasRole, user } = useAuth();
  const canEditProgress = hasRole("CONTRACTOR"); // backend: assigned contractor + project membership enforced

  // Planning UX state (additive)
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [responsibleFilter, setResponsibleFilter] = useState("");
  const [workers, setWorkers] = useState<any[]>([]);
  const [actForm, setActForm] = useState<any>({ id: null, name: "", description: "", durationDays: 1, isMilestone: false, parentId: "", dependsOn: "", depType: "FS", responsibleLabel: "" });
  const [savingAct, setSavingAct] = useState(false);

  const reloadProgramme = async () => {
    if (!projectId) return;
    setLoading(true); setError(null);
    try {
      const d = await apiRequest<any>(`/programme/project/${encodeURIComponent(projectId)}`);
      setData(d);
      if (d?.id) {
        apiRequest<any>(`/programme/${d.id}/calendar`).then((c:any) => { setCalendar(c); if (c) { setTz(c.timezone ?? "UTC"); setWorkingDays((c.workingDays ?? []).join(",")); } }).catch(() => {});
        if (d.status === "APPROVED") programmeExecutionApi.getProjectExecution(d.id).then(setExecution).catch((e:any) => setExecError(String(e.message || e)));
        else setExecution(null);
      }
    } catch (e:any) { setError(String(e?.message || e)); }
    finally { setLoading(false); }
  };

  useEffect(() => {
    if (!projectId) { setError("Missing projectId"); setLoading(false); return; }
    void reloadProgramme();
  }, [projectId]);

  useEffect(() => {
    const cid = (user as any)?.contractorId || (user as any)?.contractor?.id;
    if (cid && hasRole("CONTRACTOR")) listWorkers(cid).then((r:any)=>setWorkers(r?.data?.workers||r?.workers||[])).catch(()=>{});
  }, [user, hasRole]);

  const reloadExecution = async () => {
    if (!data?.id) return;
    try { setExecution(await programmeExecutionApi.getProjectExecution(data.id)); setExecError(null); } catch (e: any) { setExecError(String(e.message || e)); }
  };

  const openActivityHistory = async (activityId: string) => {
    if (!data?.id) return;
    setSelectedActivityId(activityId);
    try { setHistory(await programmeExecutionApi.getActivityHistory(data.id, activityId)); } catch (e: any) { setHistory({ error: String(e.message || e) }); }
  };

  const submitProgress = async () => {
    if (!data?.id || !selectedActivityId || savingProgress) return;
    setSavingProgress(true);
    try {
      await programmeExecutionApi.recordProgress(data.id, selectedActivityId, {
        status: progressForm.status,
        percentComplete: Number(progressForm.percentComplete),
        actualStartDate: progressForm.actualStartDate || null,
        actualFinishDate: progressForm.actualFinishDate || null,
        remainingDurationDays: progressForm.remainingDurationDays === "" ? null : Number(progressForm.remainingDurationDays),
        progressNote: progressForm.progressNote || null,
        delayHoldReason: progressForm.delayHoldReason || null,
        correctionReason: progressForm.correctionReason || null,
        evidence: progressEvidence,
      });
      await reloadExecution();
      await openActivityHistory(selectedActivityId);
      setProgressForm({ ...progressForm, progressNote: "", delayHoldReason: "", correctionReason: "" });
      setProgressEvidence([]);
    } catch (e: any) {
      setExecError(String(e.message || e));
    } finally {
      setSavingProgress(false);
    }
  };

  const saveCalendar = async () => {
    if (!data?.id) return;
    await fetch(`/api/v1/programme/${data.id}/calendar`, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ timezone: tz, workingDays: workingDays.split(",").map((x) => Number(x.trim())).filter((n) => !isNaN(n)) }) });
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };

  const addHoliday = async () => {
    if (!calendar?.id || !holidayDate) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/holidays`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: holidayDate }) });
    setHolidayDate("");
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };

  const startEditHoliday = (h: Holiday) => { setEditingHolidayId(h.id); setEditingHolidayDate(h.date?.slice(0,10) || ""); };
  const cancelEditHoliday = () => { setEditingHolidayId(null); setEditingHolidayDate(""); };
  const saveEditHoliday = async () => {
    if (!calendar?.id || !editingHolidayId || !editingHolidayDate) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/holidays`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingHolidayId, date: editingHolidayDate }) }).catch(async () => {
      await fetch(`/api/v1/programme/calendars/${calendar.id}/holidays/${editingHolidayId}`, { method: "DELETE", credentials: "include" });
      await fetch(`/api/v1/programme/calendars/${calendar.id}/holidays`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: editingHolidayDate }) });
    });
    cancelEditHoliday();
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };
  const deleteHoliday = async (holidayId: string) => {
    if (!calendar?.id) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/holidays/${holidayId}`, { method: "DELETE", credentials: "include" });
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };
  const addException = async () => {
    if (!calendar?.id || !exceptionDate) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/exceptions`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: exceptionDate, isWorking: exceptionWorking === "true" }) });
    setExceptionDate("");
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };
  const startEditException = (e: CalendarException) => { setEditingExceptionId(e.id); setEditingExceptionDate(e.date?.slice(0,10) || ""); setEditingExceptionWorking(e.isWorking ? "true" : "false"); };
  const cancelEditException = () => { setEditingExceptionId(null); setEditingExceptionDate(""); setEditingExceptionWorking("false"); };
  const saveEditException = async () => {
    if (!calendar?.id || !editingExceptionId || !editingExceptionDate) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/exceptions`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: editingExceptionId, date: editingExceptionDate, isWorking: editingExceptionWorking === "true" }) }).catch(async () => {
      await fetch(`/api/v1/programme/calendars/${calendar.id}/exceptions/${editingExceptionId}`, { method: "DELETE", credentials: "include" });
      await fetch(`/api/v1/programme/calendars/${calendar.id}/exceptions`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date: editingExceptionDate, isWorking: editingExceptionWorking === "true" }) });
    });
    cancelEditException();
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };
  const deleteException = async (exceptionId: string) => {
    if (!calendar?.id) return;
    await fetch(`/api/v1/programme/calendars/${calendar.id}/exceptions/${exceptionId}`, { method: "DELETE", credentials: "include" });
    fetch(`/api/v1/programme/${data.id}/calendar`, { credentials: "include" }).then((r) => r.json()).then((c) => setCalendar(c)).catch(() => {});
  };

  if (loading) return <div className="p-4">Loading programme…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">No programme found.</div>;

  const activities: Activity[] = data.activities ?? [];
  const scheduled = data.scheduledActivities ?? [];
  const execByActivity = new Map<string, any>((execution?.activities || []).map((a: any) => [String(a.activityId), a]));

  const getStart = (a: Activity) => {
    const s = a.scheduledStart || a.startDate || (scheduled.find((x: any) => x.id === a.id)?.start || scheduled.find((x: any) => x.id === a.id)?.es);
    return s ? new Date(s) : null;
  };
  const getFinish = (a: Activity) => {
    const f = a.scheduledFinish || a.finishDate || (scheduled.find((x: any) => x.id === a.id)?.finish || scheduled.find((x: any) => x.id === a.id)?.ef);
    return f ? new Date(f) : null;
  };
  const todayIso = new Date().toISOString().slice(0,10);
  const isApproved = data.status === "APPROVED";
  const canPlan = !isApproved && hasRole("CONTRACTOR"); // draft edits; approved baselines use revisions (no silent baseline changes)
  const execStatus = (a: Activity) => String(execByActivity.get(String(a.id))?.status || "NOT_STARTED");
  const isOverdue = (a: Activity) => { const f=getFinish(a); return !!(f && f.toISOString().slice(0,10) < todayIso && execStatus(a) !== "COMPLETED"); };
  const visibleActivities = activities.filter((a) => {
    if (search && !`${a.name} ${a.description||""}`.toLowerCase().includes(search.toLowerCase())) return false;
    if (statusFilter && execStatus(a) !== statusFilter) return false;
    if (responsibleFilter && String((a as any).responsibleLabel||"") !== responsibleFilter) return false;
    return true;
  }).sort((a,b)=> a.name.localeCompare(b.name));
  const parentName = (id?: string|null) => activities.find(x=>x.id===id)?.name || "";
  const minStart = activities.map(getStart).filter(Boolean).map(d=>d!.getTime()).sort((a,b)=>a-b)[0];
  const timelineStart = minStart ? new Date(minStart) : (data.startDate ? new Date(data.startDate) : new Date());
  const dayPx = zoom === "day" ? 18 : zoom === "week" ? 6 : 2.5;
  const xFor = (d: Date|null) => d ? Math.max(0, Math.round((d.getTime()-timelineStart.getTime())/DAY_MS)*dayPx) : 0;

  const saveActivity = async () => {
    if (!data?.id || savingAct) return;
    if (isApproved) { setError("Approved programmes are edited through programme revisions. Open Revisions to propose changes; the approved baseline stays unchanged."); return; }
    setSavingAct(true); setError(null);
    try {
      const payload: any = { name: actForm.name, description: actForm.description||null, durationDays: Number(actForm.durationDays||0), isMilestone: !!actForm.isMilestone, parentId: actForm.parentId || null, responsibleLabel: actForm.responsibleLabel || null, responsibleWorkerId: actForm.responsibleWorkerId || null };
      if (actForm.id) await updateActivity(actForm.id, payload);
      else {
        const created: any = await addActivity(data.id, payload);
        if (actForm.dependsOn && created?.id) await addDependency(data.id, { predecessorId: actForm.dependsOn, successorId: created.id, type: actForm.depType || "FS", offsetWorkingDays: 0 }).catch(()=>{});
      }
      await recalculate(data.id, {}).catch(()=>{});
      await reloadProgramme();
      setActForm({ id:null, name:"", description:"", durationDays:1, isMilestone:false, parentId:"", dependsOn:"", depType:"FS", responsibleLabel:"", responsibleWorkerId:"" });
    } catch (e:any) { setError(String(e?.message||e)); }
    finally { setSavingAct(false); }
  };
  const removeActivity = async (activityId: string) => {
    if (isApproved) { setError("Approved programmes cannot be changed directly. Use programme revisions."); return; }
    if (!confirm("Remove this activity? Linked dependencies may also be removed.")) return;
    try { await apiRequest(`/programme/activities/${encodeURIComponent(activityId)}`, { method: "DELETE" }); await reloadProgramme(); } catch (e:any) { setError(String(e?.message||e)); }
  };

  const overdueCount = activities.filter(isOverdue).length;
  return (
    <div className="p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Project programme</h1>
          <div className="text-sm text-gray-600">Status: {data.status}{isApproved ? " (approved baseline protected — changes go through Revisions)" : ""} · Activities: {activities.length} · Overdue: {overdueCount} · Unassigned: {activities.filter(a=>!(a as any).responsibleLabel && !(a as any).responsibleWorkerId).length}</div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <a className="border rounded px-2 py-1" href={`/projects/${projectId}/planning`}>Planning summary</a>
          <a className="border rounded px-2 py-1" href={`/projects/${projectId}/calendar`}>Calendar</a>
          <a className="border rounded px-2 py-1" href={`/my-tasks`}>My tasks</a>
          {(["day", "week", "month"] as const).map((z) => (<button key={z} onClick={() => setZoom(z)} className={`px-2 py-1 border rounded ${zoom === z ? "bg-blue-600 text-white" : ""}`}>Gantt {z}</button>))}
        </div>
      </div>
      {isApproved ? <div className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">This programme is approved. The approved baseline is not changed directly. Use <b>Programme revisions</b> to propose schedule changes; progress updates remain append-only with correction reasons where required.</div> : null}
      {data.status === "APPROVED" && (
        <div className="border rounded p-3 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Execution & Progress (planned vs actual)</h2>
            <button className="px-2 py-1 border rounded text-sm" onClick={reloadExecution}>Refresh</button>
          </div>
          {execError ? <div className="text-sm text-red-600">{execError}</div> : null}
          {execution?.summary ? (
            <div className="text-sm">Summary: {execution.summary.completed}/{execution.summary.total} completed, {execution.summary.inProgress} in progress, avg {execution.summary.averagePercentComplete}%</div>
          ) : <div className="text-sm text-gray-600">No execution data yet.</div>}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left"><th className="p-1">Activity</th><th className="p-1">Planned start/finish</th><th className="p-1">Actual start/finish</th><th className="p-1">% / Status</th><th className="p-1">Variance (days)</th><th className="p-1">Actions</th></tr></thead>
              <tbody>
                {(execution?.activities || activities.map((a)=>({ activityId:a.id, name:a.name, plannedStartDate:getStart(a), plannedFinishDate:getFinish(a), actualStartDate:null, actualFinishDate:null, percentComplete:0, status:'NOT_STARTED', startVarianceCalendarDays:null, finishVarianceCalendarDays:null }))).map((a:any)=> (
                  <tr key={a.activityId} className="border-b">
                    <td className="p-1">{a.name}</td>
                    <td className="p-1">{a.plannedStartDate ? new Date(a.plannedStartDate).toISOString().slice(0,10) : "-"} → {a.plannedFinishDate ? new Date(a.plannedFinishDate).toISOString().slice(0,10) : "-"}</td>
                    <td className="p-1">{a.actualStartDate ? new Date(a.actualStartDate).toISOString().slice(0,10) : "-"} → {a.actualFinishDate ? new Date(a.actualFinishDate).toISOString().slice(0,10) : "-"}</td>
                    <td className="p-1">{a.percentComplete ?? 0}% / {a.status}</td>
                    <td className="p-1">S:{a.startVarianceCalendarDays ?? "-"} F:{a.finishVarianceCalendarDays ?? "-"}</td>
                    <td className="p-1"><button className="underline" onClick={()=>openActivityHistory(a.activityId)}>History</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {selectedActivityId && (
            <div className="border rounded p-2 space-y-2">
              <h3 className="font-medium text-sm">Activity progress — {selectedActivityId}</h3>
              {canEditProgress && (
                <div className="grid grid-cols-4 gap-2 text-xs">
                  <select className="border p-1" value={progressForm.status} onChange={(e)=>setProgressForm({...progressForm,status:e.target.value})}>{["NOT_STARTED","IN_PROGRESS","ON_HOLD","COMPLETED"].map(s=><option key={s} value={s}>{s}</option>)}</select>
                  <input className="border p-1" type="number" min={0} max={100} value={progressForm.percentComplete} onChange={(e)=>setProgressForm({...progressForm,percentComplete:e.target.value})} placeholder="%" />
                  <input className="border p-1" type="date" value={progressForm.actualStartDate} onChange={(e)=>setProgressForm({...progressForm,actualStartDate:e.target.value})} />
                  <input className="border p-1" type="date" value={progressForm.actualFinishDate} onChange={(e)=>setProgressForm({...progressForm,actualFinishDate:e.target.value})} />
                  <input className="border p-1 col-span-2" placeholder="Progress note" value={progressForm.progressNote} onChange={(e)=>setProgressForm({...progressForm,progressNote:e.target.value})} />
                  <input className="border p-1" placeholder="Delay/hold reason" value={progressForm.delayHoldReason} onChange={(e)=>setProgressForm({...progressForm,delayHoldReason:e.target.value})} />
                  <input className="border p-1" placeholder="Correction reason (if reducing)" value={progressForm.correctionReason} onChange={(e)=>setProgressForm({...progressForm,correctionReason:e.target.value})} />
                  {data?.projectId ? <div className="col-span-2"><EvidenceAttach projectId={data.projectId} label="Attach photos/documents to this progress update" onAttached={(l)=>setProgressEvidence(p=>[...p,...l])} />{progressEvidence.map((e:any)=><EvidenceThumb key={e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName}/>)}</div> : null}
                  <button className="px-2 py-1 bg-blue-600 text-white rounded disabled:opacity-50" disabled={savingProgress} onClick={submitProgress}>{savingProgress?"Saving...":"Record progress"}</button>
                </div>
              )}
              <div className="text-xs">
                <div className="font-medium">History</div>
                {history?.error ? <div className="text-red-600">{history.error}</div> : (
                  <ul className="space-y-1">{(history?.history||[]).map((h:any)=>(<li key={h.id} className="border-b">{new Date(h.reportedAt).toLocaleString()} — {h.status} {h.percentComplete}% {h.isCorrection?"(correction)":""} {h.progressNote||""} {h.delayHoldReason?`[${h.delayHoldReason}]`:""} {(h.evidenceLinks||[]).map((e:any)=><EvidenceThumb key={e.id||e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName}/>) }</li>))}</ul>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="border rounded p-3 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-medium">Activities (simple)</h2><div className="text-xs text-gray-600">Finish dates are calculated by the programme schedule.</div></div>
          <div className="flex flex-wrap gap-2 text-sm">
            <input className="border rounded px-2 py-1" placeholder="Search activities" value={search} onChange={e=>setSearch(e.target.value)} />
            <select className="border rounded px-2 py-1" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All statuses</option>{["NOT_STARTED","IN_PROGRESS","ON_HOLD","COMPLETED"].map(s=><option key={s} value={s}>{s.replace("_"," ")}</option>)}</select>
            <select className="border rounded px-2 py-1" value={responsibleFilter} onChange={e=>setResponsibleFilter(e.target.value)}><option value="">All responsible</option>{Array.from(new Set(activities.map(a=>String((a as any).responsibleLabel||"")).filter(Boolean))).map(r=><option key={r} value={r}>{r}</option>)}</select>
          </div>
          {canPlan ? (
            <div className="border rounded p-2 space-y-2 bg-gray-50">
              <div className="font-medium text-sm">{actForm.id ? "Edit activity" : "Add activity"}</div>
              <div className="grid md:grid-cols-2 gap-2 text-sm">
                <input className="border rounded p-2" placeholder="Activity name" value={actForm.name} onChange={e=>setActForm({...actForm,name:e.target.value})} />
                <input className="border rounded p-2" type="number" min={0} placeholder="Duration (working days)" value={actForm.durationDays} onChange={e=>setActForm({...actForm,durationDays:e.target.value})} />
                <input className="border rounded p-2 md:col-span-2" placeholder="Description (optional)" value={actForm.description} onChange={e=>setActForm({...actForm,description:e.target.value})} />
                <input className="border rounded p-2" placeholder="Responsible person (name/label)" value={actForm.responsibleLabel} onChange={e=>setActForm({...actForm,responsibleLabel:e.target.value})} />
                <select className="border rounded p-2" value={actForm.responsibleWorkerId||""} onChange={e=>{ const id=e.target.value; const w=workers.find((x:any)=>String(x.id)===id); setActForm({...actForm,responsibleWorkerId:id,responsibleLabel: id?(w?`${w.firstName||""} ${w.lastName||""}`.trim()||w.name||w.email||id:actForm.responsibleLabel):actForm.responsibleLabel}); }}><option value="">No linked worker record</option>{workers.map((w:any)=><option key={w.id} value={w.id}>{w.firstName||w.name||"Worker"} {w.lastName||""} {w.role?`(${w.role})`:""}</option>)}</select>
                <select className="border rounded p-2 md:col-span-2" value={actForm.parentId} onChange={e=>setActForm({...actForm,parentId:e.target.value})}><option value="">No section/group (WBS)</option>{activities.map(a=><option key={a.id} value={a.id}>Under: {a.name}</option>)}</select>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!actForm.isMilestone} onChange={e=>setActForm({...actForm,isMilestone:e.target.checked, durationDays: e.target.checked?0:actForm.durationDays})} /> Milestone</label>
              </div>
              <details><summary className="text-sm cursor-pointer">Advanced settings (depends on / dependency type)</summary>
                <div className="grid md:grid-cols-2 gap-2 mt-2 text-sm"><select className="border rounded p-2" value={actForm.dependsOn} onChange={e=>setActForm({...actForm,dependsOn:e.target.value})} disabled={!!actForm.id}><option value="">No predecessor (new activity only)</option>{activities.map(a=><option key={a.id} value={a.id}>Depends on: {a.name}</option>)}</select><select className="border rounded p-2" value={actForm.depType} onChange={e=>setActForm({...actForm,depType:e.target.value})} disabled={!!actForm.id}>{["FS","SS","FF","SF"].map(t=><option key={t} value={t}>{t}</option>)}</select><div className="text-xs text-gray-600 md:col-span-2">Dates/dependency math are calculated by the existing scheduling engine. Lag/lead can be managed through dependency APIs/advanced workflows where available.</div></div>
              </details>
              <div className="flex gap-2"><button className="bg-blue-600 text-white rounded px-3 py-2 text-sm disabled:opacity-50" disabled={savingAct || !actForm.name.trim()} onClick={()=>void saveActivity()}>{savingAct?"Saving...":actForm.id?"Save activity":"Add activity"}</button>{actForm.id ? <button className="border rounded px-3 py-2 text-sm" onClick={()=>setActForm({ id:null, name:"", description:"", durationDays:1, isMilestone:false, parentId:"", dependsOn:"", depType:"FS", responsibleLabel:"" })}>Cancel</button> : null}</div>
            </div>
          ) : <div className="text-sm text-gray-600">{isApproved ? "Use programme revisions for schedule changes. Progress updates are available below when the programme is approved." : "Activity planning is available to the assigned contractor while the programme is in draft/submission workflow (backend-enforced)."}</div>}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead><tr className="border-b text-left"><th className="p-1">Activity</th><th className="p-1">Responsible</th><th className="p-1">Start</th><th className="p-1">Finish</th><th className="p-1">Duration</th><th className="p-1">Progress</th><th className="p-1">Actions</th></tr></thead>
              <tbody>
                {visibleActivities.map((a)=>{
                  const ex = execByActivity.get(String(a.id)); const overdue=isOverdue(a); const parent = parentName((a as any).parentId);
                  return (<tr key={a.id} className={`border-b ${overdue?"bg-red-50":""} ${a.isCritical?"text-red-700":""}`}>
                    <td className="p-1"><button className="underline text-left" onClick={()=>setSelectedActivityId(a.id)}>{parent?`↳ ${a.name}`:a.name}</button>{a.isMilestone?" ◆":""}{parent?<div className="text-[11px] text-gray-500">Section: {parent}</div>:null}</td>
                    <td className="p-1">{String((a as any).responsibleLabel||"—")}</td>
                    <td className="p-1">{fmtDay(getStart(a))}</td>
                    <td className="p-1">{fmtDay(getFinish(a))}{overdue?<span className="ml-1 text-red-700">overdue</span>:null}</td>
                    <td className="p-1">{a.isMilestone?0:a.durationDays}d</td>
                    <td className="p-1">{ex?.percentComplete ?? 0}% {String(ex?.status||"NOT_STARTED").replace("_"," ")}</td>
                    <td className="p-1 space-x-2">{canPlan?<button className="underline" onClick={()=>setActForm({ id:a.id, name:a.name, description:(a as any).description||"", durationDays:a.durationDays, isMilestone:!!a.isMilestone, parentId:(a as any).parentId||"", dependsOn:"", depType:"FS", responsibleLabel:(a as any).responsibleLabel||"" })}>Edit</button>:null}{canPlan?<button className="underline text-red-700" onClick={()=>void removeActivity(a.id)}>Remove</button>:null}{isApproved?<button className="underline" onClick={()=>void openActivityHistory(a.id)}>History</button>:null}</td>
                  </tr>);
                })}
              </tbody>
            </table>
            {visibleActivities.length===0 ? <div className="text-sm text-gray-600 p-2">No activities match the current filters.</div> : null}
          </div>
        </div>
        <div className="border rounded p-3 space-y-2 overflow-auto">
          <h2 className="font-medium">Gantt chart</h2>
          <div className="text-xs text-gray-600">Planned bars come from the schedule. Progress/actual dates are shown when execution records exist. Drag-and-drop date editing is intentionally not enabled; use revisions and schedule APIs.</div>
          <svg width={Math.max(600, Math.round(120*dayPx + activities.length*4))} height={Math.max(60, activities.length * 28 + 30)}>
            {(()=>{ const todayX=xFor(new Date()); return <g><line x1={180+todayX} y1={0} x2={180+todayX} y2={activities.length*28+20} stroke="#0ea5e9" strokeDasharray="4 3" /><text x={182+todayX} y={10} fontSize="10" fill="#0369a1">Today</text></g>; })()}
            {activities.map((a, i) => {
              const s=getStart(a); const f=getFinish(a); const y=i*28+18; const x=180+xFor(s); const w=f&&s?Math.max(6, Math.round((f.getTime()-s.getTime())/DAY_MS + (a.isMilestone?0:1))*dayPx):Math.max(6, a.durationDays*dayPx);
              const ex=execByActivity.get(String(a.id)); const pct=Math.max(0,Math.min(100,Number(ex?.percentComplete||0))); const overdue=isOverdue(a); const plannedColor=a.isCritical?"#ef4444":overdue?"#dc2626":"#3b82f6";
              return (<g key={a.id} onClick={()=>setSelectedActivityId(a.id)} style={{cursor:"pointer"}}>
                <text x={2} y={y+9} fontSize="10" fill={overdue?"#b91c1c":"#111827"}>{a.name.length>28?a.name.slice(0,27)+"…":a.name}{a.isMilestone?" ◆":""}</text>
                {a.isMilestone ? <polygon points={`${x},${y+7} ${x+7},${y} ${x+14},${y+7} ${x+7},${y+14}`} fill={plannedColor} /> : <rect x={x} y={y} width={w} height={14} fill={plannedColor} opacity={0.85} rx={2} />}
                {!a.isMilestone && pct>0 ? <rect x={x} y={y} width={Math.max(2, Math.round(w*pct/100))} height={14} fill="#16a34a" opacity={0.75} rx={2} /> : null}
                {ex?.actualStartDate ? <title>{`Planned ${fmtDay(s)}–${fmtDay(f)}; Actual ${fmtDay(ex.actualStartDate)}–${fmtDay(ex.actualFinishDate)}; ${pct}% ${ex.status||""}`}</title> : <title>{`Planned ${fmtDay(s)}–${fmtDay(f)}${a.isCritical?"; critical":""}${overdue?"; overdue":""}`}</title>}
              </g>);
            })}
            {(data.dependencies ?? []).map((d: any, idx: number) => {
              const pi = activities.findIndex((a) => a.id === d.predecessorId); const si = activities.findIndex((a) => a.id === d.successorId);
              if (pi < 0 || si < 0) return null;
              const p = activities[pi], s = activities[si]; const ps=getStart(p), pf=getFinish(p), ss=getStart(s), sf=getFinish(s);
              if (!ps||!pf||!ss||!sf) return null;
              const py=pi*28+25, sy=si*28+25;
              const x1=180+xFor(pf), y1=py, x2=180+xFor(ss), y2=sy;
              return <path key={`dep-${idx}`} d={`M ${x1} ${y1} L ${x1+8} ${y1} L ${x1+8} ${y2} L ${x2} ${y2}`} fill="none" stroke="#6b7280" strokeWidth={1} markerEnd="url(#arrow)" />;
            })}
            <defs><marker id="arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6 Z" fill="#6b7280" /></marker></defs>
          </svg>
          {selectedActivityId ? (()=>{ const a=activities.find(x=>x.id===selectedActivityId); if(!a) return null; const ex=execByActivity.get(String(a.id)); return <div className="border rounded p-2 text-sm"><div className="font-medium">Activity details</div><div><b>{a.name}</b>{a.isMilestone?" (milestone)":""}</div><div>Planned: {fmtDay(getStart(a))} to {fmtDay(getFinish(a))} · Duration: {a.durationDays} day(s)</div><div>Responsible: {String((a as any).responsibleLabel||"—")}</div><div>Status: {String(ex?.status||"NOT_STARTED").replace("_"," ")} · Progress: {ex?.percentComplete ?? 0}%{isOverdue(a)?" · overdue":""}{a.isCritical?" · critical":""}</div><div>Actual: {fmtDay(ex?.actualStartDate)} to {fmtDay(ex?.actualFinishDate)}</div>{a.description?<div className="text-gray-700">{String(a.description)}</div>:null}</div>; })() : <div className="text-sm text-gray-600">Select an activity in the table or chart to see details.</div>}
        </div>
      </div>
      <div className="border rounded p-2 space-y-2">
        <h2 className="font-medium">Calendar</h2>
        <div className="flex gap-2 items-center flex-wrap">
          <label>Timezone</label><input value={tz} onChange={(e) => setTz(e.target.value)} className="border px-2 py-1" />
          <label>Working days</label><input value={workingDays} onChange={(e) => setWorkingDays(e.target.value)} className="border px-2 py-1" />
          <button onClick={saveCalendar} className="px-2 py-1 bg-blue-600 text-white rounded">Save</button>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <input type="date" value={holidayDate} onChange={(e) => setHolidayDate(e.target.value)} className="border px-2 py-1" />
          <button onClick={addHoliday} className="px-2 py-1 border rounded">Add Holiday</button>
        </div>
        <div className="flex gap-2 items-center flex-wrap">
          <input type="date" value={exceptionDate} onChange={(e) => setExceptionDate(e.target.value)} className="border px-2 py-1" />
          <select value={exceptionWorking} onChange={(e) => setExceptionWorking(e.target.value)} className="border px-2 py-1"><option value="false">Non-working</option><option value="true">Working</option></select>
          <button onClick={addException} className="px-2 py-1 border rounded">Add Exception</button>
        </div>
        {calendar && <div className="text-sm text-gray-600">Holidays: {(calendar.holidays ?? []).length}, Exceptions: {(calendar.exceptions ?? []).length}</div>}
        {calendar?.holidays?.length > 0 && <ul className="text-sm">{calendar.holidays.map((h: any) => <li key={h.id} className="flex gap-2 items-center">{editingHolidayId === h.id ? (<><input type="date" value={editingHolidayDate} onChange={(e) => setEditingHolidayDate(e.target.value)} className="border px-1 py-0.5" /><button onClick={saveEditHoliday} className="text-blue-600">Save</button><button onClick={cancelEditHoliday} className="text-gray-600">Cancel</button></>) : (<><span>{h.date?.slice(0,10)}</span><button onClick={() => startEditHoliday(h)} className="text-blue-600">Edit</button><button onClick={() => deleteHoliday(h.id)} className="text-red-600">Delete</button></>)}</li>)}</ul>}
        {calendar?.exceptions?.length > 0 && <ul className="text-sm">{calendar.exceptions.map((e: any) => <li key={e.id} className="flex gap-2 items-center">{editingExceptionId === e.id ? (<><input type="date" value={editingExceptionDate} onChange={(ev) => setEditingExceptionDate(ev.target.value)} className="border px-1 py-0.5" /><select value={editingExceptionWorking} onChange={(ev) => setEditingExceptionWorking(ev.target.value)} className="border px-1 py-0.5"><option value="false">Non-working</option><option value="true">Working</option></select><button onClick={saveEditException} className="text-blue-600">Save</button><button onClick={cancelEditException} className="text-gray-600">Cancel</button></>) : (<><span>{e.date?.slice(0,10)} {e.isWorking ? "(work)" : "(off)"}</span><button onClick={() => startEditException(e)} className="text-blue-600">Edit</button><button onClick={() => deleteException(e.id)} className="text-red-600">Delete</button></>)}</li>)}</ul>}
      </div>
      <div className="border rounded p-2">
        <h2 className="font-medium mb-2">Comments</h2>
        <ul className="text-sm text-gray-600">{(data.comments ?? []).map((c: any) => <li key={c.id}>{c.body}</li>)}</ul>
      </div>
    </div>
  );
}
