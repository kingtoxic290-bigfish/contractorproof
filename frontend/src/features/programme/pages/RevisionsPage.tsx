import { useEffect, useState } from "react";
import { revisionsApi } from "../../../services/revisions";

export default function RevisionsPage() {
  const [projectId, setProjectId] = useState<string | null>(null);
  const [programme, setProgramme] = useState<any>(null);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [baselines, setBaselines] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    const pid = new URLSearchParams(window.location.search).get("projectId");
    setProjectId(pid);
    if (!pid) { setError("Missing projectId"); setLoading(false); return; }
    fetch(`/api/v1/programme/project/${pid}`, { credentials: "include" })
      .then(async (r) => { if (!r.ok) throw new Error(await r.text()); return r.json(); })
      .then(async (p) => {
        setProgramme(p);
        const [revs, bls] = await Promise.all([
          revisionsApi.listRevisions(p.id).catch(() => []),
          revisionsApi.listBaselines(p.id).catch(() => null),
        ]);
        setRevisions(revs || []);
        setBaselines(bls);
        setLoading(false);
      })
      .catch((e) => { setError(String(e)); setLoading(false); });
  }, []);

  const createRevision = async () => {
    if (!programme?.id || creating) return;
    setCreating(true);
    try {
      await revisionsApi.createRevision(programme.id);
      const revs = await revisionsApi.listRevisions(programme.id);
      setRevisions(revs || []);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setCreating(false);
    }
  };

  if (loading) return <div className="p-4">Loading revisions…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error}</div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Programme Revisions</h1>
        <button onClick={createRevision} disabled={creating} className="px-3 py-1 bg-blue-600 text-white rounded disabled:opacity-50">
          {creating ? "Creating..." : "Create revision from current baseline"}
        </button>
      </div>
      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Current approved baseline</h2>
        <div className="text-sm text-gray-700">
          {baselines?.currentApprovedBaselineId ? `Baseline: ${baselines.currentApprovedBaselineId}` : "No current approved baseline"}
        </div>
      </div>
      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Revisions</h2>
        {revisions.length === 0 ? <div className="text-sm text-gray-600">No revisions yet.</div> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="p-2">Revision #</th>
                <th className="p-2">Status</th>
                <th className="p-2">Base baseline</th>
                <th className="p-2">Created</th>
                <th className="p-2">Actions</th>
              </tr>
            </thead>
            <tbody>
              {revisions.map((r) => (
                <tr key={r.id} className="border-b">
                  <td className="p-2">{r.revisionNumber}</td>
                  <td className="p-2">{r.status}</td>
                  <td className="p-2">{r.baseBaselineId}</td>
                  <td className="p-2">{r.createdAt ? new Date(r.createdAt).toLocaleString() : ""}</td>
                  <td className="p-2 space-x-2">
                    <a className="text-blue-600 underline" href={`/revisions/${r.id}?projectId=${projectId}`}>View/Edit</a>
                    <a className="text-blue-600 underline" href={`/revisions/${r.id}/review?projectId=${projectId}`}>Review</a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Baseline history</h2>
        {baselines?.baselines?.length ? (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left border-b">
                <th className="p-2">Baseline ID</th>
                <th className="p-2">Created</th>
                <th className="p-2">Originating revision</th>
                <th className="p-2">Current</th>
              </tr>
            </thead>
            <tbody>
              {baselines.baselines.map((b: any) => (
                <tr key={b.id} className="border-b">
                  <td className="p-2">{b.id}</td>
                  <td className="p-2">{b.createdAt ? new Date(b.createdAt).toLocaleString() : ""}</td>
                  <td className="p-2">{b.revisionId || "-"}</td>
                  <td className="p-2">{baselines.currentApprovedBaselineId === b.id ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <div className="text-sm text-gray-600">No baselines found.</div>}
      </div>
    </div>
  );
}
