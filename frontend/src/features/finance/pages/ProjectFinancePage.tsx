import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { financeApi } from "../api/financeApi";
import { useAuth } from "../../../hooks/useAuth";

function money(minor: number|null|undefined, currency="TZS") {
  if (minor == null || Number.isNaN(Number(minor))) return "Not available";
  const n = Number(minor);
  return `${currency} ${(n/100).toLocaleString()}`;
}

export default function ProjectFinancePage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();
  const isContractor = hasRole("CONTRACTOR");
  const [overview, setOverview] = useState<any>(null);
  const [expenses, setExpenses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string|null>(null);
  const [form, setForm] = useState<any>({ expenseDate: new Date().toISOString().slice(0,10), description: "", amountMinor: "", currency: "TZS", category: "MATERIALS", supplierPayee: "", reference: "", boqItemId: "", boqSectionId: "" });
  const [saving, setSaving] = useState(false);

  const load = async () => {
    if (!projectId) return;
    setLoading(true); setError(null);
    try {
      const [o,e] = await Promise.all([financeApi.overview(projectId), financeApi.listExpenses(projectId)]);
      setOverview(o.finance); setExpenses(e.expenses||[]);
    } catch (err:any) { setError(String(err.message||err)); }
    finally { setLoading(false); }
  };
  useEffect(()=>{ void load(); }, [projectId]);

  const submit = async () => {
    if (!projectId || saving) return;
    setSaving(true); setError(null);
    try {
      await financeApi.createExpense(projectId, { ...form, amountMinor: Number(form.amountMinor), boqItemId: form.boqItemId||null, boqSectionId: form.boqSectionId||null });
      setForm({ ...form, description:"", amountMinor:"", supplierPayee:"", reference:"", boqItemId:"", boqSectionId:"" });
      await load();
    } catch (err:any) { setError(String(err.message||err)); } finally { setSaving(false); }
  };

  const totals = useMemo(()=>({ count: expenses.length }), [expenses]);
  const cur = overview?.currency || "TZS";

  if (loading) return <div className="p-4">Loading project finance…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error} <div className="mt-2"><Link className="underline" to={`/projects/${projectId}`}>Back to workspace</Link></div></div>;

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between"><h1 className="text-xl font-semibold">Project Finance (Contractor-Private)</h1><Link className="underline text-sm" to={`/projects/${projectId}`}>Back to project workspace</Link></div>

      <div className="grid md:grid-cols-4 gap-3">
        <div className="border rounded p-3"><div className="text-xs text-gray-600">Approved budget (BOQ)</div><div className="font-semibold">{money(overview?.approvedBudgetMinor ?? overview?.approvedBoqBudgetMinor, cur)}</div></div>
        <div className="border rounded p-3"><div className="text-xs text-gray-600">Actual expenses (recorded, ACTIVE)</div><div className="font-semibold">{money(overview?.actualExpensesMinor, cur)}</div><div className="text-[11px] text-gray-500">Money recorded as spent/expenses.</div></div>
        <div className="border rounded p-3"><div className="text-xs text-gray-600">Outstanding procurement commitments</div><div className="font-semibold">{money(overview?.outstandingProcurementCommitmentsMinor, cur)}</div><div className="text-[11px] text-gray-500">Reserved money (not yet recorded as expense). Excludes amounts already represented by linked expenses.</div></div>
        <div className="border rounded p-3"><div className="text-xs text-gray-600">Remaining available budget</div><div className="font-semibold">{money(overview?.remainingAvailableBudgetMinor ?? overview?.remainingBudgetMinor, cur)}</div>{overview?.overBudget ? <div className="text-xs text-red-600">Over budget: {money(overview?.overBudgetAmountMinor, cur)}</div> : <div className="text-[11px] text-gray-500">Approved − actual expenses − outstanding commitments</div>}</div>
      </div>

      <div className="border rounded p-3 text-sm space-y-1">
        <h2 className="font-medium">Budget control (explicit)</h2>
        <div>Approved budget: {money(overview?.approvedBudgetMinor ?? overview?.approvedBoqBudgetMinor, cur)}</div>
        <div>Actual expenses: {money(overview?.actualExpensesMinor, cur)}</div>
        <div>Genuine procurement commitments (ORDERED/DELIVERED purchases only): {money(overview?.procurementCommitmentsMinor ?? overview?.committedProcurementMinor, cur)}</div>
        <div>Quoted/proposed amounts (not reserved commitments): {money(overview?.quotedProcurementMinor, cur)}</div>
        <div>Commitment amount already represented by linked expenses: {money(overview?.commitmentAmountAlreadyRepresentedByExpensesMinor ?? overview?.overlapCommittedRecordedMinor, cur)} <span className="text-xs text-gray-500">(not double-counted)</span></div>
        <div>Outstanding procurement commitments (reserved): {money(overview?.outstandingProcurementCommitmentsMinor, cur)}</div>
        <div>Total consumed or reserved: {money(overview?.totalConsumedOrReservedMinor, cur)}</div>
        <div className="font-medium">Remaining available budget: {money(overview?.remainingAvailableBudgetMinor ?? overview?.remainingBudgetMinor, cur)}</div>
        <div className="text-xs text-gray-600">Committed request statuses: {JSON.stringify(overview?.procurement?.committedRequestStatuses || ["ORDERED","DELIVERED"])}. Proposed/quoted (not commitments): {JSON.stringify(overview?.procurement?.proposedOrQuotedRequestStatuses || ["DRAFT","QUOTED"])}. Excluded: {JSON.stringify(overview?.procurement?.excludedRequestStatuses || ["CANCELLED"])}.</div>
      </div>

      <div className="border rounded p-3 text-sm">
        <h2 className="font-medium mb-1">Procurement summary</h2>
        <div>Requests: {overview?.procurement?.requested ?? 0} · Proposed/quoted requests: {overview?.procurement?.proposedOrQuotedRequests ?? 0} · Quoted/proposed (not reserved): {money(overview?.quotedProcurementMinor, cur)} · Committed purchases (ORDERED/DELIVERED): {overview?.procurement?.committedPurchaseCount ?? overview?.procurement?.eligiblePurchaseCount ?? 0} · Delivered requests: {overview?.procurement?.deliveredRequests ?? 0}</div>
      </div>

      {isContractor ? (
        <div className="border rounded p-3 space-y-2">
          <h2 className="font-medium">Record expense</h2>
          <div className="grid md:grid-cols-4 gap-2 text-sm">
            <input className="border p-1" type="date" value={form.expenseDate} onChange={e=>setForm({...form,expenseDate:e.target.value})} />
            <input className="border p-1 md:col-span-2" placeholder="Description" value={form.description} onChange={e=>setForm({...form,description:e.target.value})} />
            <input className="border p-1" type="number" min={1} step={1} placeholder="Amount (minor units, > 0)" value={form.amountMinor} onChange={e=>setForm({...form,amountMinor:e.target.value})} />
            <input className="border p-1" placeholder="Category" value={form.category} onChange={e=>setForm({...form,category:e.target.value})} />
            <input className="border p-1" placeholder="Supplier/payee" value={form.supplierPayee} onChange={e=>setForm({...form,supplierPayee:e.target.value})} />
            <input className="border p-1" placeholder="Reference" value={form.reference} onChange={e=>setForm({...form,reference:e.target.value})} />
            <input className="border p-1" placeholder="BOQ item ID (optional)" value={form.boqItemId} onChange={e=>setForm({...form,boqItemId:e.target.value})} />
            <button disabled={saving} className="px-2 py-1 bg-blue-600 text-white rounded disabled:opacity-50" onClick={submit}>{saving?"Saving…":"Add expense"}</button>
          </div>
          <div className="text-xs text-gray-600">Amounts use integer minor units (no floating-point financial math). New expenses must be &gt; 0. Corrections preserve audit trail.</div>
        </div>
      ) : <div className="border rounded p-3 text-sm text-gray-600">Expense entry is contractor-only. Homeowners/clients do not have access to contractor-private expenses, supplier negotiations, margins or internal cost records.</div>}

      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">Expense history ({totals.count})</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-1">Date</th><th className="p-1">Description</th><th className="p-1">Category</th><th className="p-1">Amount</th><th className="p-1">Supplier</th><th className="p-1">BOQ link</th><th className="p-1">Status</th></tr></thead><tbody>
          {expenses.map((e:any)=>(<tr key={e.id} className="border-b"><td className="p-1">{e.expenseDate?new Date(e.expenseDate).toISOString().slice(0,10):"-"}</td><td className="p-1">{e.description}</td><td className="p-1">{e.category}</td><td className="p-1">{money(e.amountMinor,e.currency||cur)}</td><td className="p-1">{e.supplierPayee||"-"}</td><td className="p-1">{e.boqItem?.description||e.boqItemId||"-"}</td><td className="p-1">{e.status}{e.correctionOfId?" (correction)":""}</td></tr>))}
          {expenses.length===0 ? <tr><td className="p-2 text-gray-600" colSpan={7}>No expenses recorded.</td></tr> : null}
        </tbody></table></div>
      </div>

      <div className="border rounded p-3">
        <h2 className="font-medium mb-2">BOQ cost breakdown (from approved BOQ where available)</h2>
        <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-1">BOQ item</th><th className="p-1">BOQ amount</th><th className="p-1">Actual</th><th className="p-1">Remaining</th><th className="p-1">Flag</th></tr></thead><tbody>
          {(overview?.boqBreakdown||[]).map((b:any)=>(<tr key={b.boqItemId} className="border-b"><td className="p-1">{b.description}</td><td className="p-1">{money(b.boqAmountMinor, cur)}</td><td className="p-1">{money(b.actualMinor, cur)}</td><td className="p-1">{money(b.remainingMinor, cur)}</td><td className="p-1">{b.overBudget?"Over":"OK"}</td></tr>))}
          {(!overview?.boqBreakdown||overview.boqBreakdown.length===0) ? <tr><td className="p-2 text-gray-600" colSpan={5}>No approved BOQ breakdown available.</td></tr> : null}
        </tbody></table></div>
      </div>
    </div>
  );
}
