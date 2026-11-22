import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { getProgramme, updateActivity, recalculate } from "../api/programmePlanningApi";
import { useAuth } from "../../../hooks/useAuth";
import GanttChart, { GanttActivity, GanttProgramme } from "../components/GanttChart";

function toProgramme(data: any): GanttProgramme {
  return {
    id: data.id,
    status: data.status,
    startDate: data.startDate ?? null,
    activities: (data.activities ?? []).map((a: any) => ({
      id: a.id,
      name: a.name,
      description: a.description ?? null,
      durationDays: Number(a.durationDays ?? 0),
      isMilestone: Boolean(a.isMilestone),
      parentId: a.parentId ?? null,
      responsibleLabel: a.responsibleLabel ?? null,
      responsibleWorkerId: a.responsibleWorkerId ?? null,
    })),
    scheduledActivities: (data.scheduledActivities ?? []).map((s: any) => ({
      id: s.id,
      parentId: s.parentId ?? null,
      es: s.es ?? s.earlyStart ?? null,
      ef: s.ef ?? s.earlyFinish ?? null,
      ls: s.ls ?? s.lateStart ?? null,
      lf: s.lf ?? s.lateFinish ?? null,
      durationDays: Number(s.durationDays ?? 0),
      totalFloat: Number(s.totalFloat ?? 0),
      freeFloat: Number(s.freeFloat ?? 0),
      isMilestone: Boolean(s.isMilestone),
      isSummary: Boolean(s.isSummary),
      isCritical: Boolean(s.isCritical),
      constraintType: s.constraintType ?? null,
      constraintDate: s.constraintDate ?? null,
      constraintViolation: s.constraintViolation ?? null,
      start: s.start ?? s.scheduledStart ?? s.startDate ?? null,
      finish: s.finish ?? s.scheduledFinish ?? s.finishDate ?? null,
      progressPercent: s.progressPercent ?? null,
      summaryProgress: s.summaryProgress ?? null,
    })),
    dependencies: (data.dependencies ?? []).map((d: any) => ({
      predecessorId: d.predecessorId,
      successorId: d.successorId,
      type: d.type,
      offsetWorkingDays: d.offsetWorkingDays ?? d.lag ?? null,
      lag: d.lag ?? null,
      lead: d.lead ?? null,
    })),
    calendar: data.calendar
      ? {
          timezone: data.calendar.timezone ?? "UTC",
          workingDays: Array.isArray(data.calendar.workingDays)
            ? data.calendar.workingDays
            : [1, 2, 3, 4, 5],
          holidays: Array.isArray(data.calendar.holidays)
            ? data.calendar.holidays.map((h: any) => ({ date: h.date }))
            : [],
          exceptions: Array.isArray(data.calendar.exceptions)
            ? data.calendar.exceptions.map((e: any) => ({
                date: e.date,
                isWorking: Boolean(e.isWorking),
              }))
            : [],
        }
      : null,
  };
}

