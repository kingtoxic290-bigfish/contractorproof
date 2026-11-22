import { useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { evmApi } from "../api/evmApi";

type EvmMode = "traditional" | "quantity";

function moneyMinor(v: number | null | undefined, currency = "minor") {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  return `${currency === "minor" ? "" : currency + " "}${n.toLocaleString()} minor`;
}
function num(v: number | null | undefined, digits = 3) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: digits });
}
function pct(v: number | null | undefined) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return `${Math.round(Number(v) * 1000) / 10}%`;
}
function toneForCpiSpi(v: number | null | undefined) {
  if (v == null) return "text-stone-600";
  if (v >= 1) return "text-ms-primary";
  if (v >= 0.9) return "text-amber-700";
  return "text-rose-700";
}
function toneForVariance(v: number | null | undefined) {
  if (v == null) return "text-stone-600";
  if (v >= 0) return "text-ms-primary";
  return "text-rose-700";
}

function SimpleTrend({ title, series, keyName, color, emptyMessage }: { title: string; series: any[]; keyName: string; color: string; emptyMessage?: string }) {
  const vals = (series || []).map((p) => (p?.[keyName] == null ? null : Number(p[keyName]))).filter((v): v is number => v != null);
  if (!vals.length) return <Card><h4 className="font-medium mb-1">{title}</h4><p className="text-sm text-stone-600">{emptyMessage || "No trend data available."}</p></Card>;
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const span = Math.max(1, max - min);
  const w = 560; const h = 120; const pad = 8;
  const pts = (series || []).map((p, i) => {
    const v = p?.[keyName];
    if (v == null) return null;
    const x = pad + (i / Math.max(1, series.length - 1)) * (w - pad * 2);
    const y = h - pad - ((Number(v) - min) / span) * (h - pad * 2);
    return `${x},${y}`;
  }).filter(Boolean).join(" ");
  return (
    <Card>
      <div className="flex items-center justify-between mb-1"><h4 className="font-medium">{title}</h4><span className="text-xs text-stone-500">Last {series.length} points</span></div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28 border rounded bg-white">
        <polyline fill="none" stroke={color} strokeWidth="2" points={pts} />
      </svg>
      <div className="flex justify-between text-[11px] text-stone-500 mt-1"><span>{series[0]?.date || "—"}</span><span>max {max.toLocaleString()} minor</span><span>{series[series.length - 1]?.date || "—"}</span></div>
    </Card>
  );
}

function QuantityTrend({ title, series, quantityKey, color, emptyMessage }: { title: string; series: any[]; quantityKey: string; color: string; emptyMessage?: string }) {
  const vals = (series || []).map((p) => (p?.[quantityKey] == null ? null : Number(p[quantityKey]))).filter((v): v is number => v != null);
  if (!vals.length) return <Card><h4 className="font-medium mb-1">{title}</h4><p className="text-sm text-stone-600">{emptyMessage || "No trend data available."}</p></Card>;
  const max = Math.max(...vals, 1);
  const min = Math.min(...vals, 0);
  const span = Math.max(1, max - min);
  const w = 560; const h = 120; const pad = 8;
  const pts = (series || []).map((p, i) => {
    const v = p?.[quantityKey];
    if (v == null) return null;
    const x = pad + (i / Math.max(1, series.length - 1)) * (w - pad * 2);
    const y = h - pad - ((Number(v) - min) / span) * (h - pad * 2);
    return `${x},${y}`;
  }).filter(Boolean).join(" ");
  return (
    <Card>
      <div className="flex items-center justify-between mb-1"><h4 className="font-medium">{title}</h4><span className="text-xs text-stone-500">Last {series.length} points</span></div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-28 border rounded bg-white">
        <polyline fill="none" stroke={color} strokeWidth="2" points={pts} />
      </svg>
      <div className="flex justify-between text-[11px] text-stone-500 mt-1"><span>{series[0]?.date || "—"}</span><span>max {max.toLocaleString()}</span><span>{series[series.length - 1]?.date || "—"}</span></div>
    </Card>
  );
}

function MetricCard({ label, value, tone, withheld }: { label: string; value: string; tone?: string; withheld?: boolean }) {
  return (
    <Card>
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`font-semibold ${withheld ? "text-stone-500" : tone || ""}`}>{withheld ? "Withheld" : value}</div>
    </Card>
  );
}

