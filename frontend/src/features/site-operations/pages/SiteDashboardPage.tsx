import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { recordActivityProgress } from "../../programme/api/programmePlanningApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";

function fmt(v: any) { if (!v) return "—"; try { return new Date(v).toISOString().slice(0,10); } catch { return String(v); } }
function statusLabel(s: string) { return String(s||"NOT_STARTED").replace(/_/g, " "); }

export function SiteDashboardPage() {
  const { projectId } = useParams();
  const [date, setDate] = useState(new Date().toISOString().slice(0,10));
  const [d, setD] = useState<any>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState<string|null>(null);
  const [progressTarget, setProgressTarget] = useState<any>(null);
  const [progressForm, setProgressForm] = useState<any>({ status: "IN_PROGRESS", percentComplete: 0, actualStartDate: "", actualFinishDate: "", progressNote: "", correctionReason: "" });
  const [evidence, setEvidence] = useState<AttachedLink[]>([]);
  const [saving, setSaving] = useState(false); const [saveMsg, setSaveMsg] = useState<string|null>(null);

  const load = async () => { if(!projectId) return; setLoading(true); setError(null); try { setD((await siteOpsApi.dashboard(projectId, date)).data.dashboard); } catch(e:any){ setError(String(e?.message||e)); } finally{ setLoading(false);} };
  useEffect(()=>{ void load(); }, [projectId, date]);

  const openProgress = (a: any) => {
    setSaveMsg(null); setEvidence([]); setProgressTarget(a);
    setProgressForm({ status: a.status === "NOT_STARTED" ? "IN_PROGRESS" : (a.status||"IN_PROGRESS"), percentComplete: a.percentComplete ?? 0, actualStartDate: a.actualStartDate ? fmt(a.actualStartDate) : "", actualFinishDate: a.actualFinishDate ? fmt(a.actualFinishDate) : "", progressNote: "", correctionReason: "" });
  };
  const submitProgress = async () => {
    if (!d?.programmeId || !progressTarget || saving) return;
    setSaving(true); setSaveMsg(null);
    try {
      const stableId = progressTarget.stableActivityId || progressTarget.activityId;
      await recordActivityProgress(d.programmeId, stableId, {
        status: progressForm.status,
        percentComplete: Number(progressForm.percentComplete),
        actualStartDate: progressForm.actualStartDate || undefined,
        actualFinishDate: progressForm.actualFinishDate || undefined,
        progressNote: progressForm.progressNote || undefined,
        correctionReason: progressForm.correctionReason || undefined,
        evidence: evidence.map(e=>({ evidenceId: e.evidenceId, fileName: e.fileName })),
      });
      setSaveMsg("Progress recorded (append-only). History preserved."); setProgressTarget(null); setEvidence([]);
      await load();
    } catch(e:any){ setSaveMsg(`Error: ${String(e?.message||e)}`); }
    finally { setSaving(false); }
  };

  const dw = d?.dailyWork || {}; const c = d?.counts||{}; const b = d?.briefing||{};
  const workRows = useMemo(()=>[
    ...(dw.plannedToday||[]).map((a:any)=>({...a, bucket: a.carriedOver ? "Carried over / planned today" : "Planned today"})),
    ...(dw.carriedOver||[]).map((a:any)=>({...a, bucket:"Carried over from earlier date"})),
    ...(dw.overdue||[]).filter((a:any)=>!(dw.plannedToday||[]).some((p:any)=>p.stableActivityId===a.stableActivityId)).map((a:any)=>({...a, bucket:"Overdue"})),
    ...(dw.blocked||[]).filter((a:any)=>!(dw.plannedToday||[]).some((p:any)=>p.stableActivityId===a.stableActivityId)).map((a:any)=>({...a, bucket:"Blocked / on hold"})),
  ], [dw]);

  if (loading) return <div>Loading daily operations…</div>;
  if (error) return <Card><p className="text-red-600">Error: {error}</p></Card>;

  return (
    <div className="space-y-4">
      <PageHeader title="Daily Operations" description="Coordinate the selected day using existing programme, workforce, diary, materials and follow-up records. Read-only aggregation; actions use existing workflows." actions={<div className="flex items-center gap-2"><input type="date" className="border rounded px-2 py-1" value={date} onChange={e=>setDate(e.target.value)} /><button className="border rounded px-2 py-1 text-sm" onClick={()=>void load()}>Refresh</button></div>} />

      <Card>
        <h3 className="font-semibold mb-2">Daily coordination summary</h3>
        <div className="grid gap-2 md:grid-cols-4 text-sm">
          <div>Planned activities: <b>{b.plannedActivities ?? c.plannedToday ?? 0}</b></div>
          <div>Completed/progressed today: <b>{b.completedOrProgressedToday ?? 0}</b></div>
          <div>Overdue/blocked: <b>{b.overdueOrBlocked ?? 0}</b></div>
          <div>Outstanding follow-ups: <b>{b.outstandingFollowUps ?? c.followUps ?? 0}</b></div>
          {d?.internal ? <><div>Workers present: <b>{b.workersPresent ?? "—"}</b></div><div>Workers absent: <b>{b.workersAbsent ?? "—"}</b></div></> : <div className="md:col-span-2 text-stone-600">Workforce details are contractor-private.</div>}
          <div>Materials needing attention: <b>{b.materialsNeedingAttention ?? c.materialsAttention ?? 0}</b></div>
          <div>Issues/corrective actions: <b>{b.openIssuesAndCorrective ?? 0}</b></div>
        </div>
        <p className="text-xs text-stone-500 mt-2">{b.note || "Derived from existing records and calculated indicators; not independently verified physical completion."}</p>
      </Card>

      <div className="grid gap-3 md:grid-cols-4 xl:grid-cols-6">
        {[ ["Planned today",c.plannedToday],["Overdue/delayed",c.overdueOrDelayed],["Blocked", (dw.blocked||[]).length],["Completed today",c.completedToday],["Open issues",c.openIssues],["Inspections",c.pendingInspections],["Corrective actions",c.correctiveActions],["Materials attention",c.materialsAttention],["Follow-ups",c.followUps],["Progress updates",c.progressUpdatesToday],["Evidence today",c.evidenceToday] ].map(([k,v])=> <Card key={String(k)}><div className="text-xs text-stone-600">{k}</div><div className="text-2xl font-semibold">{v ?? 0}</div></Card>)}
      </div>

      <Card>
        <div className="flex justify-between items-center mb-2"><h3 className="font-semibold">Daily work list</h3><div className="text-sm space-x-2"><Link className="underline" to={`/projects/${projectId}/programme`}>Programme</Link><Link className="underline" to="/my-tasks">My tasks</Link></div></div>
        <p className="text-sm text-stone-600 mb-2">Activities from the approved programme baseline and existing execution records. Approved baselines are not edited here. Completion here does not approve contractual milestones, payments, inspections, EOT, or completion applications.</p>
        {workRows.length ? (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-left border-b"><th className="py-1 pr-2">Bucket</th><th className="py-1 pr-2">WBS</th><th className="py-1 pr-2">Activity</th><th className="py-1 pr-2">Responsible</th><th className="py-1 pr-2">Plan</th><th className="py-1 pr-2">Status</th><th className="py-1 pr-2">Progress</th><th className="py-1 pr-2">Actions</th></tr></thead>
              <tbody>{workRows.map((a:any)=>(
                <tr key={a.stableActivityId} className="border-b align-top">
                  <td className="py-1 pr-2 text-xs">{a.bucket}</td>
                  <td className="py-1 pr-2 text-xs">{a.wbsRef||"—"}</td>
                  <td className="py-1 pr-2"><div><b>{a.name}</b>{a.isUnassigned? <span className="ml-1 text-xs text-amber-700">(unassigned)</span>:null}</div>{a.description?<div className="text-xs text-stone-600">{String(a.description).slice(0,120)}</div>:null}{a.durationDays!=null?<div className="text-xs text-stone-500">Duration: {a.durationDays}d</div>:null}</td>
                  <td className="py-1 pr-2 text-xs">{a.responsibleLabel||"—"}</td>
                  <td className="py-1 pr-2 text-xs">{fmt(a.plannedStart)}–{fmt(a.plannedFinish)}</td>
                  <td className="py-1 pr-2 text-xs">{statusLabel(a.status)}</td>
                  <td className="py-1 pr-2 text-xs">{a.percentComplete ?? 0}%</td>
                  <td className="py-1 pr-2 text-xs space-x-2 whitespace-nowrap">{d?.programmeId && d?.internal ? <button className="underline" onClick={()=>openProgress(a)}>Record progress</button> : null}<Link className="underline" to={`/projects/${projectId}/programme`}>Open</Link></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="text-sm text-stone-600">No activities found for this date from the approved programme baseline. Carried-over/overdue items also appear here when present. If no approved baseline exists, plan activities in Programme and complete the approval workflow.</p>}
        {saveMsg ? <p className={`text-sm mt-2 ${saveMsg.startsWith("Error")?"text-red-600":"text-green-700"}`}>{saveMsg}</p> : null}
        {progressTarget ? (
          <div className="mt-3 border rounded p-3 bg-stone-50 space-y-2">
            <div className="font-medium text-sm">Record progress — {progressTarget.name}</div>
            <p className="text-xs text-stone-600">Uses existing append-only progress workflow. Previous updates are preserved. Provide a correction reason when reducing progress.</p>
            <div className="grid md:grid-cols-3 gap-2 text-sm">
              <label>Status<select className="border rounded px-2 py-1 w-full" value={progressForm.status} onChange={e=>setProgressForm({...progressForm,status:e.target.value})}><option value="NOT_STARTED">Not started</option><option value="IN_PROGRESS">In progress</option><option value="BLOCKED">Blocked / on hold</option><option value="COMPLETED">Completed (work reported)</option></select></label>
              <label>Progress %<input type="number" min={0} max={100} className="border rounded px-2 py-1 w-full" value={progressForm.percentComplete} onChange={e=>setProgressForm({...progressForm,percentComplete:e.target.value})} /></label>
              <label>Actual start<input type="date" className="border rounded px-2 py-1 w-full" value={progressForm.actualStartDate} onChange={e=>setProgressForm({...progressForm,actualStartDate:e.target.value})} /></label>
              <label>Actual finish<input type="date" className="border rounded px-2 py-1 w-full" value={progressForm.actualFinishDate} onChange={e=>setProgressForm({...progressForm,actualFinishDate:e.target.value})} /></label>
              <label className="md:col-span-2">Progress note / work completed<textarea className="border rounded px-2 py-1 w-full" value={progressForm.progressNote} onChange={e=>setProgressForm({...progressForm,progressNote:e.target.value})} /></label>
              <label className="md:col-span-3">Correction reason (required if reducing progress)<input className="border rounded px-2 py-1 w-full" value={progressForm.correctionReason} onChange={e=>setProgressForm({...progressForm,correctionReason:e.target.value})} /></label>
            </div>
            {projectId ? <EvidenceAttach projectId={projectId} label="Attach supporting evidence (existing evidence service)" onAttached={(l)=>setEvidence(p=>[...p,...l])} /> : null}
            {evidence.length ? <div className="text-xs">Evidence: {evidence.map(e=><EvidenceThumb key={e.evidenceId} evidenceId={e.evidenceId} fileName={e.fileName} />)}</div> : null}
            <div className="flex gap-2"><button className="rounded bg-ms-primary px-3 py-1 text-white disabled:opacity-50" disabled={saving} onClick={()=>void submitProgress()}>{saving?"Saving…":"Save progress"}</button><button className="rounded border px-3 py-1" onClick={()=>setProgressTarget(null)}>Cancel</button></div>
          </div>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <div className="flex justify-between items-center mb-2"><h3 className="font-semibold">Workforce & attendance</h3><Link className="underline text-sm" to={`/projects/${projectId}/workforce`}>Workforce</Link></div>
          {d?.workforce ? <>
            <p className="text-sm">Assigned workers: {d.workforce.assignedWorkers}. Present: {d.workforce.attendanceSummary.present}, Absent: {d.workforce.attendanceSummary.absent}, Other: {d.workforce.attendanceSummary.other}.</p>
            {(d.attendanceRecords||[]).filter((a:any)=>a.status==="ABSENT").length ? <p className="text-sm text-amber-700 mt-1">Coordination concern: absent worker(s) recorded for this date. Work is not auto-reassigned.</p> : null}
            {(d.attendanceRecords||[]).length ? <ul className="text-sm mt-2 space-y-1">{d.attendanceRecords.slice(0,15).map((a:any)=><li key={a.id}>{a.workerName||a.workerId} — <b>{a.status}</b>{a.hoursWorked!=null?` (${a.hoursWorked}h)`:""}</li>)}</ul> : <p className="text-sm text-stone-600 mt-2">No attendance records for this date.</p>}
            <p className="text-xs text-stone-500 mt-2">Contractor-internal operational summary only; worker contact/private notes not exposed here. Responsibility changes for editable programme activities should use existing programme/workforce validation and are never auto-applied.</p>
          </> : <p className="text-sm text-stone-600">Workforce and attendance details are contractor-private and not available to this user.</p>}
        </Card>

        <Card>
          <div className="flex justify-between items-center mb-2"><h3 className="font-semibold">Daily site diary & evidence</h3><Link className="underline text-sm" to="diary">Open diaries</Link></div>
          <p className="text-sm">Selected date diary status: <b>{String(d?.diary?.status||"NOT_STARTED").replace("_"," ")}</b></p>
          {(d?.diary?.today||[]).length ? <ul className="text-sm mt-1 space-y-1">{d.diary.today.map((r:any)=><li key={r.id}>{fmt(r.reportDate)} — {r.summary?.slice(0,90)} ({r.status}{r.isFinalized?" finalized":""}) <Link className="underline" to="diary">Open</Link></li>)}</ul> : <p className="text-sm text-stone-600 mt-1">No diary entry for this date. <Link className="underline" to="diary">Create/open diary</Link> (draft/finalize/publish/supersede rules remain in existing workflow).</p>}
          <div className="mt-2 text-sm">Progress updates today: {(d?.progressUpdatesToday||[]).length}. Evidence today: {c.evidenceToday ?? 0}.</div>
          <p className="text-xs text-stone-500 mt-1">Recorded work can be reflected in the existing diary workflow; internal/shared visibility, finalization and supersession are preserved.</p>
        </Card>

        <Card>
          <div className="flex justify-between items-center mb-2"><h3 className="font-semibold">Materials & deliveries</h3><Link className="underline text-sm" to="materials">Open materials</Link></div>
          {(d?.materials||[]).length ? <ul className="text-sm space-y-2">{d.materials.slice(0,12).map((m:any)=><li key={m.requestId}><b>{m.supplierName||"Request "+String(m.requestId).slice(0,8)}</b> — <span className={m.outstanding?"text-amber-700 font-medium":""}>{String(m.state).replace(/_/g," ")}</span>{m.shortage?" · shortage":""}{m.damaged?" · damaged delivery":""}{m.expectedQuantity!=null||m.receivedQuantity!=null?` (expected ${m.expectedQuantity??"?"}, received ${m.receivedQuantity??"?"})`:""} <Link className="underline ml-1" to="materials">Resolve</Link></li>)}</ul> : <p className="text-sm text-stone-600">No materials currently needing attention from existing procurement/delivery records.</p>}
          <p className="text-xs text-stone-500 mt-2">Orders/expected deliveries are not treated as received until actual delivery is confirmed in existing records. All actions go through existing backend workflows.</p>
        </Card>

        <Card>
          <div className="flex justify-between items-center mb-2"><h3 className="font-semibold">Issues, inspections & corrective actions</h3><div className="text-sm space-x-2"><Link className="underline" to="issues">Issues</Link><Link className="underline" to="inspections">Inspections</Link></div></div>
          {(d?.outstandingIssues||[]).length ? <div className="mb-2"><div className="text-sm font-medium">Open issues</div><ul className="text-sm space-y-1">{d.outstandingIssues.slice(0,10).map((i:any)=><li key={i.id}><Link className="underline" to="issues">{i.title}</Link> — <b>{i.status}</b>/{i.priority}{i.targetResolutionDate?` · due ${fmt(i.targetResolutionDate)}`:""}</li>)}</ul></div> : <p className="text-sm text-stone-600">No open site issues visible to this user.</p>}
          {(d?.pendingInspections||[]).filter((i:any)=>i.outcome==="FAIL"||i.result==="FAIL").length ? <p className="text-sm text-red-700">Failed inspection(s) require attention.</p> : null}
          {(d?.correctiveActions||[]).length ? <div><div className="text-sm font-medium">Corrective actions needing attention</div><ul className="text-sm space-y-1">{d.correctiveActions.slice(0,10).map((a:any)=><li key={a.id}>{String(a.description||"").slice(0,90)} — <b>{a.status}</b>{a.targetDate?` · target ${fmt(a.targetDate)}`:""} ({a.inspectionType||"inspection"}) <Link className="underline ml-1" to="inspections">Open</Link></li>)}</ul></div> : <p className="text-sm text-stone-600 mt-1">No corrective actions needing attention.</p>}
        </Card>

        <Card className="lg:col-span-2">
          <h3 className="font-semibold mb-2">Follow-ups (existing Action Centre / source records)</h3>
          {(d?.followUps||[]).length ? <ul className="text-sm space-y-1">{d.followUps.slice(0,15).map((a:any)=><li key={a.id}><span className="text-xs border rounded px-1 mr-1">{String(a.urgency).replace("_"," ")}</span><b>{a.title}</b> — {a.status||"open"}{a.responsibleLabel?` · ${a.responsibleLabel}`:""}{a.dueDate?` · due ${fmt(a.dueDate)}`:""} {a.to ? <Link className="underline ml-1" to={a.to.startsWith("/")?a.to:`/projects/${projectId}`}>Open</Link> : null}</li>)}</ul> : <p className="text-sm text-stone-600">No overdue, due-today, or awaiting-response follow-ups from existing records.</p>}
          <p className="text-xs text-stone-500 mt-2">Aggregated read from existing Action Centre/source records; no dashboard-only state or duplicate task engine.</p>
        </Card>
      </div>

      {d?.internal && (d?.communicationsAttention||[]).length ? <Card><h3 className="font-semibold mb-2">Communications needing attention (internal summary)</h3><ul className="text-sm space-y-1">{d.communicationsAttention.map((m:any)=><li key={m.id}>{m.subject||m.id} — {m.status}</li>)}</ul></Card> : null}
    </div>
  );
}
