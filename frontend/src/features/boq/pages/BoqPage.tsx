import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import {
  approveBoq,
  createBoq,
  createBoqFromTemplate,
  createBoqItem,
  createBoqSection,
  deleteBoqItem,
  deleteBoqSection,
  getBoq,
  listBoqTemplates,
  listBoqs,
  rejectBoq,
  submitBoqForApproval,
  updateBoq,
  updateBoqItem,
  updateBoqSection,
  upsertBoqAdjustments,
} from "../api/boqApi";
import { useAuth } from "../../../hooks/useAuth";

const ITEM_TYPES = ["MEASURED", "PRELIMINARY", "PROVISIONAL_SUM", "PRIME_COST", "CONTINGENCY", "ADJUSTMENT"];

function formatMinor(v: number | null | undefined, currency = "TZS") {
  const n = typeof v === "number" ? v : 0;
  return `${currency} ${(n / 100).toLocaleString()}`;
}

export function BoqPage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const [boqs, setBoqs] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedBoqId, setSelectedBoqId] = useState<string | null>(null);
  const [boq, setBoq] = useState<any>(null);
  const [boqLoading, setBoqLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createForm, setCreateForm] = useState({ title: "", description: "", assumptions: "", exclusions: "", notes: "" });
  const [sectionEdit, setSectionEdit] = useState<any>(null);
  const [itemEdit, setItemEdit] = useState<any>(null);
  const [boqMetaEdit, setBoqMetaEdit] = useState({ assumptions: "", exclusions: "", notes: "" });

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const [b, t] = await Promise.all([listBoqs(projectId), listBoqTemplates()]);
      setBoqs(((b as any).data?.boqs) || []);
      setTemplates(((t as any).data?.templates) || []);
    } catch (e: any) {
      setBoqs([]);
      setError(e?.message || "Failed to load BOQs");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const loadBoq = async (boqId: string) => {
    setBoqLoading(true);
    setError(null);
    try {
      const res = await getBoq(boqId);
      const full = (res as any).data?.boq || null;
      setBoq(full);
      setBoqMetaEdit({
        assumptions: full?.assumptions || "",
        exclusions: full?.exclusions || "",
        notes: full?.notes || "",
      });
      setAdjustments(
        (full?.BoqAdjustment || []).map((a: any) => ({
          id: a.id,
          type: a.type || "OTHER",
          description: a.description || "",
          isPercentage: !!a.isPercentage,
          percentage: a.percentage ?? "",
          amountMinor: a.amountMinor ?? 0,
        }))
      );
    } catch (e: any) {
      setError(e?.message || "Failed to load BOQ");
    } finally {
      setBoqLoading(false);
    }
  };

  useEffect(() => {
    if (selectedBoqId) void loadBoq(selectedBoqId);
    else {
      setBoq(null);
      setAdjustments([]);
    }
  }, [selectedBoqId]);

  const canManage = hasRole("CLIENT", "ADMIN") || hasRole("CONTRACTOR") || hasRole("CONSULTANT");
  const saveSection = async () => {
    if (isLocked || !canManage) return;
    setMutating(true);
    setError(null);
    try {
      if (sectionEdit?.id) {
        await updateBoqSection(sectionEdit.id, sectionEdit);
      } else if (selectedBoqId) {
        await createBoqSection(selectedBoqId, sectionEdit);
      }
      setSectionEdit(null);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to save section");
    } finally {
      setMutating(false);
    }
  };

  const reorderSection = async (section: any, delta: number) => {
    if (isLocked || !canManage) return;
    const sorted = [...sections].sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0));
    const idx = sorted.findIndex((s:any)=>s.id===section.id);
    const other = sorted[idx + delta];
    if (!other) return;
    setMutating(true);
    setError(null);
    try {
      await updateBoqSection(section.id, { sortOrder: other.sortOrder ?? (idx+delta) });
      await updateBoqSection(other.id, { sortOrder: section.sortOrder ?? idx });
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to reorder section");
    } finally {
      setMutating(false);
    }
  };

  const saveItem = async () => {
    if (isLocked || !canManage) return;
    setMutating(true);
    setError(null);
    try {
      if (itemEdit?.id) {
        await updateBoqItem(itemEdit.id, {
          ...itemEdit,
          quantity: Number(itemEdit.quantity) || 0,
          rateMinor: Number(itemEdit.rateMinor) || 0,
          sectionId: itemEdit.sectionId || null,
        });
      } else if (selectedBoqId) {
        await createBoqItem(selectedBoqId, {
          ...itemEdit,
          quantity: Number(itemEdit.quantity) || 0,
          rateMinor: Number(itemEdit.rateMinor) || 0,
          sectionId: itemEdit.sectionId || null,
        });
      }
      setItemEdit(null);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to save item");
    } finally {
      setMutating(false);
    }
  };

  const reorderItem = async (item: any, delta: number) => {
    if (isLocked || !canManage) return;
    const sorted = [...items].sort((a,b)=>(a.sortOrder??0)-(b.sortOrder??0));
    const idx = sorted.findIndex((it:any)=>it.id===item.id);
    const other = sorted[idx + delta];
    if (!other) return;
    setMutating(true);
    setError(null);
    try {
      await updateBoqItem(item.id, { sortOrder: other.sortOrder ?? (idx+delta) });
      await updateBoqItem(other.id, { sortOrder: item.sortOrder ?? idx });
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to reorder item");
    } finally {
      setMutating(false);
    }
  };

  const moveItemToSection = async (item: any, sectionId: string | null) => {
    if (isLocked || !canManage) return;
    setMutating(true);
    setError(null);
    try {
      await updateBoqItem(item.id, { sectionId });
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to move item");
    } finally {
      setMutating(false);
    }
  };

  const saveBoqMeta = async () => {
    if (!selectedBoqId || isLocked || !canManage) return;
    setMutating(true);
    setError(null);
    try {
      await updateBoq(selectedBoqId, boqMetaEdit);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to save");
    } finally {
      setMutating(false);
    }
  };

  const fromTemplate = async (templateId: string) => {
    if (!projectId) return;
    setMutating(true);
    setError(null);
    try {
      await createBoqFromTemplate({ projectId, templateId, title: createForm.title || undefined });
      await load();
    } catch (e: any) {
      setError(e?.message || "Failed to create BOQ from template");
    } finally {
      setMutating(false);
    }
  };

  const addSection = async () => {
    if (!selectedBoqId || isLocked) return;
    setMutating(true);
    setError(null);
    try {
      await createBoqSection(selectedBoqId, sectionForm);
      setSectionForm({ title: "", sectionNumber: "" });
      await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to add section");
    } finally {
      setMutating(false);
    }
  };

  const removeSection = async (sectionId: string) => {
    if (isLocked) return;
    setMutating(true);
    setError(null);
    try {
      await deleteBoqSection(sectionId);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to delete section");
    } finally {
      setMutating(false);
    }
  };

  const addItem = async () => {
    if (!selectedBoqId || isLocked) return;
    setMutating(true);
    setError(null);
    try {
      await createBoqItem(selectedBoqId, {
        ...itemForm,
        quantity: Number(itemForm.quantity) || 0,
        rateMinor: Number(itemForm.rateMinor) || 0,
        sectionId: itemForm.sectionId || null,
      });
      setItemForm({ description: "", unit: "", quantity: 1, rateMinor: 0, itemType: "MEASURED", sectionId: "", code: "", itemNumber: "", notes: "" });
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to add item");
    } finally {
      setMutating(false);
    }
  };

  const editItem = async (itemId: string, patch: any) => {
    if (isLocked) return;
    setMutating(true);
    setError(null);
    try {
      await updateBoqItem(itemId, patch);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to update item");
    } finally {
      setMutating(false);
    }
  };

  const removeItem = async (itemId: string) => {
    if (isLocked) return;
    setMutating(true);
    setError(null);
    try {
      await deleteBoqItem(itemId);
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to delete item");
    } finally {
      setMutating(false);
    }
  };

  const saveAdjustments = async () => {
    if (!selectedBoqId || isLocked) return;
    setMutating(true);
    setError(null);
    try {
      const payload = adjustments.map((a, idx) => ({
        type: a.type || "OTHER",
        description: a.description || "Adjustment",
        isPercentage: !!a.isPercentage,
        percentage: a.isPercentage ? Number(a.percentage) || 0 : null,
        amountMinor: a.isPercentage ? 0 : Math.round(Number(a.amountMinor) || 0),
        sortOrder: idx,
      }));
      await upsertBoqAdjustments(selectedBoqId, { adjustments: payload });
      if (selectedBoqId) await loadBoq(selectedBoqId);
    } catch (e: any) {
      setError(e?.message || "Failed to save adjustments");
    } finally {
      setMutating(false);
    }
  };

  const sections = boq?.BoqSection || [];
  const items = boq?.BoqItem || [];

  return (
    <section className="space-y-6">
      <PageHeader title="BOQ Management" description="Create, edit, calculate and manage Bill of Quantities." />
      {error ? <Card><p className="text-sm text-red-600">{error}</p></Card> : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <h3 className="mb-3 text-lg font-semibold">BOQs</h3>
          {loading ? <p>Loading...</p> : boqs.length === 0 ? <p>No BOQs yet.</p> : (
            <ul className="space-y-2">
              {boqs.map((b: any) => (
                <li key={b.id} className={`rounded border p-3 ${selectedBoqId === b.id ? "border-[#0f3d3a]" : "border-stone-200"}`}>
                  <div className="flex items-center justify-between">
                    <button className="text-left" onClick={() => setSelectedBoqId(b.id)}>
                      <p className="font-medium">{b.title} (v{b.version})</p>
                      <p className="text-sm text-stone-600">Status: {b.status} {b.isOfficial ? "· Official" : ""}</p>
                      <p className="text-sm text-stone-600">Total: {formatMinor(b.totalMinor, b.currency)}</p>
                    </button>
                    <div className="flex gap-2">
                      {canManage && b.status === "DRAFT" ? <button className="text-sm underline" onClick={async()=>{setMutating(true); try{await submitBoqForApproval(b.id); await load(); if(selectedBoqId===b.id) await loadBoq(b.id);}catch(e:any){setError(e?.message);} finally{setMutating(false);}}>Submit</button> : null}
                      {(hasRole("CLIENT","ADMIN")) && b.status === "PENDING_APPROVAL" ? <><button className="text-sm underline" onClick={async()=>{setMutating(true); try{await approveBoq(b.id); await load(); if(selectedBoqId===b.id) await loadBoq(b.id);}catch(e:any){setError(e?.message);} finally{setMutating(false);}}>Approve</button><button className="text-sm underline" onClick={async()=>{setMutating(true); try{await rejectBoq(b.id); await load(); if(selectedBoqId===b.id) await loadBoq(b.id);}catch(e:any){setError(e?.message);} finally{setMutating(false);}}>Reject</button></> : null}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <h3 className="mb-3 text-lg font-semibold">Create BOQ</h3>
          <div className="space-y-2">
            <input className="w-full rounded border px-2 py-1" placeholder="Title" value={createForm.title} onChange={e=>setCreateForm({...createForm,title:e.target.value})} />
            <textarea className="w-full rounded border px-2 py-1" placeholder="Description" value={createForm.description} onChange={e=>setCreateForm({...createForm,description:e.target.value})} />
            <textarea className="w-full rounded border px-2 py-1" placeholder="Assumptions" value={createForm.assumptions} onChange={e=>setCreateForm({...createForm,assumptions:e.target.value})} />
            <textarea className="w-full rounded border px-2 py-1" placeholder="Exclusions" value={createForm.exclusions} onChange={e=>setCreateForm({...createForm,exclusions:e.target.value})} />
            <textarea className="w-full rounded border px-2 py-1" placeholder="Notes" value={createForm.notes} onChange={e=>setCreateForm({...createForm,notes:e.target.value})} />
            <button disabled={mutating} className="rounded bg-[#0f3d3a] px-3 py-1 text-white disabled:opacity-50" onClick={create}>Create BOQ</button>
          </div>
          <div className="mt-4">
            <h4 className="mb-2 font-medium">From Template</h4>
            <div className="space-y-1">
              {templates.map((t:any)=>(<button disabled={mutating} key={t.id} className="block text-sm underline disabled:opacity-50" onClick={()=>fromTemplate(t.id)}>{t.name}</button>))}
            </div>
          </div>
        </Card>
      </div>

      {selectedBoqId ? (
        <Card>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold">{boq?.title || "BOQ"}</h3>
              <p className="text-sm text-stone-600">Status: {boq?.status} {boq?.isOfficial ? "· Official" : ""} {isLocked ? "· Locked" : ""}</p>
            </div>
            {boq ? <div className="text-right">
              <p className="text-sm">Subtotal: {formatMinor(boq.subtotalMinor, boq.currency)}</p>
              <p className="text-sm">Prelim/Provisional/PC/Contingency: {formatMinor((boq.preliminariesMinor||0)+(boq.provisionalSumsMinor||0)+(boq.primeCostMinor||0)+(boq.contingencyMinor||0), boq.currency)}</p>
              <p className="text-sm">Adjustments: {formatMinor(boq.adjustmentsMinor, boq.currency)}</p>
              <p className="font-semibold">Total: {formatMinor(boq.totalMinor, boq.currency)}</p>
            </div> : null}
          </div>
          {boqLoading ? <p>Loading BOQ...</p> : (
            <div className="space-y-6">
              <div>
                <h4 className="mb-2 font-medium">Assumptions / Exclusions / Notes</h4>
                <div className="grid gap-2 md:grid-cols-3">
                  <div><p className="text-xs text-stone-600">Assumptions</p><p className="whitespace-pre-wrap text-sm">{boq?.assumptions || "-"}</p></div>
                  <div><p className="text-xs text-stone-600">Exclusions</p><p className="whitespace-pre-wrap text-sm">{boq?.exclusions || "-"}</p></div>
                  <div><p className="text-xs text-stone-600">Notes</p><p className="whitespace-pre-wrap text-sm">{boq?.notes || "-"}</p></div>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-medium">Sections</h4>
                {!isLocked && canManage ? (
                  <div className="mb-2 flex flex-wrap gap-2">
                    <input className="rounded border px-2 py-1" placeholder="Section number" value={sectionForm.sectionNumber} onChange={e=>setSectionForm({...sectionForm,sectionNumber:e.target.value})} />
                    <input className="rounded border px-2 py-1" placeholder="Section title" value={sectionForm.title} onChange={e=>setSectionForm({...sectionForm,title:e.target.value})} />
                    <button disabled={mutating} className="rounded bg-stone-100 px-2 py-1 text-sm disabled:opacity-50" onClick={addSection}>Create section</button>
                  </div>
                ) : null}
                {sections.length === 0 ? <p className="text-sm text-stone-600">No sections.</p> : (
                  <ul className="space-y-1">
                    {sections.map((s: any)=>(
                      <li key={s.id} className="flex items-center justify-between rounded border border-stone-200 px-2 py-1">
                        <div><span className="font-medium">{s.sectionNumber ? s.sectionNumber + " - " : ""}{s.title}</span></div>
                        {!isLocked && canManage ? <button disabled={mutating} className="text-sm text-red-600 underline disabled:opacity-50" onClick={()=>removeSection(s.id)}>Remove</button> : null}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h4 className="mb-2 font-medium">Items</h4>
                {!isLocked && canManage ? (
                  <div className="mb-3 grid gap-2 rounded border border-stone-200 p-2 md:grid-cols-8">
                    <input className="rounded border px-2 py-1 md:col-span-2" placeholder="Description" value={itemForm.description} onChange={e=>setItemForm({...itemForm,description:e.target.value})} />
                    <input className="rounded border px-2 py-1" placeholder="Code" value={itemForm.code} onChange={e=>setItemForm({...itemForm,code:e.target.value})} />
                    <input className="rounded border px-2 py-1" placeholder="Item No" value={itemForm.itemNumber} onChange={e=>setItemForm({...itemForm,itemNumber:e.target.value})} />
                    <input className="rounded border px-2 py-1" placeholder="Unit" value={itemForm.unit} onChange={e=>setItemForm({...itemForm,unit:e.target.value})} />
                    <input className="rounded border px-2 py-1" type="number" placeholder="Qty" value={itemForm.quantity} onChange={e=>setItemForm({...itemForm,quantity:Number(e.target.value)})} />
                    <input className="rounded border px-2 py-1" type="number" placeholder="Rate (minor)" value={itemForm.rateMinor} onChange={e=>setItemForm({...itemForm,rateMinor:Number(e.target.value)})} />
                    <select className="rounded border px-2 py-1" value={itemForm.itemType} onChange={e=>setItemForm({...itemForm,itemType:e.target.value})}>
                      {ITEM_TYPES.map(t=><option key={t} value={t}>{t}</option>)}
                    </select>
                    <select className="rounded border px-2 py-1 md:col-span-2" value={itemForm.sectionId} onChange={e=>setItemForm({...itemForm,sectionId:e.target.value})}>
                      <option value="">No section</option>
                      {sections.map((s:any)=><option key={s.id} value={s.id}>{s.sectionNumber ? s.sectionNumber+" - ": ""}{s.title}</option>)}
                    </select>
                    <button disabled={mutating} className="rounded bg-[#0f3d3a] px-2 py-1 text-white md:col-span-2 disabled:opacity-50" onClick={addItem}>Add item</button>
                  </div>
                ) : null}
                {items.length === 0 ? <p className="text-sm text-stone-600">No items.</p> : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="p-2 text-left">Desc</th>
                          <th className="p-2 text-left">Type</th>
                          <th className="p-2 text-left">Section</th>
                          <th className="p-2 text-left">Unit</th>
                          <th className="p-2 text-right">Qty</th>
                          <th className="p-2 text-right">Rate</th>
                          <th className="p-2 text-right">Amount</th>
                          {!isLocked && canManage ? <th className="p-2 text-right">Actions</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {items.map((it:any)=>(
                          <tr key={it.id} className="border-b">
                            <td className="p-2">{it.description}</td>
                            <td className="p-2">{it.itemType}</td>
                            <td className="p-2">{it.sectionId ? (sections.find((s:any)=>s.id===it.sectionId)?.title || it.section || "-") : (it.section||"-")}</td>
                            <td className="p-2">{it.unit}</td>
                            <td className="p-2 text-right">{it.quantity}</td>
                            <td className="p-2 text-right">{formatMinor(it.rateMinor, boq?.currency)}</td>
                            <td className="p-2 text-right">{formatMinor(it.amountMinor, boq?.currency)}</td>
                            {!isLocked && canManage ? <td className="p-2 text-right space-x-2">
                              <button disabled={mutating} className="text-sm underline disabled:opacity-50" onClick={()=>editItem(it.id, { quantity: Number(it.quantity), rateMinor: Number(it.rateMinor) })}>Recalc</button>
                              <button disabled={mutating} className="text-sm text-red-600 underline disabled:opacity-50" onClick={()=>removeItem(it.id)}>Remove</button>
                            </td> : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <h4 className="mb-2 font-medium">Preliminaries / Provisional Sums / Prime Cost / Contingencies</h4>
                <div className="grid gap-2 md:grid-cols-4">
                  <div className="rounded border border-stone-200 p-2"><p className="text-xs text-stone-600">Preliminaries</p><p>{formatMinor(boq?.preliminariesMinor, boq?.currency)}</p></div>
                  <div className="rounded border border-stone-200 p-2"><p className="text-xs text-stone-600">Provisional Sums</p><p>{formatMinor(boq?.provisionalSumsMinor, boq?.currency)}</p></div>
                  <div className="rounded border border-stone-200 p-2"><p className="text-xs text-stone-600">Prime Cost</p><p>{formatMinor(boq?.primeCostMinor, boq?.currency)}</p></div>
                  <div className="rounded border border-stone-200 p-2"><p className="text-xs text-stone-600">Contingencies</p><p>{formatMinor(boq?.contingencyMinor, boq?.currency)}</p></div>
                </div>
              </div>

              <div>
                <h4 className="mb-2 font-medium">Fixed & Percentage Adjustments</h4>
                {!isLocked && canManage ? (
                  <div className="mb-2 space-y-2">
                    {adjustments.map((a, idx)=>(
                      <div key={idx} className="grid gap-2 rounded border border-stone-200 p-2 md:grid-cols-6">
                        <input className="rounded border px-2 py-1 md:col-span-2" placeholder="Description" value={a.description} onChange={e=>{const arr=[...adjustments]; arr[idx]={...arr[idx], description:e.target.value}; setAdjustments(arr);}} />
                        <select className="rounded border px-2 py-1" value={a.isPercentage ? "PCT" : "FIXED"} onChange={e=>{const arr=[...adjustments]; arr[idx]={...arr[idx], isPercentage: e.target.value==="PCT"}; setAdjustments(arr);}}>
                          <option value="FIXED">Fixed</option>
                          <option value="PCT">Percentage</option>
                        </select>
                        {a.isPercentage ? (
                          <input className="rounded border px-2 py-1" type="number" placeholder="%" value={a.percentage} onChange={e=>{const arr=[...adjustments]; arr[idx]={...arr[idx], percentage:e.target.value}; setAdjustments(arr);}} />
                        ) : (
                          <input className="rounded border px-2 py-1" type="number" placeholder="Amount (minor)" value={a.amountMinor} onChange={e=>{const arr=[...adjustments]; arr[idx]={...arr[idx], amountMinor:e.target.value}; setAdjustments(arr);}} />
                        )}
                        <button className="rounded bg-stone-100 px-2 py-1 text-sm" onClick={()=>{setAdjustments(adjustments.filter((_,i)=>i!==idx));}}>Remove</button>
                      </div>
                    ))}
                    <div className="flex gap-2">
                      <button className="rounded bg-stone-100 px-2 py-1 text-sm" onClick={()=>setAdjustments([...adjustments, { description: "", isPercentage: false, percentage: "", amountMinor: 0, type: "OTHER" }])}>Add adjustment</button>
                      <button disabled={mutating} className="rounded bg-[#0f3d3a] px-2 py-1 text-white text-sm disabled:opacity-50" onClick={saveAdjustments}>Save adjustments</button>
                    </div>
                  </div>
                ) : null}
                <p className="text-sm">Total adjustments: {formatMinor(boq?.adjustmentsMinor, boq?.currency)}</p>
              </div>

              <div className="rounded border border-stone-200 p-3 text-right">
                <p>Subtotal: {formatMinor(boq?.subtotalMinor, boq?.currency)}</p>
                <p>+ Preliminaries/Provisional/PC/Contingency: {formatMinor((boq?.preliminariesMinor||0)+(boq?.provisionalSumsMinor||0)+(boq?.primeCostMinor||0)+(boq?.contingencyMinor||0), boq?.currency)}</p>
                <p>+ Adjustments: {formatMinor(boq?.adjustmentsMinor, boq?.currency)}</p>
                <p className="text-lg font-semibold">Final BOQ Total: {formatMinor(boq?.totalMinor, boq?.currency)}</p>
              </div>
            </div>
          )}
        </Card>
      ) : null}
    </section>
  );
}
