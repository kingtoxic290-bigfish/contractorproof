import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { calculateResourceCosts } from "../api/resourceApi";

function minorToMajor(minor: number): string { return (minor/100).toFixed(2); }

export function ResourceCostingPage() {
  const { projectId } = useParams();
  const pid: string = projectId || "";
  const [costs, setCosts] = useState<any>(null);

  const load = async () => {
    try {
      const r = await calculateResourceCosts(pid);
      setCosts((r as any).data?.costs || null);
    } catch(e:any){ alert(String(e?.message||e)); }
  };
  useEffect(()=>{void load();},[pid]);

  return (
    <section className="space-y-6">
      <PageHeader title="Resource Costing" description="Planned labour and equipment costs by activity, resource and project. Rates are contractor-private estimates, not client-approved contract amounts." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Project total</h3>
          {!costs ? <p className="text-sm text-stone-500">Loading costs...</p> : <div className="space-y-2 text-sm">
            <div className="border rounded p-2"><span className="font-medium">Total planned cost:</span> <span className="float-right font-mono">{minorToMajor(costs.totalPlannedCostMinor)} {costs.totalPlannedCostCurrency}</span></div>
            <p className="text-xs text-stone-500">{costs.note}</p>
          </div>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Cost by activity</h3>
          {!costs || !costs.costByActivity.length ? <p className="text-sm text-stone-500">No cost data.</p> : <ul className="space-y-1 text-sm">{costs.costByActivity.map((c:any)=>(<li key={c.activityId} className="border rounded p-2"><div className="flex justify-between"><span>Activity {c.activityId}</span><span className="font-mono">{minorToMajor(c.totalCostMinor)}</span></div><span className="text-xs text-stone-500">{c.allocationCount} allocation(s)</span></li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Cost by resource</h3>
          {!costs || !costs.costByResource.length ? <p className="text-sm text-stone-500">No cost data.</p> : <ul className="space-y-1 text-sm">{costs.costByResource.map((c:any)=>(<li key={`${c.resourceType}:${c.resourceId}`} className="border rounded p-2"><div className="flex justify-between"><span>{c.resourceType} {c.resourceId}</span><span className="font-mono">{minorToMajor(c.totalCostMinor)}</span></div><span className="text-xs text-stone-500">{c.allocationCount} allocation(s)</span></li>))}</ul>}
        </Card>
      </div>
    </section>
  );
}
