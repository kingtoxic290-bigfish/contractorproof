import { useEffect, useState } from "react";
import { revisionsApi } from "../../../services/revisions";
import { useAuth } from "../../../hooks/useAuth";

function uuid() {
  // lightweight id for new rows in draft UI
  return "tmp-" + Math.random().toString(36).slice(2, 10);
}

export default function RevisionEditPage() {
  const pathParts = window.location.pathname.split("/");
  const revisionId = pathParts[pathParts.indexOf("revisions") + 1] || "";
  const [projectId, setProjectId] = useState<string | null>(null);
  const [revision, setRevision] = useState<any>(null);
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const { hasRole } = useAuth();

  const isDraftEditable = revision?.status === "DRAFT" && (hasRole("CONTRACTOR") || hasRole("ADMIN"));

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const r = await revisionsApi.getRevision(revisionId);
      setRevision(r);
      try {
        const c = await revisionsApi.compareRevision(revisionId);
        setComparison(c);
      } catch (e: any) {
        // ignore
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setProjectId(new URLSearchParams(window.location.search).get("projectId"));
    load();
  }, []);

  const save = async () => {
    if (!revision || saving) return;
    if (revision.status !== "DRAFT") { setError("Only DRAFT revisions can be edited"); return; }
    setSaving(true);
    setError(null);
    try {
      const body: any = {
        version: revision.version,
        programmeStartDate: revision.programmeStartDate,
        activities: (revision.activities || []).map((a: any) => ({
          id: a.id,
          sourceActivityId: a.sourceActivityId,
          name: a.name,
          description: a.description,
          activityType: a.activityType,
          durationDays: Number(a.durationDays) || 0,
          isMilestone: !!a.isMilestone,
          parentId: a.parentId || null,
          wbsCode: a.wbsCode,
          sequence: a.sequence ?? null,
          calendarId: a.calendarId || null,
        })),
        dependencies: (revision.dependencies || []).map((d: any) => ({
          predecessorId: d.predecessorId,
          successorId: d.successorId,
          type: d.type || "FS",
          offsetWorkingDays: Number(d.offsetWorkingDays) || 0,
        })),
        calendar: revision.calendar ? {
          timezone: revision.calendar.timezone || "UTC",
          workingDays: Array.isArray(revision.calendar.workingDays) ? revision.calendar.workingDays : [1,2,3,4,5],
          holidays: (revision.calendar.holidays || []).map((h: any) => ({ date: h.date || h })),
          exceptions: (revision.calendar.exceptions || []).map((e: any) => ({ date: e.date || e.date, isWorking: !!e.isWorking })),
        } : undefined,
        milestones: (revision.milestones || []).map((m: any) => {
          let ap = m.applicableProperties;
          if (typeof ap === "string") { try { ap = JSON.parse(ap); } catch { ap = { note: ap }; } }
          return { activityId: m.activityId || null, name: m.name, applicableProperties: ap };
        }),
      };
      const updated = await revisionsApi.updateRevision(revisionId, body);
      setRevision(updated);
      try { const c = await revisionsApi.compareRevision(revisionId); setComparison(c); } catch (_) {}
    } catch (e: any) {
      if (String(e.message).includes("STALE_REVISION_VERSION") || String(e.message).includes("MISSING_REVISION_VERSION")) {
        setError("Stale version - reloading latest draft");
        await load();
      } else {
        setError(e.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const submit = async () => {
    if (!revision || submitting) return;
    if (revision.status !== "DRAFT") { setError("Only DRAFT revisions can be submitted"); return; }
    setSubmitting(true);
    setError(null);
    try {
      await revisionsApi.submitRevision(revisionId);
      await load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <div className="p-4">Loading revision…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!revision) return <div className="p-4">Not found</div>;

  const activities = revision.activities || [];
  const dependencies = revision.dependencies || [];
  const calendar = revision.calendar || { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: [] };
  const milestones = revision.milestones || [];

  const updateActivities = (acts: any[]) => setRevision({ ...revision, activities: acts });
  const updateDeps = (deps: any[]) => setRevision({ ...revision, dependencies: deps });
  const updateCalendar = (cal: any) => setRevision({ ...revision, calendar: cal });
  const updateMilestones = (ms: any[]) => setRevision({ ...revision, milestones: ms });

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Revision {revision.revisionNumber} — {revision.status} (v{revision.version})</h1>
        <div className="space-x-2">
          {revision.status === "DRAFT" && isDraftEditable && (
            <>
              <button onClick={save} disabled={saving} className="px-3 py-1 border rounded disabled:opacity-50">{saving ? "Saving..." : "Save"}</button>
              <button onClick={submit} disabled={submitting} className="px-3 py-1 bg-green-600 text-white rounded disabled:opacity-50">{submitting ? "Submitting..." : "Submit"}</button>
            </>
          )}
          <a className="px-3 py-1 border rounded" href={`/revisions/${revisionId}/review?projectId=${projectId}`}>Review/Compare</a>
        </div>
      </div>

      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Programme</h2>
        <div className="flex gap-4 items-center">
          <label className="text-sm">Start date
            <input type="date" className="border p-1 ml-2" disabled={!isDraftEditable} value={revision.programmeStartDate ? new Date(revision.programmeStartDate).toISOString().slice(0,10) : ""} onChange={(e) => setRevision({...revision, programmeStartDate: e.target.value})} />
          </label>
        </div>
      </div>

      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Activities</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-1">Name</th>
                <th className="p-1">Description</th>
                <th className="p-1">Type</th>
                <th className="p-1">Milestone</th>
                <th className="p-1">Duration</th>
                <th className="p-1">WBS</th>
                <th className="p-1">Seq</th>
                <th className="p-1">ParentId</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((a: any) => (
                <tr key={a.id} className="border-b">
                  <td className="p-1"><input className="border w-full p-1" value={a.name || ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], name: e.target.value}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input className="border w-full p-1" value={a.description || ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], description: e.target.value}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input className="border w-full p-1" value={a.activityType || ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], activityType: e.target.value}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input type="checkbox" checked={!!a.isMilestone} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], isMilestone: e.target.checked}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input type="number" className="border w-20 p-1" value={a.durationDays} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], durationDays: Number(e.target.value)}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input className="border w-24 p-1" value={a.wbsCode || ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], wbsCode: e.target.value}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input type="number" className="border w-16 p-1" value={a.sequence ?? ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], sequence: e.target.value === "" ? null : Number(e.target.value)}; updateActivities(acts); }} /></td>
                  <td className="p-1"><input className="border w-28 p-1" value={a.parentId || ""} disabled={!isDraftEditable} onChange={(e) => { const acts = [...activities]; const idx = acts.findIndex((x:any)=>x.id===a.id); acts[idx] = {...acts[idx], parentId: e.target.value || null}; updateActivities(acts); }} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="border rounded p-3">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-medium">Dependencies (FS/SS/FF/SF, signed offset lag/lead)</h2>
          {isDraftEditable ? <button className="px-2 py-1 border rounded text-sm" onClick={() => updateDeps([...dependencies, { predecessorId: activities[0]?.id || "", successorId: activities[1]?.id || activities[0]?.id || "", type: "FS", offsetWorkingDays: 0 }])}>Add dependency</button> : null}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-1">Predecessor</th>
                <th className="p-1">Successor</th>
                <th className="p-1">Type</th>
                <th className="p-1">Offset (days)</th>
                <th className="p-1">Actions</th>
              </tr>
            </thead>
            <tbody>
              {dependencies.map((d: any, i: number) => (
                <tr key={i} className="border-b">
                  <td className="p-1"><select className="border p-1" disabled={!isDraftEditable} value={d.predecessorId} onChange={(e) => { const depsArr = [...dependencies]; depsArr[i] = {...depsArr[i], predecessorId: e.target.value}; updateDeps(depsArr); }}>{activities.map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                  <td className="p-1"><select className="border p-1" disabled={!isDraftEditable} value={d.successorId} onChange={(e) => { const depsArr = [...dependencies]; depsArr[i] = {...depsArr[i], successorId: e.target.value}; updateDeps(depsArr); }}>{activities.map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                  <td className="p-1"><select className="border p-1" disabled={!isDraftEditable} value={d.type || "FS"} onChange={(e) => { const depsArr = [...dependencies]; depsArr[i] = {...depsArr[i], type: e.target.value}; updateDeps(depsArr); }}>{["FS","SS","FF","SF"].map(t=><option key={t} value={t}>{t}</option>)}</select></td>
                  <td className="p-1"><input type="number" className="border w-24 p-1" value={d.offsetWorkingDays ?? 0} disabled={!isDraftEditable} onChange={(e) => { const depsArr = [...dependencies]; depsArr[i] = {...depsArr[i], offsetWorkingDays: Number(e.target.value)}; updateDeps(depsArr); }} /></td>
                  <td className="p-1">{isDraftEditable ? <button className="text-red-600 underline text-xs" onClick={() => updateDeps(dependencies.filter((_:any,idx:number)=>idx!==i))}>Remove</button> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="border rounded p-3">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-medium">Calendar</h2>
        </div>
        <div className="flex gap-4 mb-2">
          <label className="text-sm">Timezone
            <input className="border p-1 ml-2" disabled={!isDraftEditable} value={calendar.timezone || "UTC"} onChange={(e) => updateCalendar({...calendar, timezone: e.target.value})} />
          </label>
          <label className="text-sm">Working days (comma)
            <input className="border p-1 ml-2" disabled={!isDraftEditable} value={(calendar.workingDays||[]).join(",")} onChange={(e) => {
              const days = e.target.value.split(",").map(x=>Number(x.trim())).filter(n=>!isNaN(n));
              updateCalendar({...calendar, workingDays: days.length?days:[1,2,3,4,5]});
            }} />
          </label>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="text-sm font-medium">Holidays</div>
              {isDraftEditable ? <button className="px-2 py-1 border rounded text-xs" onClick={() => updateCalendar({...calendar, holidays: [...(calendar.holidays||[]), { date: new Date().toISOString().slice(0,10) }]})}>Add holiday</button> : null}
            </div>
            {(calendar.holidays||[]).map((h:any, i:number) => (
              <div key={i} className="flex gap-2 mb-1 items-center">
                <input type="date" className="border p-1" disabled={!isDraftEditable} value={(h.date || h) ? new Date(h.date || h).toISOString().slice(0,10) : ""} onChange={(e) => { const hols = [...(calendar.holidays||[])]; hols[i] = { date: e.target.value }; updateCalendar({...calendar, holidays: hols}); }} />
                {isDraftEditable ? <button className="text-red-600 underline text-xs" onClick={() => updateCalendar({...calendar, holidays: (calendar.holidays||[]).filter((_:any,idx:number)=>idx!==i)})}>Remove</button> : null}
              </div>
            ))}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <div className="text-sm font-medium">Exceptions</div>
              {isDraftEditable ? <button className="px-2 py-1 border rounded text-xs" onClick={() => updateCalendar({...calendar, exceptions: [...(calendar.exceptions||[]), { date: new Date().toISOString().slice(0,10), isWorking: false }]})}>Add exception</button> : null}
            </div>
            {(calendar.exceptions||[]).map((ex:any, i:number) => (
              <div key={i} className="flex gap-2 mb-1 items-center">
                <input type="date" className="border p-1" disabled={!isDraftEditable} value={(ex.date||ex) ? new Date(ex.date||ex).toISOString().slice(0,10) : ""} onChange={(e) => { const exs = [...(calendar.exceptions||[])]; exs[i] = {...exs[i], date: e.target.value}; updateCalendar({...calendar, exceptions: exs}); }} />
                <label className="text-xs"><input type="checkbox" disabled={!isDraftEditable} checked={!!ex.isWorking} onChange={(e) => { const exs = [...(calendar.exceptions||[])]; exs[i] = {...exs[i], isWorking: e.target.checked}; updateCalendar({...calendar, exceptions: exs}); }} /> Working</label>
                {isDraftEditable ? <button className="text-red-600 underline text-xs" onClick={() => updateCalendar({...calendar, exceptions: (calendar.exceptions||[]).filter((_:any,idx:number)=>idx!==i)})}>Remove</button> : null}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="border rounded p-3">
        <div className="flex items-center justify-between mb-2">
          <h2 className="font-medium">Milestones</h2>
          {isDraftEditable ? <button className="px-2 py-1 border rounded text-sm" onClick={() => updateMilestones([...milestones, { id: uuid(), activityId: activities[0]?.id || null, name: "", applicableProperties: {} }])}>Add milestone</button> : null}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th className="p-1">Activity</th>
              <th className="p-1">Name</th>
              <th className="p-1">Applicable properties (JSON)</th>
              <th className="p-1">Actions</th>
            </tr>
          </thead>
          <tbody>
            {milestones.map((m:any, i:number) => (
              <tr key={m.id || i} className="border-b">
                <td className="p-1"><select className="border p-1" disabled={!isDraftEditable} value={m.activityId || ""} onChange={(e) => { const ms = [...milestones]; ms[i] = {...ms[i], activityId: e.target.value || null}; updateMilestones(ms); }}><option value="">None</option>{activities.map((a:any)=><option key={a.id} value={a.id}>{a.name}</option>)}</select></td>
                <td className="p-1"><input className="border p-1 w-full" disabled={!isDraftEditable} value={m.name || ""} onChange={(e) => { const ms = [...milestones]; ms[i] = {...ms[i], name: e.target.value}; updateMilestones(ms); }} /></td>
                <td className="p-1"><input className="border p-1 w-full" disabled={!isDraftEditable} value={typeof m.applicableProperties === 'string' ? m.applicableProperties : JSON.stringify(m.applicableProperties||{})} onChange={(e) => { const ms = [...milestones]; try { ms[i] = {...ms[i], applicableProperties: JSON.parse(e.target.value)}; } catch { ms[i] = {...ms[i], applicableProperties: { raw: e.target.value }}; } updateMilestones(ms); }} /></td>
                <td className="p-1">{isDraftEditable ? <button className="text-red-600 underline text-xs" onClick={() => updateMilestones(milestones.filter((_:any,idx:number)=>idx!==i))}>Remove</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {comparison && (
        <div className="border rounded p-3">
          <h2 className="font-medium mb-2">Comparison summary</h2>
          <div className="text-sm grid grid-cols-4 gap-2">
            <div>Added: {comparison.activities?.summary?.added ?? 0}</div>
            <div>Removed: {comparison.activities?.summary?.removed ?? 0}</div>
            <div>Modified: {comparison.activities?.summary?.modified ?? 0}</div>
            <div>Unchanged: {comparison.activities?.summary?.unchanged ?? 0}</div>
          </div>
          <div className="text-sm mt-2">Completion impact: {comparison.overallCompletionDateImpact?.changeInCalendarDays ?? "?"} days ({comparison.overallCompletionDateImpact?.direction})</div>
        </div>
      )}
    </div>
  );
}
