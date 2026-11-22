import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { getResourceLoading } from "../api/resourceApi";

export function ResourceLoadingPage() {
  const { projectId } = useParams();
  const pid: string = projectId || "";
  const [loading, setLoading] = useState<any>(null);
  const [groupBy, setGroupBy] = useState<"day"|"week"|"month">("day");

  const load = async () => {
    try {
      const r = await getResourceLoading(pid, groupBy);
      setLoading((r as any).data?.loading || null);
    } catch(e:any){ alert(String(e?.message||e)); }
  };
  useEffect(()=>{void load();},[pid, groupBy]);

  const totalUnits = loading ? loading.reduce((s:any,b:any)=>s+b.units,0) : 0;
  const peakDay = loading ? loading.reduce((peak:any,b:any)=> (b.units > peak.units ? b : peak), {units:0}) : null;

  return (
    <section className="space-y-6">
      <PageHeader title="Resource Loading" description="Daily, weekly and monthly resource loading showing allocation units by date. Use for resource histograms and availability-versus-demand review." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Loading controls</h3>
          <div className="space-y-2 text-sm">
            <select className="border rounded px-2 py-1 w-full" value={groupBy} onChange={e=>setGroupBy(e.target.value as "day"|"week"|"month")}><option value="day">Daily</option><option value="week">Weekly</option><option value="month">Monthly</option></select>
            <button className="rounded bg-ms-primary px-2 py-1 text-white w-full" onClick={load}>Refresh loading</button>
          </div>
          <div className="mt-3 space-y-1 text-sm">
            <div className="border rounded p-2"><span className="font-medium">Total allocation units:</span> <span className="float-right">{totalUnits.toFixed(2)}</span></div>
            {peakDay && <div className="border rounded p-2"><span className="font-medium">Peak day:</span> <span className="float-right">{peakDay.date}</span></div>}
          </div>
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Resource loading timeline</h3>
          {!loading || loading.length===0 ? <p className="text-sm text-stone-500">No loading data.</p> : <div className="overflow-x-auto border rounded">
            <table className="w-full text-sm">
              <thead><tr className="border-b"><th className="text-left p-2">Date</th><th className="text-left p-2">Units</th><th className="text-left p-2">Resource</th><th className="text-left p-2">Activity</th></tr></thead>
              <tbody>{loading.slice(0,50).map((b:any)=>(<tr key={`${b.date}-${b.resourceId}-${b.activityId}`} className="border-b"><td className="p-2">{b.date}</td><td className="p-2">{b.units.toFixed(2)}</td><td className="p-2">{b.resourceType} {b.resourceId}</td><td className="p-2">{b.activityName||b.activityId}</td></tr>))}</tbody>
            </table>
          </div>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Over-allocation indicators</h3>
          <p className="text-sm text-stone-600">Days where total units exceed 1.00 indicate potential over-allocation. Use the Over-Allocation Detection page for detailed conflict analysis. No dates or dependencies are modified automatically.</p>
        </Card>
      </div>
    </section>
  );
}
