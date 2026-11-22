import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { createProcurementDelivery } from "../../procurement/api/procurementApi";
import { useAuth } from "../../../hooks/useAuth";

export function SiteMaterialsPage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const [rows,setRows]=useState<any[]>([]); const [error,setError]=useState<string|null>(null);
  const load=async()=>{ if(!projectId) return; try{ setRows((await siteOpsApi.materials(projectId)).data.materials||[]);}catch(e:any){setError(String(e?.message||e));}};
  useEffect(()=>{void load();},[projectId]);
  const confirm=(reqId:string)=>async()=>{ try{ await createProcurementDelivery(reqId,{ status:"DELIVERED", receivedConfirmed:true, notes:"Received on site (confirmed)" }); await load(); }catch(e:any){setError(String(e?.message||e));}};
  const reportIssue=(reqId:string)=>async()=>{ const shortageNotes=prompt("Shortage/damage/issue notes (expected delivery is not counted as received)"); if(shortageNotes==null) return; try{ await createProcurementDelivery(reqId,{ status:"DELIVERED", receivedConfirmed:false, shortageNotes }); await load(); }catch(e:any){setError(String(e?.message||e));}};
  return <div className="space-y-4"><PageHeader title="Materials & Deliveries" description="Expected vs received deliveries from procurement records. Expected deliveries are not counted as received." />
    {error?<Card><p className="text-red-600 text-sm">{error}</p></Card>:null}
    <Card>{rows.length?<ul className="space-y-2 text-sm">{rows.map((r:any)=><li key={r.requestId} className="border rounded p-2"><div className="font-medium">Request {r.requestId.slice(0,8)} — {r.status} — {r.supplierName||"Supplier"}</div>
      <div>Purchases: {(r.purchases||[]).length} · Deliveries: {(r.deliveries||[]).length} · Expected (not received): {r.expected?"Yes":"No"} · Received confirmed: {r.received?"Yes":"No"} · Outstanding delivery issues: {r.outstandingIssues}</div>
      <ul className="ml-4 list-disc">{(r.deliveries||[]).map((d:any)=><li key={d.id}>{new Date(d.deliveredAt).toLocaleDateString()} — {d.receivedConfirmed?"Received confirmed":"Not confirmed/issue"} {d.shortageNotes?`· shortage: ${d.shortageNotes}`:""}{d.damageNotes?` · damage: ${d.damageNotes}`:""}</li>)}</ul>
      {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && (r.purchases||[]).length>0 ? <div className="mt-1 flex gap-2"><button className="underline" onClick={confirm(r.requestId)}>Confirm receipt</button><button className="underline" onClick={reportIssue(r.requestId)}>Report shortage/damage (not received)</button></div>:null}
    </li>)}</ul>:<p className="text-sm text-stone-600">No procurement/material records.</p>}</Card>
  </div>;
}
