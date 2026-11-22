import { useEffect, useState } from "react";
import { listVariations, createVariationProposal, reviewVariation } from "../api/variationsApi";

type Variation = { id: string; status?: string };

export function VariationsPage() {
  const [items, setItems] = useState<Variation[]>([]);
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const r = await listVariations();
      setItems((r as { data?: { variations?: Variation[] } }).data?.variations ?? []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const create = async () => {
    await createVariationProposal({ projectId: "demo", reason: "change", description: "desc" });
    await load();
  };

  const review = async (id: string, decision: string) => {
    await reviewVariation(id, decision);
    await load();
  };

  return (
    <div className="p-4">
      <h1 className="text-xl font-semibold">Variations</h1>
      <button className="mt-2 rounded bg-ms-primary px-3 py-1 text-sm text-white" onClick={() => void create()}>Propose variation</button>
      {loading ? <p className="mt-2">Loading…</p> : null}
      <ul className="mt-4 space-y-2">
        {items.map((v) => (
          <li key={v.id} className="rounded border p-3">
            <div>{v.id} — {v.status ?? "PROPOSED"}</div>
            <div className="mt-2 space-x-2">
              <button className="rounded bg-ms-primary px-2 py-1 text-xs text-white" onClick={() => void review(v.id, "APPROVED")}>Approve</button>
              <button className="rounded bg-stone-700 px-2 py-1 text-xs text-white" onClick={() => void review(v.id, "REJECTED")}>Reject</button>
            </div>
          </li>
        ))}
        {items.length === 0 && !loading ? <li className="text-sm text-gray-500">No variations</li> : null}
      </ul>
    </div>
  );
}
