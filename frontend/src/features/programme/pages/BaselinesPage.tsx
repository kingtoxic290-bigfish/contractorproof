import { useCallback, useEffect, useState } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import { getProgramme, createBaseline } from "../api/programmePlanningApi";
import { useAuth } from "../../../hooks/useAuth";

type Baseline = {
  id: string;
  name: string;
  description?: string | null;
  createdAt?: string | null;
  metadata?: any;
  snapshot?: any;
  revision?: any;
  programmeId?: string;
};

function fmtDay(v?: string | Date | null): string {
  const d = v ? new Date(typeof v === "string" ? v.slice(0, 10) : v) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toISOString().slice(0, 10) : "\u2014";
}

export default function BaselinesPage() {
  const { projectId = "" } = useParams();
  const navigate = useNavigate();
  const { hasRole } = useAuth();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", description: "" });

  const reload = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const d = await getProgramme(projectId);
      setData(d);
    } catch (e: any) {
      setError(String(e?.message || "Failed to load baselines"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void reload();
  }, [projectId, reload]);

  if (loading) return <div className="p-4">Loading baselines…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!data) return <div className="p-4">No programme found.</div>;

  const baselines: Baseline[] = Array.isArray(data.baselines) ? data.baselines : [];
  const currentApprovedBaselineId = data.currentApprovedBaselineId;
  const isApproved = data.status === "APPROVED";
  const canCreate = isApproved && hasRole("CONTRACTOR");

  const createBaselineHandler = async () => {
    if (creating || !form.name.trim()) return;
    setCreating(true);
    setError(null);
    try {
      await createBaseline(data.id, { name: form.name, description: form.description || undefined });
      setForm({ name: "", description: "" });
      await reload();
    } catch (e: any) {
      const msg = String(e?.message || e);
      if (e?.status === 403) setError("You are not authorized to create a baseline.");
      else if (msg === "PROGRAMME_NOT_APPROVED") setError("Only approved programmes can be baselined.");
      else if (msg === "NO_CURRENT_BASELINE") setError("No approved baseline exists to capture.");
      else setError(msg);
    } finally {
      setCreating(false);
    }
  };

  const openComparison = (baselineId: string) => {
    if (!projectId) return;
    navigate(`/projects/${projectId}/schedule-control?baselineId=${encodeURIComponent(baselineId)}`);
  };

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Programme baselines</h1>
          <div className="text-sm text-gray-600">
            Programme: {data.status} \u00b7 {baselines.length} baseline(s) captured \u00b7
            Current approved baseline: {currentApprovedBaselineId ? currentApprovedBaselineId.slice(0, 8) : "\u2014"}
          </div>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/programme`}>Programme</Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/gantt`}>Gantt chart</Link>
          <Link className="border rounded px-2 py-1 underline" to={`/projects/${projectId}/revisions`}>Revisions</Link>
        </div>
      </div>

      {!isApproved && (
        <div className="rounded border border-amber-200 bg-amber-50 p-2 text-sm text-amber-900">
          Baselines can only be captured from an <b>approved</b> programme. The current programme is "{data.status}".
        </div>
      )}

      {!canCreate && isApproved && (
        <div className="rounded border border-gray-200 bg-gray-50 p-2 text-sm text-gray-700">
          Baseline creation is restricted to the assigned contractor (backend authorization remains authoritative).
        </div>
      )}

      {canCreate && (
        <div className="border rounded p-4 bg-gray-50 space-y-3 max-w-xl">
          <h2 className="font-medium">Capture new baseline</h2>
          <p className="text-xs text-gray-600">
            Captures the current approved programme state (activities, WBS, dependencies, calendar, milestones and
            scheduled dates) as an immutable baseline. Baseline creation does not modify the live programme and does
            not approve variations, extensions of time, or payments.
          </p>
          <div className="grid md:grid-cols-2 gap-3 text-sm">
            <input
              className="border rounded p-2"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Baseline name (e.g. Approved baseline T0)"
            />
            <input
              className="border rounded p-2 md:col-span-2"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder="Description (optional)"
            />
          </div>
          <div className="flex gap-2">
            <button
              className="bg-blue-600 text-white rounded px-3 py-1 text-sm disabled:opacity-50"
              disabled={creating || !form.name.trim()}
              onClick={createBaselineHandler}
            >
              {creating ? "Capturing\u2026" : "Capture baseline"}
            </button>
            <button className="border rounded px-3 py-1 text-sm" onClick={() => setForm({ name: "", description: "" })}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="border rounded overflow-hidden">
        <h2 className="font-medium p-3 border-b bg-gray-50">Captured baselines</h2>
        {baselines.length === 0 ? (
          <div className="p-6 text-sm text-gray-600 text-center">No baselines captured yet. Capture a baseline from the approved programme to enable schedule comparison.</div>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">Name</th>
                <th className="p-2">Description</th>
                <th className="p-2">Created</th>
                <th className="p-2">Creator</th>
                <th className="p-2">Approved baseline ref</th>
                <th className="p-2">Revision</th>
                <th className="p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {baselines.map((b) => {
                const meta = b.metadata || {};
                const isCurrent = String(b.id) === String(currentApprovedBaselineId);
                return (
                  <tr key={b.id} className="border-b hover:bg-gray-50">
                    <td className="p-2">{b.name}{isCurrent ? <span className="ml-1 text-xs text-blue-600">(current approved)</span> : null}</td>
                    <td className="p-2 text-gray-600">{meta.description || "\u2014"}</td>
                    <td className="p-2 text-gray-600">{fmtDay(meta.createdAt ?? b.createdAt)}</td>
                    <td className="p-2 text-gray-600">{meta.createdBy || "\u2014"}</td>
                    <td className="p-2 text-gray-600">{meta.approvalReference || "\u2014"}</td>
                    <td className="p-2 text-gray-600">{meta.programmeRevision || "\u2014"}</td>
                    <td className="p-2 space-x-2">
                      <button
                        className="underline text-sm"
                        onClick={() => openComparison(b.id)}
                        title={`Compare current programme against "${b.name}"`}
                      >
                        Compare
                      </button>
                      {isCurrent ? <span className="text-[10px] text-blue-600">current</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      <div className="rounded border border-blue-200 bg-blue-50 p-3 text-sm text-blue-900 max-w-2xl">
        <b>How baselines work:</b> A captured baseline is immutable. Live programme recalculation never modifies a
        baseline, and programme revisions never silently replace existing baselines. Rebaselining requires explicit
        authorization, a reason, and an audit record. Schedule variances are calculated against the selected baseline
        using the programme working calendar (calendar-day and working-day differences are shown separately).
      </div>
    </div>
  );
}