function WarningBanner({ message }: { message: string }) {
  return (
    <div className="p-3 bg-amber-50 border border-amber-200 rounded text-sm text-amber-800 flex items-start gap-2">
      <svg className="w-5 h-5 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" /></svg>
      <span>{message}</span>
    </div>
  );
}

export default function EvmDashboardPage() {
  const { projectId = "" } = useParams();
  const [search, setSearch] = useSearchParams();
  const [data, setData] = useState<any>(null);
  const [qtyData, setQtyData] = useState<any>(null);
  const [baselines, setBaselines] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<EvmMode>(() => (search.get("mode") as EvmMode) || "traditional");

  const asOf = search.get("asOf") || "";
  const start = search.get("start") || "";
  const end = search.get("end") || "";
  const baselineId = search.get("baselineId") || "";
  const revisionId = search.get("revisionId") || "";
  const includePercentComplete = search.get("includePercentComplete") !== "false";

  const loadData = async () => {
    if (!projectId) return;
    let cancelled = false;
    setLoading(true); setError(null);
    try {
      const q: Record<string, string> = {};
      if (asOf) q.asOf = asOf;
      if (start) q.start = start;
      if (end) q.end = end;
      if (baselineId) q.baselineId = baselineId;

      if (mode === "quantity") {
        if (revisionId) q.revisionId = revisionId;
        if (!includePercentComplete) q.includePercentComplete = "false";
        const [qtyRes, blRes] = await Promise.all([
          evmApi.getProjectQuantityEvm(projectId, q),
          evmApi.listBaselines(projectId).catch(() => ({ baselines: [] })),
        ]);
        if (cancelled) return;
        setQtyData(qtyRes?.evm ?? qtyRes);
        setBaselines(blRes?.baselines ?? []);
        setData(null);
      } else {
        const [evmRes, blRes] = await Promise.all([
          evmApi.getProjectEvm(projectId, q),
          evmApi.listBaselines(projectId).catch(() => ({ baselines: [] })),
        ]);
        if (cancelled) return;
        setData(evmRes?.evm ?? evmRes);
        setBaselines(blRes?.baselines ?? []);
        setQtyData(null);
      }
    } catch (e: any) {
      if (!cancelled) setError(String(e?.message || e));
    } finally {
      if (!cancelled) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    return () => { /* cancelled handled by loadData */ };
  }, [projectId, mode, asOf, start, end, baselineId, revisionId, includePercentComplete]);

  // Sync mode from URL search params (e.g., browser back/forward)
  useEffect(() => {
    const urlMode = search.get("mode") as EvmMode | null;
    if (urlMode && urlMode !== mode) {
      setMode(urlMode);
    }
  }, [search, mode]);

  const setParam = (k: string, v: string) => {
    const next = new URLSearchParams(search);
    if (v) next.set(k, v); else next.delete(k);
    setSearch(next);
  };

  const activeData = mode === "quantity" ? qtyData : data;
  const metrics = activeData?.project || null;
  const internal = Boolean(activeData?.privacy?.internal);

  if (loading) return <div className="p-4">Loading EVM dashboard…</div>;
  if (error) return <div className="p-4 text-red-600">Error: {error} <div className="mt-2"><Link className="underline" to={`/projects/${projectId}`}>Back to project</Link></div></div>;
  if (!activeData) return <div className="p-4">No EVM data.</div>;

  const warnings: string[] = [];
  if (activeData.unavailable) {
    warnings.push(`EVM unavailable: ${activeData.reason}`);
  }
  if (activeData.dataQuality?.bacAvailable === false) {
    warnings.push("BAC unavailable: PV/EV/CPI/EAC-based metrics are incomplete.");
  }
  if (activeData.dataQuality?.limitations?.length) {
    warnings.push(...activeData.dataQuality.limitations);
  }
  if (mode === "quantity" && activeData.quantity?.project?.overAllocated) {
    warnings.push("Over-allocation detected: certified quantity exceeds planned allocation for one or more activities.");
  }
  if (mode === "quantity" && !internal && activeData.privacy?.redactedFieldsForNonInternal?.includes("plannedRateMinor")) {
    warnings.push("Rate information withheld for this role; EV/PV based on approved allocation rates only.");
  }

  return (
    <section className="space-y-4">
      <PageHeader
        title="Earned Value Management (EVM)"
        description="Backend-calculated PV, EV, AC, performance indices and forecasts from approved programme baselines, execution/progress, and authorized actual cost records. Reported progress does not imply contractual completion or payment approval."
        actions={
          <div className="flex items-center gap-4">
            <select
              className="border rounded px-2 py-1 text-sm"
              value={mode}
              onChange={(e) => {
                const newMode = e.target.value as EvmMode;
                setMode(newMode);
                setParam("mode", newMode);
              }}
              aria-label="EVM mode"
            >
              <option value="traditional">Traditional EVM (Progress-based)</option>
              <option value="quantity">Quantity-based EVM (Certified Quantities)</option>
            </select>
            <Link className="underline text-sm" to={`/projects/${projectId}`}>Back to workspace</Link>
          </div>
        }
      />

      <Card>
        <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-6 text-sm items-end">
          <label className="block">Baseline / comparison period
            <select className="mt-1 w-full border rounded px-2 py-1" value={baselineId} onChange={(e) => setParam("baselineId", e.target.value)}>
              <option value="">Current approved / latest baseline</option>
              {baselines.map((b: any) => <option key={b.id} value={b.id}>{b.name || b.id} · {b.status || "CAPTURED"}{b.approvalReference ? " · approved ref" : ""}</option>)}
            </select>
          </label>
          <label className="block">Reporting date (as-of)
            <input className="mt-1 w-full border rounded px-2 py-1" type="date" value={asOf} onChange={(e) => setParam("asOf", e.target.value)} title="Historical reporting date: shows certified quantities and progress as of this date" />
          </label>
          {mode === "quantity" && (
            <label className="block">Mapping revision
              <input className="mt-1 w-full border rounded px-2 py-1" type="text" value={revisionId} onChange={(e) => setParam("revisionId", e.target.value)} placeholder="Optional: mapping revision ID" />
            </label>
          )}
          <label className="block">Period start
            <input className="mt-1 w-full border rounded px-2 py-1" type="date" value={start} onChange={(e) => setParam("start", e.target.value)} />
          </label>
          <label className="block">Period end
            <input className="mt-1 w-full border rounded px-2 py-1" type="date" value={end} onChange={(e) => setParam("end", e.target.value)} />
          </label>
          {mode === "quantity" && (
            <label className="block flex items-center gap-1">
              <input type="checkbox" checked={includePercentComplete} onChange={(e) => setParam("includePercentComplete", e.target.checked ? "true" : "false")} />
              <span className="text-xs">Include %complete fallback</span>
            </label>
          )}
        </div>
        <div className="mt-2 text-xs text-stone-600">
          Mode: {mode === "quantity" ? "Quantity-based EVM (Certified Quantities)" : "Traditional EVM (Progress-based)"} · 
          Baseline: {activeData.baseline ? `${activeData.baseline.name || activeData.baseline.id} (${activeData.baseline.id})${activeData.baseline.isCurrentApproved ? " · current approved" : ""}` : "Unavailable"} · 
          Reporting date: {activeData.asOf ? new Date(activeData.asOf).toLocaleString() : "—"} · 
          View: {internal ? "Internal contractor/admin (authorized cost visibility)" : "Client-safe (actual costs withheld)"}
        </div>
        {!internal && (
          <div className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
            Actual cost (AC), cost breakdowns, supplier/payee, and rate data are withheld for this role. 
            CPI/CV/EAC/ETC/VAC/TCPI are hidden where they depend on private actual cost.
          </div>
        )}
      </Card>

      {warnings.length > 0 && (
        <div className="space-y-2" role="alert">
          {warnings.map((w, i) => <WarningBanner key={i} message={w} />)}
        </div>
      )}

      {activeData.unavailable ? (
        <Card><div className="text-amber-700 font-medium">EVM unavailable</div><div className="text-sm mt-1">{activeData.reason}</div></Card>
      ) : (
        <>
          {mode === "quantity" ? (
            <>
              <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-7">
                <MetricCard label="PV (Planned Value)" value={moneyMinor(metrics?.pvMinor ?? metrics?.pv)} />
                <MetricCard label="EV (Earned Value)" value={moneyMinor(metrics?.evMinor ?? metrics?.ev)} />
                <MetricCard label="AC (Actual Cost)" value={moneyMinor(internal ? (metrics?.acMinor ?? metrics?.ac) : null)} withheld={!internal} />
                <MetricCard label="BAC" value={moneyMinor(activeData?.budget?.bacMinor)} />
                <MetricCard label="SPI" value={num(metrics?.spi)} tone={toneForCpiSpi(metrics?.spi)} />
                <MetricCard label="CPI" value={internal ? num(metrics?.cpi) : "Withheld"} tone={internal ? toneForCpiSpi(metrics?.cpi) : undefined} withheld={!internal} />
                <MetricCard label="Certified Qty" value={activeData?.quantity?.project?.certifiedQuantity != null ? String(activeData.quantity.project.certifiedQuantity) : "—"} />
              </div>

              <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-7 mt-2">
                <MetricCard label="Planned Qty" value={activeData?.quantity?.project?.plannedQuantity != null ? String(activeData.quantity.project.plannedQuantity) : "—"} />
                <MetricCard label="Qty Progress" value={activeData?.quantity?.project?.quantityProgress != null ? pct(activeData.quantity.project.quantityProgress) : "—"} />
                <MetricCard label="Over-allocated" value={activeData?.quantity?.project?.overAllocated ? "Yes" : "No"} tone={activeData?.quantity?.project?.overAllocated ? "text-rose-700" : "text-ms-primary"} />
                <MetricCard label="SV" value={moneyMinor(metrics?.svMinor ?? metrics?.sv)} tone={toneForVariance(metrics?.svMinor ?? metrics?.sv)} />
                <MetricCard label="CV" value={moneyMinor(internal ? (metrics?.cvMinor ?? metrics?.cv) : null)} tone={internal ? toneForVariance(metrics?.cvMinor ?? metrics?.cv) : undefined} withheld={!internal} />
                <MetricCard label="EAC" value={moneyMinor(internal ? (metrics?.eacMinor ?? metrics?.eac) : null)} withheld={!internal} />
                <MetricCard label="TCPI" value={internal ? num(metrics?.tcpi) : "Withheld"} withheld={!internal} />
              </div>

              <div className="grid gap-3 lg:grid-cols-2 mt-4">
                <SimpleTrend title="PV trend (time-phased)" series={activeData?.trends?.pv || []} keyName="pvMinor" color="#2563eb" />
                <SimpleTrend title="EV trend (historical progress)" series={activeData?.trends?.ev?.length ? activeData.trends.ev : (activeData?.timePhased || [])} keyName="evMinor" color="#059669" />
              </div>

              <div className="grid gap-3 lg:grid-cols-2 mt-2">
                <QuantityTrend title="Certified quantity progress over time" series={activeData?.timePhased || []} quantityKey="certifiedQtyProject" color="#7c3aed" emptyMessage="No historical certified quantity data available." />
                <QuantityTrend title="Quantity progress % over time" series={activeData?.timePhased || []} quantityKey="quantityProgressProject" color="#0891b2" emptyMessage="No historical quantity progress data available." />
              </div>

              {internal && (
                <SimpleTrend title="AC trend (authorized actual cost)" series={activeData?.trends?.ac || []} keyName="acMinor" color="#b45309" />
              )}

              <div className="grid gap-3 lg:grid-cols-2 mt-2">
                <SimpleTrend title="Schedule Performance Index (SPI) trend" series={activeData?.timePhased || []} keyName="spi" color="#2563eb" emptyMessage="SPI trend not available (requires BAC)." />
                {internal && <SimpleTrend title="Cost Performance Index (CPI) trend" series={activeData?.timePhased || []} keyName="cpi" color="#059669" emptyMessage="CPI trend not available (requires AC)." />}
              </div>

            </>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-4 lg:grid-cols-6">
                <MetricCard label="PV (Planned Value)" value={moneyMinor(metrics?.pvMinor ?? metrics?.pv)} />
                <MetricCard label="EV (Earned Value)" value={moneyMinor(metrics?.evMinor ?? metrics?.ev)} />
                <MetricCard label="AC (Actual Cost)" value={moneyMinor(internal ? (metrics?.acMinor ?? metrics?.ac) : null)} withheld={!internal} />
                <MetricCard label="BAC" value={moneyMinor(activeData?.budget?.bacMinor)} />
                <MetricCard label="SV" value={moneyMinor(metrics?.svMinor ?? metrics?.sv)} tone={toneForVariance(metrics?.svMinor ?? metrics?.sv)} />
                <MetricCard label="CV" value={moneyMinor(internal ? (metrics?.cvMinor ?? metrics?.cv) : null)} tone={internal ? toneForVariance(metrics?.cvMinor ?? metrics?.cv) : undefined} withheld={!internal} />
                <MetricCard label="SPI" value={num(metrics?.spi)} tone={toneForCpiSpi(metrics?.spi)} />
                <MetricCard label="CPI" value={internal ? num(metrics?.cpi) : "Withheld"} tone={internal ? toneForCpiSpi(metrics?.cpi) : undefined} withheld={!internal} />
                <MetricCard label="EAC" value={moneyMinor(internal ? (metrics?.eacMinor ?? metrics?.eac) : null)} withheld={!internal} />
                <MetricCard label="ETC" value={moneyMinor(internal ? (metrics?.etcMinor ?? metrics?.etc) : null)} withheld={!internal} />
                <MetricCard label="VAC" value={moneyMinor(internal ? (metrics?.vacMinor ?? metrics?.vac) : null)} tone={internal ? toneForVariance(metrics?.vacMinor ?? metrics?.vac) : undefined} withheld={!internal} />
                <MetricCard label="TCPI (BAC)" value={internal ? num(metrics?.tcpi) : "Withheld"} withheld={!internal} />
              </div>

              <div className="grid gap-3 lg:grid-cols-2 mt-2">
                <SimpleTrend title="PV trend (time-phased)" series={activeData?.trends?.pv || []} keyName="pvMinor" color="#2563eb" />
                <SimpleTrend title="EV trend (historical progress)" series={activeData?.trends?.ev?.length ? activeData.trends.ev : (activeData?.timePhased || [])} keyName="evMinor" color="#059669" />
              </div>
              {internal && <SimpleTrend title="AC trend (authorized actual cost)" series={activeData?.trends?.ac || []} keyName="acMinor" color="#b45309" />}
            </>
          )}

          <Card>
            <h3 className="font-semibold mb-2">{mode === "quantity" ? "Activity performance (quantity-based, leaf activities)" : "WBS performance (leaf-aggregated, no summary double counting)"}</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-stone-600">
                    <th className="p-1">Activity</th>
                    {mode === "quantity" ? (
                      <>
                        <th className="p-1">BoQ Item</th>
                        <th className="p-1">Planned Qty</th>
                        <th className="p-1">Certified Qty</th>
                        <th className="p-1">Qty Progress</th>
                        <th className="p-1">Over-alloc</th>
                        <th className="p-1">Rate</th>
                        <th className="p-1">PV</th>
                        <th className="p-1">EV</th>
                        <th className="p-1">AC</th>
                        <th className="p-1">SPI</th>
                        <th className="p-1">CPI</th>
                      </>
                    ) : (
                      <>
                        <th className="p-1">Leaf activities</th>
                        <th className="p-1">BAC</th>
                        <th className="p-1">PV</th>
                        <th className="p-1">EV</th>
                        <th className="p-1">AC</th>
                        <th className="p-1">SPI</th>
                        <th className="p-1">CPI</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {(mode === "quantity" ? (activeData?.activities || []) : (activeData?.wbs || [])).map((r: any) => (
                    <tr key={r.activityId || r.wbsId || r.stableActivityId} className="border-b align-top">
                      <td className="p-1 font-medium">{r.name}</td>
                      {mode === "quantity" ? (
                        <>
                          <td className="p-1">{r.boqItemId || "—"}</td>
                          <td className="p-1">{r.plannedQuantity != null ? String(r.plannedQuantity) : "—"}</td>
                          <td className="p-1">{r.certifiedQuantity != null ? String(r.certifiedQuantity) : "—"}</td>
                          <td className="p-1">{r.quantityProgress != null ? pct(r.quantityProgress) : "—"}</td>
                          <td className={`p-1 ${r.overAllocated ? "text-rose-700 font-semibold" : ""}`}>{r.overAllocated ? "Yes" : "No"}</td>
                          <td className="p-1">{internal && r.plannedRateMinor != null ? moneyMinor(r.plannedRateMinor) : (internal ? "—" : "Withheld")}</td>
                          <td className="p-1">{moneyMinor(r.pvMinor)}</td>
                          <td className="p-1">{moneyMinor(r.evMinor)}</td>
                          <td className="p-1">{internal ? moneyMinor(r.acMinor) : "Withheld"}</td>
                          <td className={`p-1 ${toneForCpiSpi(r.metrics?.spi)}`}>{num(r.metrics?.spi)}</td>
                          <td className={`p-1 ${internal ? toneForCpiSpi(r.metrics?.cpi) : "text-stone-500"}`}>{internal ? num(r.metrics?.cpi) : "Withheld"}</td>
                        </>
                      ) : (
                        <>
                          <td className="p-1">{r.leafActivityCount ?? "—"}</td>
                          <td className="p-1">{moneyMinor(r.bacMinor)}</td>
                          <td className="p-1">{moneyMinor(r.pvMinor)}</td>
                          <td className="p-1">{moneyMinor(r.evMinor)}</td>
                          <td className="p-1">{internal ? moneyMinor(r.acMinor) : "Withheld"}</td>
                          <td className={`p-1 ${toneForCpiSpi(r.metrics?.spi)}`}>{num(r.metrics?.spi)}</td>
                          <td className={`p-1 ${internal ? toneForCpiSpi(r.metrics?.cpi) : "text-stone-500"}`}>{internal ? num(r.metrics?.cpi) : "Withheld"}</td>
                        </>
                      )}
                    </tr>
                  ))}
                  {!((mode === "quantity" ? activeData?.activities : activeData?.wbs) || []).length ? (
                    <tr><td colSpan={mode === "quantity" ? 12 : 7} className="p-2 text-stone-600">No {mode === "quantity" ? "activity" : "WBS"} rows available.</td></tr>
                  ) : null}
                </tbody>
              </table>
            </div>
            {mode === "quantity" && (
              <p className="text-xs text-stone-600 mt-2">
                EV = Certified Quantity × Approved Allocation Rate (same rate basis as PV). 
                Activity AC is withheld unless reliably attributable to a specific activity from persisted records; project-level AC uses authorized ACTIVE expenses. No costs are fabricated.
              </p>
            )}
          </Card>

          <Card>
            <h3 className="font-semibold mb-1">Forecast assumptions</h3>
            <div className="text-sm text-stone-700">Method: {activeData?.forecast?.assumptions?.method || "—"} · Available: {activeData?.forecast?.available ? "Yes" : "No / withheld"}</div>
            <ul className="list-disc pl-5 text-xs text-stone-600 mt-1 space-y-1">
              {(activeData?.forecast?.assumptions?.notes || []).map((n: string, i: number) => <li key={i}>{n}</li>)}
              <li>{activeData?.forecast?.assumptions?.eacFormula}</li>
              <li>{activeData?.forecast?.assumptions?.etcFormula}</li>
              <li>{activeData?.forecast?.assumptions?.vacFormula}</li>
              <li>{activeData?.forecast?.assumptions?.tcpiFormula}</li>
            </ul>
          </Card>

          <Card>
            <h3 className="font-semibold mb-1">Data quality & limitations</h3>
            <ul className="list-disc pl-5 text-xs text-stone-600 space-y-1">
              <li>Budget source: {activeData?.budget?.source || "—"} ({activeData?.budget?.allocationMethod || "—"}). {activeData?.budget?.note}</li>
              <li>Actual cost: {activeData?.actualCost?.source || "—"} · reliable: {String(activeData?.actualCost?.reliable)}. {activeData?.actualCost?.note}</li>
              {(activeData?.dataQuality?.limitations || []).map((n: string, i: number) => <li key={i}>{n}</li>)}
              {(activeData?.disclaimers || []).map((n: string, i: number) => <li key={`d${i}`}>{n}</li>)}
            </ul>
          </Card>

          <Card>
            <h3 className="font-semibold mb-1">Privacy & authorization</h3>
            <ul className="list-disc pl-5 text-xs text-stone-600 space-y-1">
              <li>Role: {activeData?.privacy?.role || "—"}</li>
              <li>Internal view: {String(activeData?.privacy?.internal)}</li>
              <li>Actual cost exposed: {String(activeData?.privacy?.exposesActualCost)}</li>
              <li>Redacted fields for non-internal: {activeData?.privacy?.redactedFieldsForNonInternal?.join(", ") || "—"}</li>
              <li>{activeData?.privacy?.note || "—"}</li>
            </ul>
          </Card>
        </>
      )}
    </section>
  );
}