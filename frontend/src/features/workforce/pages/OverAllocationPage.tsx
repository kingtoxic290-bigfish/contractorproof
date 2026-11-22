import { useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { detectOverAllocations, getResourceShortages, identifyLevelingConflicts } from "../api/resourceApi";

export function OverAllocationPage() {
  const { projectId } = useParams();
  const pid: string = projectId || "";
  const [conflicts, setConflicts] = useState<any[]>([]);
  const [shortages, setShortages] = useState<any[]>([]);
  const [leveling, setLeveling] = useState<any>(null);
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const check = async () => {
    try {
      const r = await detectOverAllocations(pid, startDate || undefined, endDate || undefined);
      setConflicts(((r as any).data?.overAllocations?.conflicts)||[]);
    } catch(e:any){ alert(String(e?.message||e)); }
  };
  const checkShortages = async () => {
    try {
      const r = await getResourceShortages(pid);
      setShortages(((r as any).data?.shortages?.shortages)||[]);
    } catch(e:any){ alert(String(e?.message||e)); }
  };
  const checkLeveling = async () => {
    try {
      const r = await identifyLevelingConflicts(pid);
      setLeveling((r as any).data?.leveling || null);
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  return (
    <section className="space-y-6">
      <PageHeader title="Over-Allocation Detection" description="Identify workers, teams and equipment assigned beyond available capacity. Conflicts show affected activities and excess units. No schedule changes are made automatically." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Check over-allocations</h3>
          <div className="space-y-2 text-sm">
            <input type="date" className="border rounded px-2 py-1" value={startDate} onChange={e=>setStartDate(e.target.value)} placeholder="From" />
            <input type="date" className="border rounded px-2 py-1" value={endDate} onChange={e=>setEndDate(e.target.value)} placeholder="To" />
            <button className="rounded bg-ms-primary px-2 py-1 text-white w-full" onClick={check}>Detect conflicts</button>
            <button className="text-xs underline w-full text-left mt-1" onClick={checkShortages}>Check resource shortages</button>
            <button className="text-xs underline w-full text-left mt-1" onClick={checkLeveling}>Review levelling conflicts</button>
          </div>
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Over-allocation conflicts</h3>
          {conflicts.length===0 ? <p className="text-sm text-stone-500">No over-allocation conflicts detected.</p> : <div className="space-y-2">{conflicts.map((c:any)=>(<div key={c.activities[0]?.allocationId} className="border rounded p-2"><div className="flex justify-between text-sm"><b>{c.resourceType} {c.resourceId}</b> <span className={`text-xs ${c.severity==="critical"?"text-red-600":"text-amber-700"}`}>{c.severity}</span></div><div className="text-xs text-stone-600">{c.overlapStart} to {c.overlapEnd} ({c.overlapDays} days)</div><div className="text-xs text-stone-600">Excess: {c.excessUnits.toFixed(2)} units (capacity 1.00)</div><ul className="text-xs mt-1">{c.activities.map((a:any)=><li key={a.allocationId}>{a.activityName||a.activityId}: {a.units} units ({a.status})</li>)}</ul></div>))}</div>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Resource shortages</h3>
          {shortages.length===0 ? <p className="text-sm text-stone-500">No resource shortages detected.</p> : <ul className="space-y-1 text-sm">{shortages.map((s:any)=>(<li key={s.activityId} className="border rounded p-2"><b>{s.activityName||s.activityId}</b> — {s.type} (<span className="text-xs">{s.severity}</span>)</li>))}</ul>}
        </Card>
      </div>
      {leveling && <Card>
        <h3 className="mb-2 text-lg font-semibold">Levelling review</h3>
        <p className="text-sm text-stone-600">{leveling.safeguard}</p>
        <ul className="space-y-1 text-sm">{leveling.suggestions.length===0 ? <p className="text-sm text-stone-500">No levelling suggestions needed.</p> : leveling.suggestions.map((s:any)=>(<li key={s.type} className="border rounded p-2"><b>{s.type}</b>: {s.message} <span className="text-xs text-stone-500 block mt-1">Requires revision workflow: {String(s.requiresRevisionWorkflow)}</span></li>))}</ul>
      </Card>}
    </section>
  );
}
