import { useEffect, useState } from "react";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { getResourceAvailability, setResourceCalendar, createResourceUnavailability } from "../api/resourceApi";
import { listWorkers } from "../api/workforceApi";
import { listEquipment } from "../api/resourceApi";
import { listTeams } from "../api/resourceApi";
import { apiRequest } from "../../../services/api/client";
import { useAuth } from "../../../hooks/useAuth";

function pickId(v: any): string | null { if (!v) return null; if (typeof v === "string") return v; return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null; }

export function ResourceAvailabilityPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("CONTRACTOR", "ADMIN");
  const [contractorId, setContractorId] = useState<string | null>(null);
  const [resourceType, setResourceType] = useState("WORKER");
  const [resourceId, setResourceId] = useState("");
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0,10));
  const [endDate, setEndDate] = useState(new Date(Date.now()+86400000*14).toISOString().slice(0,10));
  const [availability, setAvailability] = useState<any>(null);
  const [workers, setWorkers] = useState<any[]>([]);
  const [equipment, setEquipment] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);

  useEffect(() => { let c=false; (async()=>{ try { const r:any=await apiRequest("/contractors/me"); const id=pickId(r)||pickId(r?.contractor)||pickId(r?.data); if (id && !c) setContractorId(id);} catch {} })(); return ()=>{c=true}; }, []);

  const loadResources = async () => {
    if (!contractorId) return;
    try {
      const [w, eq, tm] = await Promise.all([listWorkers(contractorId), listEquipment(contractorId), listTeams(contractorId)]);
      setWorkers(((w as any).data?.workers)||[]);
      setEquipment(((eq as any).data?.equipment)||[]);
      setTeams(((tm as any).data?.teams)||[]);
    } catch {}
  };
  useEffect(()=>{void loadResources();},[contractorId]);

  const checkAvailability = async () => {
    if (!resourceId) return;
    try {
      const r = await getResourceAvailability(resourceType, resourceId, startDate, endDate);
      setAvailability((r as any).data?.availability || null);
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  const doSetCalendar = async () => {
    const wd = window.prompt("Working days (1=Mon..7=Sun, comma separated, e.g. 1,2,3,4,5):", "1,2,3,4,5");
    if (!wd) return;
    try {
      await setResourceCalendar(resourceType, resourceId, { timezone: "UTC", workingDays: wd.split(",").map((s:any)=>Number(s.trim())).filter((n:any)=>!isNaN(n)) });
      alert("Calendar updated.");
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  const doUnavailability = async () => {
    const title = window.prompt("Unavailability title (e.g. Annual leave, Maintenance):");
    if (!title) return;
    const s = window.prompt("Start date (YYYY-MM-DD):");
    if (!s) return;
    const e = window.prompt("End date (YYYY-MM-DD) or blank for all-day:");
    const type = window.prompt("Type (leave/maintenance/downtime/other):", "other");
    try {
      await createResourceUnavailability(resourceType, resourceId, { type, title, startDate: s, endDate: e || null });
      alert("Unavailability recorded.");
      await checkAvailability();
    } catch(err:any){ alert(String(err?.message||err)); }
  };

  const resources = resourceType==="WORKER"?workers:resourceType==="EQUIPMENT"?equipment:teams;
  const active = resources.filter((r:any)=>String(r.status||"ACTIVE")==="ACTIVE");

  return (
    <section className="space-y-6">
      <PageHeader title="Resource Availability" description="Check working-day availability for workers, equipment and teams. Availability accounts for resource calendars, leave/maintenance and existing allocation demand." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Select resource</h3>
          <select className="border rounded px-2 py-1 mb-2" value={resourceType} onChange={e=>setResourceType(e.target.value)}><option value="WORKER">Worker</option><option value="EQUIPMENT">Equipment</option><option value="TEAM">Team</option></select>
          <select className="border rounded px-2 py-1 mb-2 w-full" value={resourceId} onChange={e=>setResourceId(e.target.value)}><option value="">Select resource</option>{active.map((r:any)=><option key={r.id} value={r.id}>{r.name||`${r.firstName} ${r.lastName}`}</option>)}</select>
          <div className="grid grid-cols-2 gap-2 mb-2">
            <input type="date" className="border rounded px-2 py-1" value={startDate} onChange={e=>setStartDate(e.target.value)} />
            <input type="date" className="border rounded px-2 py-1" value={endDate} onChange={e=>setEndDate(e.target.value)} />
          </div>
          <button className="rounded bg-ms-primary px-2 py-1 text-white w-full" onClick={checkAvailability}>Check availability</button>
          {canManage && <div className="mt-2 space-y-1">
            <button className="text-xs underline w-full text-left" onClick={doSetCalendar}>Set resource calendar</button>
            <button className="text-xs underline w-full text-left" onClick={doUnavailability}>Record leave / maintenance</button>
          </div>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Availability result</h3>
          {!availability ? <p className="text-sm text-stone-500">Select a resource and date range, then check availability.</p> : <div className="space-y-2 text-sm">
            <div className="border rounded p-2"><span className="font-medium">Total working days:</span> <span className="float-right">{availability.totalWorkingDays}</span></div>
            <div className="border rounded p-2"><span className="font-medium">Unavailable days:</span> <span className="float-right">{availability.unavailableDays}</span></div>
            <div className="border rounded p-2"><span className="font-medium">Allocated units:</span> <span className="float-right">{availability.allocatedUnits.toFixed(2)}</span></div>
            <div className="border rounded p-2"><span className="font-medium">Available units:</span> <span className="float-right">{availability.availableUnits.toFixed(2)}</span></div>
            <div className="border rounded p-2"><span className="font-medium">Utilization:</span> <span className="float-right">{availability.utilizationPercent}%</span></div>
            {availability.allocations.length ? <div><h4 className="font-medium text-xs mb-1">Overlapping allocations:</h4><ul className="space-y-1 text-xs">{availability.allocations.map((a:any)=><li key={a.id}>{a.activityId} — {a.plannedStartDate?String(a.plannedStartDate).slice(0,10):""} to {a.plannedFinishDate?String(a.plannedFinishDate).slice(0,10):""} ({a.allocationUnits??a.allocationPercent??1} units)</li>)}</ul></div> : null}
          </div>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">How availability works</h3>
          <p className="text-sm text-stone-600">Availability = working days (from resource calendar, default Mon–Fri) minus holidays, minus leave/maintenance, minus existing allocation demand. Utilization shows the share of working days already committed.</p>
        </Card>
      </div>
    </section>
  );
}
