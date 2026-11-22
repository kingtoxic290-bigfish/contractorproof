import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { createProcurementRequest, listProcurementRequests, addProcurementQuotation, selectProcurementQuotation, createProcurementPurchase, createProcurementDelivery } from "../api/procurementApi";
import { useAuth } from "../../../hooks/useAuth";

export function ProcurementPage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const [requests, setRequests] = useState<any[]>([]);
  const [form, setForm] = useState({ supplierName: "", notes: "", items: [{ description: "", unit: "", quantity: 1 }] });
  const [qForm, setQForm] = useState({ requestId: "", supplierName: "", quotedAmountMinor: 0 });

  const load = async () => {
    if (!projectId) return;
    try {
      const r = await listProcurementRequests(projectId);
      setRequests(((r as any).data?.requests) || []);
    } catch {}
  };
  useEffect(() => { void load(); }, [projectId]);

  const createReq = async () => {
    if (!projectId) return;
    await createProcurementRequest(projectId, { supplierName: form.supplierName, notes: form.notes, items: form.items });
    setForm({ supplierName: "", notes: "", items: [{ description: "", unit: "", quantity: 1 }] });
    await load();
  };
  const addQ = async () => {
    if (!qForm.requestId) return;
    await addProcurementQuotation(qForm.requestId, { supplierName: qForm.supplierName, quotedAmountMinor: Number(qForm.quotedAmountMinor) });
    await load();
  };
  const selectQ = async (requestId: string, quotationId: string) => {
    await selectProcurementQuotation(requestId, quotationId);
    await load();
  };
  const purchase = async (requestId: string) => {
    await createProcurementPurchase(requestId, { amountMinor: 0 });
    await load();
  };
  const deliver = async (requestId: string) => {
    await createProcurementDelivery(requestId, {});
    await load();
  };

  return (
    <section className="space-y-6">
      <PageHeader title="Procurement" description="Materials against BOQ, supplier quotations, purchases and deliveries." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Procurement Requests</h3>
          {requests.length===0 ? <p>No requests.</p> : <ul className="space-y-2">{requests.map((r:any)=>(<li key={r.id} className="rounded border p-2"><div className="flex justify-between"><span>{r.supplierName||"Request"} - {r.status}</span></div>{(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <div className="mt-1 flex gap-2 text-sm"><button className="underline" onClick={()=>purchase(r.id)}>Purchase</button><button className="underline" onClick={()=>deliver(r.id)}>Mark Delivered</button></div>}{r.ProcurementQuotation?.map((q:any)=>(<div key={q.id} className="mt-1 text-xs flex justify-between"><span>{q.supplierName} - {q.quotedAmountMinor} {q.isSelected?"(selected)":""}</span>{!q.isSelected && (hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="underline" onClick={()=>selectQ(r.id,q.id)}>Select</button>}</div>))}</li>))}</ul>}
        </Card>
        <Card>
          <h3 className="mb-2 text-lg font-semibold">Create Request</h3>
          <div className="space-y-2">
            <input className="w-full rounded border px-2 py-1" placeholder="Supplier name" value={form.supplierName} onChange={e=>setForm({...form,supplierName:e.target.value})} />
            <input className="w-full rounded border px-2 py-1" placeholder="Notes" value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} />
            {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={createReq}>Create</button>}
          </div>
          <div className="mt-4">
            <h4 className="mb-1 font-medium">Add Quotation</h4>
            <div className="space-y-1">
              <select className="w-full rounded border px-2 py-1" value={qForm.requestId} onChange={e=>setQForm({...qForm,requestId:e.target.value})}><option value="">Select request</option>{requests.map((r:any)=>(<option key={r.id} value={r.id}>{r.id}</option>))}</select>
              <input className="w-full rounded border px-2 py-1" placeholder="Supplier" value={qForm.supplierName} onChange={e=>setQForm({...qForm,supplierName:e.target.value})} />
              <input className="w-full rounded border px-2 py-1" type="number" placeholder="AmountMinor" value={qForm.quotedAmountMinor} onChange={e=>setQForm({...qForm,quotedAmountMinor:Number(e.target.value)})} />
              {(hasRole("CONTRACTOR","CLIENT","ADMIN")) && <button className="rounded bg-ms-primary px-2 py-1 text-white" onClick={addQ}>Add Quotation</button>}
            </div>
          </div>
        </Card>
      </div>
    </section>
  );
}
