import { useEffect, useState } from "react";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { listEquipment, createEquipment, listTeams, createTeam, addTeamMember } from "../api/resourceApi";
import { apiRequest } from "../../../services/api/client";
import { useAuth } from "../../../hooks/useAuth";

function pickId(v: any): string | null { if (!v) return null; if (typeof v === "string") return v; return v.id || v.contractorId || v.data?.id || v.data?.contractor?.id || null; }

export function ResourceRegisterPage() {
  const { hasRole } = useAuth();
  const canManage = hasRole("CONTRACTOR", "ADMIN");
  const [contractorId, setContractorId] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [eqForm, setEqForm] = useState({ name: "", category: "", type: "", unit: "", hourlyRateMinor: "", dailyRateMinor: "" });
  [hasRole("CONTRACTOR", "ADMIN")];
  useEffect(() => { let c=false; (async()=>{ try { const r:any=await apiRequest("/contractors/me"); const id=pickId(r)||pickId(r?.contractor)||pickId(r?.data); if (id && !c) setContractorId(id);} catch {} })(); return ()=>{c=true}; }, []);

  const load = async () => {
    if (!contractorId) return;
    try {
      const [eq, tm] = await Promise.all([listEquipment(contractorId), listTeams(contractorId)]);
      setEquipment(((eq as any).data?.equipment)||[]);
      setTeams(((tm as any).data?.teams)||[]);
    } catch {}
  };
  useEffect(()=>{void load();},[contractorId]);

  const doCreateEquipment = async () => {
    if (!contractorId || !eqForm.name) return;
    try {
      await createEquipment(contractorId, { name: eqForm.name, category: eqForm.category || null, type: eqForm.type || null, unit: eqForm.unit || null, hourlyRateMinor: eqForm.hourlyRateMinor || null, dailyRateMinor: eqForm.dailyRateMinor || null });
      setEqForm({name:"",category:"",type:"",unit:"",hourlyRateMinor:"",dailyRateMinor:""});
      await load();
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  const doCreateTeam = async () => {
    if (!contractorId) return;
    const name = window.prompt("Team name:");
    if (!name) return;
    try {
      await createTeam(contractorId, { name, description: "" });
      await load();
    } catch(e:any){ alert(String(e?.message||e)); }
  };

  const doAddMember = async (teamId: string) => {
    const workerId = window.prompt("Worker ID to add:");
    if (!workerId) return;
    try { await addTeamMember(teamId, workerId); await load(); } catch(e:any){ alert(String(e?.message||e)); }
  };

  return (
    <section className="space-y-6">
      <PageHeader title="Resource Register" description="Labour, equipment, teams, supervisors and specialist trades for this contractor. Equipment and team records are contractor-private." />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Equipment</h3>
          {canManage ? <div className="mb-3 grid gap-2 text-sm border rounded p-2">
            <input className="border rounded px-2 py-1" placeholder="Equipment name" value={eqForm.name} onChange={e=>setEqForm({...eqForm,name:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Type (excavator, truck...)" value={eqForm.type} onChange={e=>setEqForm({...eqForm,type:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Unit (hour/day)" value={eqForm.unit} onChange={e=>setEqForm({...eqForm,unit:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Hourly rate (minor)" value={eqForm.hourlyRateMinor} onChange={e=>setEqForm({...eqForm,hourlyRateMinor:e.target.value})} />
            <input className="border rounded px-2 py-1" placeholder="Daily rate (minor)" value={eqForm.dailyRateMinor} onChange={e=>setEqForm({...eqForm,dailyRateMinor:e.target.value})} />
            <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={doCreateEquipment}>Add equipment</button>
          </div> : <p className="text-sm text-stone-600">Equipment management requires contractor/admin access.</p>}
          <ul className="space-y-1 text-sm">{equipment.length===0 ? <p className="text-sm text-stone-500">No equipment registered.</p> : equipment.map((e:any)=>(<li key={e.id} className="border rounded p-2"><b>{e.name}</b> — {e.type||"—"} {e.unit?`(${e.unit})`:""} <span className="text-xs text-stone-500">status: {e.status}</span></li>))}</ul>
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Workforce Teams</h3>
          {canManage ? <button className="rounded bg-ms-primary px-2 py-1 text-white mb-3" onClick={doCreateTeam}>Create team</button> : null}
          <ul className="space-y-1 text-sm">{teams.length===0 ? <p className="text-sm text-stone-500">No teams registered.</p> : teams.map((t:any)=>(<li key={t.id} className="border rounded p-2"><b>{t.name}</b> {t.description?`— ${t.description}`:""} <span className="text-xs text-stone-500">members: {(t.members||[]).length} status: {t.status}</span> <button className="text-xs underline ml-2" onClick={()=>void doAddMember(t.id)}>Add member</button></li>))}</ul>
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Notes</h3>
          <p className="text-sm text-stone-600">Individual labour workers are managed on the Workforce page. Teams group existing workers for team-level allocation. Equipment rates are contractor-private and not shared with clients.</p>
        </Card>
      </div>
    </section>
  );
}