export default function GanttPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const [data, setData] = useState<GanttProgramme | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [editingActivityId, setEditingActivityId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<{
    id: string;
    name: string;
    description: string;
    durationDays: number;
    isMilestone: boolean;
    parentId: string | null;
    responsibleLabel: string;
  } | null>(null);
  const [saving, setSaving] = useState(false);

  const reload = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const d = await getProgramme(projectId);
      setData(toProgramme(d));
    } catch (e: any) {
      setError(String(e?.message || "Failed to load programme"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [projectId, reload]);

  const activity = data ? data.activities.find((a) => a.id === selectedActivityId) : null;
  const scheduled = data ? data.scheduledActivities.find((s) => s.id === selectedActivityId) : null;
  const isApproved = data ? data.status === "APPROVED" : false;
  const canEdit = hasRole("CONTRACTOR") && data != null && data.status === "DRAFT";

  const openEdit = (a: GanttActivity | undefined) => {
    if (!a) return;
    setEditingActivityId(a.id);
    setEditForm({
      id: a.id,
      name: a.name,
      description: a.description ?? "",
      durationDays: a.durationDays,
      isMilestone: a.isMilestone,
      parentId: a.parentId ?? null,
      responsibleLabel: a.responsibleLabel ?? "",
    });
  };

  const cancelEdit = () => {
    setEditingActivityId(null);
    setEditForm(null);
  };

  const saveEdit = async () => {
    if (!editForm || saving || !data) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name: editForm.name,
        description: editForm.description || null,
        durationDays: Math.max(0, Math.trunc(Number(editForm.durationDays) || 0)),
        isMilestone: editForm.isMilestone,
        parentId: editForm.parentId || null,
        responsibleLabel: editForm.responsibleLabel || null,
      };
      await updateActivity(editForm.id, payload);
      await recalculate(data.id, {}).catch(() => {});
      await reload();
      cancelEdit();
    } catch (e: any) {
      const msg = String(e?.message || e);
      if (e?.status === 409 || msg.includes("APPROVED_BASELINE_IMMUTABLE")) {
        setError("Approved baselines are immutable. Open Revisions to propose schedule changes.");
      } else if (e?.status === 403) {
        setError("You are not authorized to edit this activity.");
      } else {
        setError(msg);
      }
    } finally {
      setSaving(false);
    }
  };

  const openRevisions = () => {
    if (!projectId) return;
    navigate(`/projects/${projectId}/revisions`);
  };

  if (loading) return <div className="p-4">Loading Gantt chart…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">No programme found.</div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Gantt chart</h1>
          <div className="text-sm text-gray-600">
            Status: {data.status} &middot;
            {data.activities.length} activity(ies) &middot;
            {data.scheduledActivities.filter((s) => s.isCritical).length} critical
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/programme`}>
            Programme
          </Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/planning`}>
            Planning summary
          </Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/calendar`}>
            Calendar
          </Link>
          {isApproved ? (
            <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/revisions`}>
              Revisions
            </Link>
          ) : null}
        </div>
      </div>

      {isApproved ? (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
          Approved baseline. Bars reflect the approved schedule and are not changed directly. Use{" "}
          <Link className="underline font-medium" to={`/projects/${projectId}/revisions`}>
            programme revisions
          </Link>{" "}
          to propose changes; progress updates remain append-only via the Programme page.
        </div>
      ) : null}

      {!canEdit && !isApproved ? (
        <div className="rounded border border-gray-200 bg-gray-50 p-2 text-sm text-gray-700">
          The programme is not in a draft state editable by a contractor. Schedule dates are backend-calculated
          and read-only here.
        </div>
      ) : null}

      <GanttChart
        programme={data}
        selectedActivityId={selectedActivityId}
        onActivitySelect={setSelectedActivityId}
      />

      {selectedActivityId && activity && scheduled && (
        <div className="border rounded p-4 space-y-3 max-w-2xl">
          <div className="flex items-center justify-between">
            <h2 className="font-medium">Activity details</h2>
            <button
              className="text-sm underline"
              onClick={() => setSelectedActivityId(null)}
            >
              Close
            </button>
          </div>
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div><b>Name</b> <span>{activity.name}</span></div>
            <div><b>Type</b> <span>
              {activity.isMilestone ? "Milestone" : activity.parentId ? "Activity" : "Summary task"}
              {scheduled.isCritical ? "  ·  critical path" : ""}
            </span></div>
            <div><b>Planned start</b> <span>{scheduled.start ? new Date(scheduled.start).toISOString().slice(0,10) : "\u2014"}</span></div>
            <div><b>Planned finish</b> <span>{scheduled.finish ? new Date(scheduled.finish).toISOString().slice(0,10) : "\u2014"}</span></div>
            <div><b>Duration</b> <span>{scheduled.durationDays} working day(s)</span></div>
            <div><b>Total float</b> <span>{scheduled.totalFloat} day(s)</span></div>
            <div><b>Free float</b> <span>{scheduled.freeFloat} day(s)</span></div>
            <div><b>Progress</b> <span>{scheduled.progressPercent != null ? `${scheduled.progressPercent}%` : "\u2014"}</span></div>
            <div><b>Responsible</b> <span>{activity.responsibleLabel || "\u2014"}</span></div>
            {scheduled.constraintViolation ? (
              <div className="col-span-2"><b>Constraint violation</b> <span className="text-red-700">{scheduled.constraintViolation}</span></div>
            ) : null}
            {activity.description ? (
              <div className="col-span-2"><b>Description</b> <span className="text-gray-700">{activity.description}</span></div>
            ) : null}
          </div>
          <div className="flex gap-2">
            {canEdit && (
              <button
                className="border rounded px-3 py-1 text-sm"
                onClick={() => openEdit(activity)}
                disabled={editingActivityId === activity.id}
              >
                {editingActivityId === activity.id ? "Editing…" : "Edit activity"}
              </button>
            )}
            {!canEdit && isApproved && (
              <button
                className="border rounded px-3 py-1 text-sm underline"
                onClick={openRevisions}
              >
                Propose revision
              </button>
            )}
            {!canEdit && !isApproved && (
              <span className="text-xs text-gray-500">Edit not permitted in current programme state</span>
            )}
            <Link
              className="border rounded px-3 py-1 text-sm underline"
              to={`/projects/${projectId}/programme`}
            >
              Open in Programme
            </Link>
          </div>
          <p className="text-xs text-gray-500">
            Dates, floats and criticality are calculated by the scheduling engine and reflect the persisted
            programme, dependencies and calendar. Progress updates are append-only (with correction reasons where
            required) and are recorded on the Programme page; completion is not contractual milestone approval.
          </p>
        </div>
      )}

      {editingActivityId && activity && (
        <div className="border rounded p-4 space-y-3 bg-gray-50 max-w-xl">
          <h2 className="font-medium">Edit activity</h2>
          <p className="text-xs text-gray-600">
            Changing duration, WBS parent or dependencies reschedules the programme via the backend scheduling
            engine. Approved baselines cannot be edited directly.
          </p>
          <div className="grid grid-cols-2 gap-3 text-sm">
            <input
              className="border rounded p-2"
              value={editForm!.name}
              onChange={(e) => setEditForm({ ...editForm!, name: e.target.value })
              }
              placeholder="Name"
            />
            <input
              className="border rounded p-2"
              value={editForm!.description}
              onChange={(e) => setEditForm({ ...editForm!, description: e.target.value })
              }
              placeholder="Description"
            />
            <input
              className="border rounded p-2"
              type="number"
              min={0}
              value={editForm!.durationDays}
              onChange={(e) => setEditForm({ ...editForm!, durationDays: Number(e.target.value) || 0 })
              }
              placeholder="Duration (days)"
            />
              <select
              className="border rounded p-2"
              value={editForm!.parentId ?? ""}
              onChange={(e) => setEditForm({ ...editForm!, parentId: e.target.value || null })
            }
            >
              <option value="">No WBS parent</option>
              {data.activities
                .filter((a) => a.id !== activity.id)
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
            </select>
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={editForm!.isMilestone}
                onChange={(e) =>
                  setEditForm({ ...editForm!, isMilestone: e.target.checked })
                }
              />
              Milestone
            </label>
            <input
              className="border rounded p-2"
              value={editForm!.responsibleLabel}
              onChange={(e) => setEditForm({ ...editForm!, responsibleLabel: e.target.value })
              }
              placeholder="Responsible label"
            />
          </div>
          <div className="flex gap-2">
            <button
              className="bg-blue-600 text-white rounded px-3 py-1 text-sm disabled:opacity-50"
              disabled={saving || !editForm!.name.trim()}
              onClick={saveEdit}
            >
              {saving ? "Saving…" : "Save activity"}
            </button>
            <button className="border rounded px-3 py-1 text-sm" onClick={cancelEdit}>
              Cancel
            </button>
            {canEdit && (
              <button
                className="border rounded px-3 py-1 text-sm text-red-700 underline"
                onClick={async () => {
                  if (
                    window.confirm(
                      `Remove "${activity.name}"? Linked dependencies will also be removed.`,
                    )
                  ) {
                    // Removal is handled via the Programme page backend workflow; keep Gantt read-only for deletes.
                    setError("Use the Programme page to remove activities.");
                  }
                }}
              >
                Remove
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
