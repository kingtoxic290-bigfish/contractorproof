import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { allocateResource, listAllocationsForActivity, removeResourceAllocation } from "../api/resourceApi";
import { listWorkers } from "../api/workforceApi";
import { listEquipment } from "../api/resourceApi";
import { listTeams } from "../api/resourceApi";
import { apiRequest } from "../../../services/api/client";
import { useAuth } from "../../../hooks/useAuth";

function pickId(v: any): string | null { if (!v) return null; if (typeof v === "string") return v; return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null; }

export function ActivityResourceAllocationPage() {
  const { projectId } = useParams();
  const pid: string = projectId || "";
  const { hasRole } = useAuth();
  const canManage = hasRole("CONTRACTOR", "ADMIN");
  const [contractorId, setContractorId] = useState<string | null>(null);
  const [activityId, setActivityId] = useState<string | null>(null);
  const [activities, setActivities] = useState<any[]>([]);
  const [workers, setWorkers] = useState<any[]>([]);
  const [equipment, setEquipment] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [allocations, setAllocations] = useState<any[]>([]);
  const [allocForm, setAllocForm] = useState({ resourceType: "WORKER", resourceId: "", plannedStartDate: new Date().toISOString().slice(0,10), plannedFinishDate: "", allocationUnits: "1", allocationPercent: "", plannedHours: "", role: "" });

  useEffect(() => { let c=false; (async()=>{ try { const r:any=await apiRequest("/contractors/me"); const id=pickId(r)||pickId(r?.contractor)||pickId(r?.data); if (id && !c) setContractorId(id);} catch {} })(); return ()=>{c=true}; }, []);

  const load = async () => {
    if (!pid || !contractorId) return;
    try {
      const [w, eq, tm] = await Promise.all([listWorkers(contractorId), listEquipment(contractorId), listTeams(contractorId)]);
      setWorkers(((w as any).data?.workers)||[]);
      setEquipment(((eq as any).data?.equipment)||[]);
      setTeams(((tm as any).data?.teams)||[]);
      const pr:any = await apiRequest(`/programme/programmes/${encodeURIComponent(pid)}/activities`);
      setActivities(((pr as any).data?.activities)||[]);
    } catch {}
  };
  useEffect(()=>{void load();},[pid, contractorId]);

  const loadAllocations = async () => {
    if (!activityId) return;
    try {
      const r = await listAllocationsForActivity(activityId);
      setAllocations(((r as any).data?.allocations)||[]);
    } catch {}
  };

  const doAllocate = async () => {
    if (!pid || !activityId || !allocForm.resourceId) return;
    try {
      const fkField = allocForm.resourceType === "WORKER" ? "workerId" : allocForm.resourceType === "EQUIPMENT" ? "equipmentId" : "teamId";
      await allocateResource(pid, { activityId, resourceType: allocForm.resourceType, [fkField]: allocForm.resourceId, plannedStartDate: allocForm.plannedStartDate, plannedFinishDate: allocForm.plannedFinishDate || null, allocationUnits: allocForm.allocationUnits ? Number(allocForm.allocationUnits) : null, allocationPercent: allocForm.allocationPercent ? Number(allocForm.allocationPercent) : null, plannedHours: allocForm.plannedHours ? Number(allocForm.plannedHours) : null, role: allocForm.role || null });
      setAllocForm({resourceType:"WORKER",resourceId:"",plannedStartDate:new Date().toISOString().slice(0,10),plannedFinishDate:"",allocationUnits:"1",allocationPercent:"",plannedHours:"",role:""});
      await loadAllocations();
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  const doRemove = async (id: string) => {
    if (!window.confirm("Remove this allocation? History is preserved.")) return;
    try { await removeResourceAllocation(id); await loadAllocations(); } catch(e:any){ alert(String(e?.message||e)); }
  };

  const activeWorkers = workers.filter((w:any)=>String(w.status||"ACTIVE")==="ACTIVE");
  const activeEquipment = equipment.filter((e:any)=>String(e.status||"ACTIVE")==="ACTIVE");

  const allocationRows = allocations.map((a:any)=>{
    const res = a.Worker||a.Equipment||a.Team;
    const resName = res?(res.name||`${res.firstName} ${res.lastName}`):String(a.resourceId||"");
    const startDate = a.plannedStartDate?String(a.plannedStartDate).slice(0,10):"";
    const finishDate = a.plannedFinishDate?` to ${String(a.plannedFinishDate).slice(0,10)}`:"";
    return (<li key={a.id} className="border rounded p-2"><div className="flex justify-between gap-2"><div><b>{a.resourceType}</b> {resName} {a.role?`— ${a.role}`:""} <span className="text-xs text-stone-500">{startDate}{finishDate}</span></div><div className="text-right"><span className="text-xs text-stone-500">{a.status}</span> {canManage && <button className="text-xs underline ml-2 text-red-600" onClick={()=>void doRemove(a.id)}>Remove</button>}</div></div></li>);
  });

  return (
    <section className="space-y-6">
      <PageHeader title="Activity Resource Allocation" description="Assign labour, equipment and teams to programme activities with dates, units and hours. Allocations are audited and can be updated or removed." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Select activity</h3>
          <select className="w-full border rounded px-2 py-1" value={activityId||""} onChange={e=>{setActivityId(e.target.value); void loadAllocations();}}><option value="">Select activity</option>{activities.map((a:any)=><option key={a.id} value={a.id}>{a.name} {a.isMilestone?"(milestone)":""}</option>)}</select>
          {activityId && <button className="w-full rounded bg-ms-primary px-2 py-1 text-white mt-2 text-xs" onClick={loadAllocations}>Refresh allocations</button>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Allocate resource</h3>
          {canManage && activityId ? <div className="space-y-2 text-sm">
            <select className="border rounded px-2 py-1" value={allocForm.resourceType} onChange={e=>setAllocForm({...allocForm,resourceType:e.target.value})}><option value="WORKER">Worker</option><option value="EQUIPMENT">Equipment</option><option value="TEAM">Team</option></select>
            <select className="border rounded px-2 py-1" value={allocForm.resourceId} onChange={e=>setAllocForm({...allocForm,resourceId:e.target.value})}><option value="">Select resource</option>{allocForm.resourceType==="WORKER"?activeWorkers.map((w:any)=><option key={w.id} value={w.id}>{w.firstName} {w.lastName} ({w.role||"—"})</option>):allocForm.resourceType==="EQUIPMENT"?activeEquipment.map((e:any)=><option key={e.id} value={e.id}>{e.name} ({e.type||"—"})</option>):teams.map((t:any)=><option key={t.id} value={t.id}>{t.name}</option>)}</select>
            <div className="grid grid-cols-2 gap-2"><input type="date" className="border rounded px-2 py-1" value={allocForm.plannedStartDate} onChange={e=>setAllocForm({...allocForm,plannedStartDate:e.target.value})} /><input type="date" className="border rounded px-2 py-1" value={allocForm.plannedFinishDate} onChange={e=>setAllocForm({...allocForm,plannedFinishDate:e.target.value})} /></div>
            <input className="border rounded px-2 py-1" placeholder="Units (0-10)" value={allocForm.allocationUnits} onChange={e=>setAllocForm({...allocForm,allocationUnits:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Percent (1-100)" value={allocForm.allocationPercent} onChange={e=>setAllocForm({...allocForm,allocationPercent:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Planned hours" value={allocForm.plannedHours} onChange={e=>setAllocForm({...allocForm,plannedHours:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Role on activity" value={allocForm.role} onChange={e=>setAllocForm({...allocForm,role:e.target.value})} />
            <button className="rounded bg-ms-primary px-2 py-1 text-white w-full" onClick={doAllocate}>Allocate</button>
          </div> : <p className="text-sm text-stone-600">Allocation requires contractor/admin access and an activity selection.</p>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Allocations for activity</h3>
          {allocations.length===0 ? <p className="text-sm text-stone-500">No resource allocations.</p> : <ul className="space-y-1 text-sm">{allocationRows}</ul>}
        </Card>
      </div>
    </section>
  );
}
