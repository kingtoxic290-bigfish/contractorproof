import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { revisionsApi } from "../../../services/revisions";
import { useAuth } from "../../../hooks/useAuth";

export default function RevisionReviewPage() {
  const pathParts = window.location.pathname.split("/");
  const revisionId = pathParts[pathParts.indexOf("revisions") + 1] || "";
  const projectId = new URLSearchParams(window.location.search).get("projectId") || undefined;
  const [revision, setRevision] = useState<any>(null);
  const [comparison, setComparison] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const [reason, setReason] = useState("");
  const { hasRole } = useAuth();

  const canApprove = hasRole("CLIENT") || hasRole("ADMIN");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [r, c] = await Promise.all([
        revisionsApi.getRevision(revisionId),
        revisionsApi.compareRevision(revisionId).catch(() => null),
      ]);
      setRevision(r);
      setComparison(c);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const approve = async () => {
    if (acting) return;
    if (!confirm("Approve this revision? This will create a new approved baseline.")) return;
    setActing(true); setError(null);
    try { await revisionsApi.approveRevision(revisionId); await load(); } catch (e: any) { setError(e.message); } finally { setActing(false); }
  };
  const reject = async () => {
    if (acting) return;
    if (!confirm("Reject this revision?")) return;
    setActing(true); setError(null);
    try { await revisionsApi.rejectRevision(revisionId, reason || undefined); await load(); } catch (e: any) { setError(e.message); } finally { setActing(false); }
  };

  if (loading) return <div className="p-4">Loading review…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;
  if (!revision) return <div className="p-4">Not found</div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <h1 className="text-xl font-semibold">Review Revision {revision.revisionNumber} — {revision.status} (v{revision.version})</h1>
        <div className="flex items-center gap-2">
          {projectId ? <Link className="underline text-sm" to={`/projects/${projectId}/communications`}>Communications</Link> : null}
          {revision.status === "SUBMITTED" && canApprove && (
            <div className="space-x-2">
              <input className="border px-2 py-1" placeholder="Decision reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button onClick={reject} disabled={acting} className="px-3 py-1 border rounded disabled:opacity-50">Reject</button>
              <button onClick={approve} disabled={acting} className="px-3 py-1 bg-green-600 text-white rounded disabled:opacity-50">Approve</button>
            </div>
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <div className="border rounded p-3"><h2 className="font-medium mb-2">Overview</h2><div className="text-sm space-y-1"><div>Source baseline: {revision.baseBaselineId}</div><div>Submitted: {revision.submittedAt ? new Date(revision.submittedAt).toLocaleString() : "-"}</div><div>Programme start: {revision.programmeStartDate ? new Date(revision.programmeStartDate).toLocaleDateString() : "-"}</div><div>Revision number: {revision.revisionNumber}</div></div></div>
        <div className="border rounded p-3"><h2 className="font-medium mb-2">Completion impact</h2><div className="text-sm">{comparison ? (<div><div>Original: {comparison.overallCompletionDateImpact?.originalCompletionDate ? new Date(comparison.overallCompletionDateImpact.originalCompletionDate).toLocaleDateString() : "-"}</div><div>Proposed: {comparison.overallCompletionDateImpact?.proposedCompletionDate ? new Date(comparison.overallCompletionDateImpact.proposedCompletionDate).toLocaleDateString() : "-"}</div><div>Change: {comparison.overallCompletionDateImpact?.changeInCalendarDays} days ({comparison.overallCompletionDateImpact?.direction})</div></div>) : <div>No comparison available</div>}</div></div>
      </div>
      {comparison && (<div className="border rounded p-3 space-y-2"><h2 className="font-medium">Changes</h2><div className="text-sm grid grid-cols-4 gap-2"><div>Activities +{comparison.activities?.summary?.added} -{comparison.activities?.summary?.removed} ~{comparison.activities?.summary?.modified}</div><div>Dependencies +{comparison.dependencies?.summary?.added} -{comparison.dependencies?.summary?.removed} ~{comparison.dependencies?.summary?.modified}</div><div>Calendar changes</div><div>Milestones +{comparison.milestones?.summary?.added||0} -{comparison.milestones?.summary?.removed||0} ~{comparison.milestones?.summary?.modified||0}</div></div><div className="text-sm">Critical newly: {(comparison.criticalPathChanges?.newlyCritical||[]).length}, no longer critical: {(comparison.criticalPathChanges?.noLongerCritical||[]).length}</div></div>)}
      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Revision data</h2>
        <pre className="text-xs overflow-auto max-h-96 bg-stone-50 p-2 rounded">{JSON.stringify({ activities: revision.activities?.length, dependencies: revision.dependencies?.length, milestones: revision.milestones?.length }, null, 2)}</pre>
      </div>
    </div>
  );
}
