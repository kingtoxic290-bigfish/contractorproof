import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";

export function SiteReportsPage() {
  const { projectId } = useParams();
  const [rows,setRows]=useState<any[]>([]);
  useEffect(()=>{ if(!projectId) return; siteOpsApi.listDiaries(projectId).then(r=>setRows(r.data.diaries||[])).catch(()=>{}); },[projectId]);
  return <div className="space-y-4"><PageHeader title="Daily Site Reports" description="Readable report views generated from daily diaries (print/export via browser or existing document flows)." />
    {rows.length? rows.map((r:any)=><Card key={r.id}><div className="flex justify-between"><h3 className="font-semibold">Daily Report — {new Date(r.reportDate).toLocaleDateString()}</h3><button className="underline text-sm" onClick={()=>window.print()}>Print</button></div>
      <div className="text-sm mt-2 space-y-1"><div><b>Status:</b> {r.status} {r.isFinalized?"(finalized history preserved)":""} · <b>Visibility:</b> {r.visibility}</div>
      <div><b>Summary:</b> {r.summary}</div><div><b>Weather/conditions:</b> {r.weather||"—"} / {r.siteConditions||"—"}</div>
      <div><b>Work carried out:</b> {r.workCarriedOut||"—"}</div><div><b>Activities:</b> {(r.Activities||[]).map((a:any)=>a.activityName).join(", ")||"—"}</div>
      <div><b>Delays:</b> {r.delays||"—"}</div><div><b>Instructions/observations:</b> {r.siteInstructions||"—"}</div><div><b>Safety observations:</b> {r.safetyObservations||"—"} <span className="text-xs text-stone-500">(not regulatory certification)</span></div>
      <div><b>Evidence links:</b> {(r.EvidenceLinks||[]).length}</div></div></Card>) : <Card><p className="text-sm text-stone-600">No reports yet.</p></Card>}
  </div>;
}
