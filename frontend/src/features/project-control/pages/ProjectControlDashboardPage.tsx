import { Link, useParams, useSearchParams } from "react-router-dom";
import { useEffect, useState, useCallback, useMemo } from "react";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { DataTable } from "../../../components/ui/DataTable";
import { Field, FieldGrid } from "../../../components/ui/Field";
import { Button } from "../../../components/ui/Button";
import { LoadingState } from "../../../components/feedback/LoadingState";
import { ErrorState } from "../../../components/feedback/ErrorState";
import { PageContainer } from "../../../components/ui/PageContainer";
import { useAuth } from "../../../hooks/useAuth";
import { projectControlApi, type ProjectControlSummary, type BoqItemDrilldown, type ActivityDrilldown } from "../api/projectControlApi";
import { formatDate } from "../../../utils/format";
import { t } from "i18next";

function moneyMinor(v: number | null | undefined, internal: boolean, currency = "TZS"): string {
  if (!internal) return "Withheld";
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  return `${currency} ${(n / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function moneyMinorRaw(v: number | null | undefined, currency = "TZS"): string {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  return `${currency} ${(n / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
}

function num(v: number | null | undefined, digits = 3): string {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

function pct(v: number | null | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return `${Math.round(Number(v) * 1000) / 10}%`;
}

function toneForPerf(v: number | null | undefined): string {
  if (v == null) return "text-stone-600";
  if (v >= 1) return "text-ms-primary";
  if (v >= 0.9) return "text-amber-700";
  return "text-rose-700";
}

function toneForVariance(v: number | null | undefined): string {
  if (v == null) return "text-stone-600";
  if (v >= 0) return "text-ms-primary";
  return "text-rose-700";
}

function severityColor(severity: string): string {
  switch (severity) {
    case "ERROR": return "bg-rose-50 border-rose-200 text-rose-800";
    case "WARNING": return "bg-amber-50 border-amber-200 text-amber-800";
    case "INFO": return "bg-blue-50 border-blue-200 text-blue-800";
    default: return "bg-stone-50 border-stone-200 text-stone-800";
  }
}

function formatQty(v: number | null | undefined): string {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 3 });
}

export function ProjectControlDashboardPage() {
  const { projectId } = useParams();
  const [search, setSearch] = useSearchParams();
  const { hasRole } = useAuth();

  const isClient = hasRole("CLIENT");
  const isInternal = hasRole("ADMIN", "AUDITOR", "CONSULTANT_ENGINEER") || hasRole("CONTRACTOR");

  const [summary, setSummary] = useState<ProjectControlSummary | null>(null);
  const [boqDrilldown, setBoqDrilldown] = useState<BoqItemDrilldown | null>(null);
  const [activityDrilldown, setActivityDrilldown] = useState<ActivityDrilldown | null>(null);
  const [selectedBoqItemId, setSelectedBoqItemId] = useState<string | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [drilldownLoading, setDrilldownLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const asOf = search.get("asOf") || "";
  const baselineId = search.get("baselineId") || "";
  const revisionId = search.get("revisionId") || "";
  const programmeId = search.get("programmeId") || "";

  const loadSummary = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await projectControlApi.getSummary(projectId, {
        asOf: asOf || undefined,
        baselineId: baselineId || undefined,
        revisionId: revisionId || undefined,
        programmeId: programmeId || undefined,
      });
      setSummary(data);
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setLoading(false);
    }
  }, [projectId, asOf, baselineId, revisionId, programmeId]);

  const loadBoqDrilldown = useCallback(async (boqItemId: string) => {
    if (!projectId) return;
    setDrilldownLoading(true);
    setError(null);
    try {
      const data = await projectControlApi.getBoqItemDrilldown(projectId, boqItemId, {
        asOf: asOf || undefined,
        baselineId: baselineId || undefined,
        revisionId: revisionId || undefined,
        programmeId: programmeId || undefined,
      });
      setBoqDrilldown(data);
      setSelectedBoqItemId(boqItemId);
      setSelectedActivityId(null);
      setActivityDrilldown(null);
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setDrilldownLoading(false);
    }
  }, [projectId, asOf, baselineId, revisionId, programmeId]);

  const loadActivityDrilldown = useCallback(async (activityId: string) => {
    if (!projectId) return;
    setDrilldownLoading(true);
    setError(null);
    try {
      const data = await projectControlApi.getActivityDrilldown(projectId, activityId, {
        asOf: asOf || undefined,
        baselineId: baselineId || undefined,
        revisionId: revisionId || undefined,
        programmeId: programmeId || undefined,
      });
      setActivityDrilldown(data);
      setSelectedActivityId(activityId);
      setSelectedBoqItemId(null);
      setBoqDrilldown(null);
    } catch (e: any) {
      setError(String(e?.message || e));
    } finally {
      setDrilldownLoading(false);
    }
  }, [projectId, asOf, baselineId, revisionId, programmeId]);

  const setParam = useCallback((k: string, v: string) => {
    const next = new URLSearchParams(search);
    if (v) next.set(k, v); else next.delete(k);
    setSearch(next);
  }, [search, setSearch]);

  const clearDrilldown = useCallback(() => {
    setSelectedBoqItemId(null);
    setSelectedActivityId(null);
    setBoqDrilldown(null);
    setActivityDrilldown(null);
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  if (!projectId) {
    return <PageContainer><ErrorState message="Missing project context" /></PageContainer>;
  }

  if (loading) {
    return <PageContainer><LoadingState message={t("projectControl.loading")} /></PageContainer>;
  }

  if (error) {
    return (
      <PageContainer>
        <ErrorState message={error} onRetry={loadSummary} retryLabel={t("common.retry")} />
      </PageContainer>
    );
  }

  if (!summary) {
    return <PageContainer><Card className="p-8 text-center text-stone-600">{t("projectControl.noData")}</Card></PageContainer>;
  }

  const internal = summary.privacy?.internal ?? false;
  const warnings: string[] = [];
  if (summary.reconciliation?.incomplete) {
    warnings.push(t("projectControl.warnings.incompleteCalculations"));
  }
  if (summary.reconciliation?.exceptionCount && summary.reconciliation.exceptionCount > 0) {
    warnings.push(t("projectControl.warnings.exceptionsFound", { count: summary.reconciliation.exceptionCount }));
  }
  if (!internal && summary.privacy?.redactedFieldsForNonInternal?.length) {
    warnings.push(t("projectControl.warnings.financialDataWithheld"));
  }

  return (
    <PageContainer>
      <PageHeader
        title={t("projectControl.pageTitle", { projectName: summary.projectName })}
        description={t("projectControl.pageDescription")}
        actions={
          <Link className="underline text-sm" to={`/projects/${projectId}`}>
            {t("common.backToWorkspace")}
          </Link>
        }
      />

      {warnings.length > 0 && (
        <div className="space-y-2 mb-6" role="alert">
          {warnings.map((w, i) => (
            <div key={i} className="p-3 bg-amber-50 border border-amber-200 rounded text-sm text-amber-800 flex items-start gap-2">
              <svg className="w-5 h-5 mt-0.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
              </svg>
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Historical Reporting Controls */}
      <Card>
        <h3 className="font-semibold mb-4">{t("projectControl.historicalControls.title")}</h3>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5 items-end">
          <Field label={t("projectControl.historicalControls.reportingDate")}>
            <input
              type="date"
              className="w-full rounded border px-2 py-1"
              value={asOf}
              onChange={(e) => setParam("asOf", e.target.value)}
              title={t("projectControl.historicalControls.reportingDateTooltip")}
            />
          </Field>
          <Field label={t("projectControl.historicalControls.baseline")}>
            <select className="w-full rounded border px-2 py-1" value={baselineId} onChange={(e) => setParam("baselineId", e.target.value)}>
              <option value="">{t("projectControl.historicalControls.currentApprovedBaseline")}</option>
              {summary.baseline && <option key={summary.baseline.id} value={summary.baseline.id}>{summary.baseline.name} · {summary.baseline.status}{summary.baseline.isCurrentApproved ? " · " + t("projectControl.historicalControls.currentApproved") : ""}</option>}
            </select>
          </Field>
          <Field label={t("projectControl.historicalControls.revision")}>
            <input
              type="text"
              className="w-full rounded border px-2 py-1"
              value={revisionId}
              onChange={(e) => setParam("revisionId", e.target.value)}
              placeholder={t("projectControl.historicalControls.revisionPlaceholder")}
            />
          </Field>
          <Field label={t("projectControl.historicalControls.programme")}>
            <input
              type="text"
              className="w-full rounded border px-2 py-1"
              value={programmeId}
              onChange={(e) => setParam("programmeId", e.target.value)}
              placeholder={t("projectControl.historicalControls.programmePlaceholder")}
            />
          </Field>
          <Field>
            <Button variant="primary" onClick={loadSummary} disabled={loading}>
              {loading ? t("common.loading") : t("projectControl.historicalControls.refresh")}
            </Button>
          </Field>
        </div>
        <div className="mt-4 text-xs text-stone-600">
          {t("projectControl.historicalControls.currentContext", {
            reportingDate: summary.reportingDate ? formatDate(summary.reportingDate) : "—",
            baseline: summary.baseline ? `${summary.baseline.name} (${summary.baseline.id})${summary.baseline.isCurrentApproved ? " · " + t("projectControl.historicalControls.currentApproved") : ""}` : "—",
            view: internal ? t("projectControl.historicalControls.internalView") : t("projectControl.historicalControls.clientView"),
          })}
        </div>
        {!internal && (
          <div className="mt-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
            {t("projectControl.historicalControls.clientPrivacyNotice")}
          </div>
        )}
      </Card>

      {/* A. Project Control Summary */}
      <Card>
        <h3 className="font-semibold mb-4">{t("projectControl.sections.summary.title")}</h3>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
          <MetricCard label={t("projectControl.sections.summary.boqCount")} value={String(summary.boq?.count ?? "—")} />
          <MetricCard label={t("projectControl.sections.summary.boqTotalQuantity")} value={formatQty(summary.boq?.totalQuantity)} />
          <MetricCard label={t("projectControl.sections.summary.boqTotalBudget")} value={moneyMinor(summary.boq?.totalBudgetMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.allocatedQuantity")} value={formatQty(summary.planned?.allocatedQuantity)} />
          <MetricCard label={t("projectControl.sections.summary.allocatedBudget")} value={moneyMinor(summary.planned?.allocatedBudgetMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.measuredQuantity")} value={formatQty(summary.quantity?.measured)} />
          <MetricCard label={t("projectControl.sections.summary.submittedQuantity")} value={formatQty(summary.quantity?.submitted)} />
          <MetricCard label={t("projectControl.sections.summary.certifiedQuantity")} value={formatQty(summary.quantity?.certified)} />
          <MetricCard label={t("projectControl.sections.summary.remainingPlanned")} value={formatQty(summary.quantity?.remainingPlanned)} />
          <MetricCard label={t("projectControl.sections.summary.quantityProgress")} value={pct(summary.quantity?.progress)} />
          <MetricCard label={t("projectControl.sections.summary.plannedValue")} value={moneyMinor(summary.earnedValue?.plannedValueMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.earnedValue")} value={moneyMinor(summary.earnedValue?.earnedValueMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.scheduleVariance")} value={moneyMinor(summary.earnedValue?.scheduleVarianceMinor, internal)} tone={toneForVariance(summary.earnedValue?.scheduleVarianceMinor)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.schedulePerfIndex")} value={num(summary.earnedValue?.schedulePerformanceIndex)} tone={toneForPerf(summary.earnedValue?.schedulePerformanceIndex)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.actualCost")} value={moneyMinor(summary.actualCost?.actualCostMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.unattributedCost")} value={moneyMinor(summary.actualCost?.unattributedActualCostMinor, internal)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.costVariance")} value={moneyMinor(summary.actualCost?.costVarianceMinor, internal)} tone={toneForVariance(summary.actualCost?.costVarianceMinor)} withheld={!internal} />
          <MetricCard label={t("projectControl.sections.summary.costPerfIndex")} value={num(summary.actualCost?.costPerformanceIndex)} tone={toneForPerf(summary.actualCost?.costPerformanceIndex)} withheld={!internal} />
        </div>
      </Card>

      {/* B. Reconciliation and Exceptions */}
      <Card>
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold">{t("projectControl.sections.exceptions.title")}</h3>
          <span className="text-xs text-stone-500">{summary.reconciliation?.exceptionCount ?? 0} {t("projectControl.sections.exceptions.exceptions")}</span>
        </div>
        <div className="mb-4 text-sm text-stone-600">
          <span className="font-medium">{t("projectControl.sections.exceptions.status")}:</span> {summary.reconciliation?.status}
          {summary.reconciliation?.incomplete && <span className="ml-2 px-2 py-0.5 bg-amber-100 text-amber-800 rounded text-xs">{t("projectControl.sections.exceptions.incomplete")}</span>}
          <span className="ml-2 font-medium">{t("projectControl.sections.exceptions.incompleteCount")}:</span> {summary.reconciliation?.incompleteCalculationExceptions ?? 0}
        </div>
        {(summary as any).exceptions?.length ? (
          <div className="space-y-2">
            {((summary as any).exceptions || []).map((exc: any, idx: number) => (
              <div key={idx} className={`rounded border p-3 ${severityColor(exc.severity)}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs px-2 py-0.5 bg-white/50 rounded">{exc.code}</span>
                      <span className="text-xs uppercase tracking-wide font-medium">{exc.severity}</span>
                      {exc.incomplete && <span className="text-xs px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded">{t("projectControl.sections.exceptions.incompleteFlag")}</span>}
                    </div>
                    <p className="mt-1 text-sm">{exc.message || (internal ? "—" : t("common.withheld"))}</p>
                    <p className="mt-1 text-xs text-stone-500">
                      {exc.boqItemId && <Link className="underline" to={`/projects/${projectId}/boq/mappings`}>{t("projectControl.sections.exceptions.boqItem")}: {shortId(exc.boqItemId)}</Link>}
                      {exc.activityId && <span className="ml-2">{t("projectControl.sections.exceptions.activity")}: {shortId(exc.activityId)}</span>}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <Card className="p-8 text-center text-stone-600">{t("projectControl.sections.exceptions.none")}</Card>
        )}
      </Card>

      {/* C. BOQ Item Drill-down */}
      <Card>
        <h3 className="font-semibold mb-4">{t("projectControl.sections.boqDrilldown.title")}</h3>
        <p className="text-sm text-stone-600 mb-4">{t("projectControl.sections.boqDrilldown.instruction")}</p>
        {selectedBoqItemId && boqDrilldown ? (
          <BoqDrilldownView
            boqDrilldown={boqDrilldown}
            internal={internal}
            projectId={projectId}
            onClose={clearDrilldown}
          />
        ) : (
          <BoqItemSelector
            projectId={projectId}
            summary={summary}
            onSelect={loadBoqDrilldown}
            loading={drilldownLoading}
            internal={internal}
          />
        )}
      </Card>

      {/* D. Programme Activity Drill-down */}
      <Card>
        <h3 className="font-semibold mb-4">{t("projectControl.sections.activityDrilldown.title")}</h3>
        <p className="text-sm text-stone-600 mb-4">{t("projectControl.sections.activityDrilldown.instruction")}</p>
        {selectedActivityId && activityDrilldown ? (
          <ActivityDrilldownView
            activityDrilldown={activityDrilldown}
            internal={internal}
            projectId={projectId}
            onClose={clearDrilldown}
          />
        ) : (
          <ActivitySelector
            projectId={projectId}
            summary={summary}
            onSelect={loadActivityDrilldown}
            loading={drilldownLoading}
            internal={internal}
          />
        )}
      </Card>

      <Card>
        <h3 className="font-semibold mb-2">{t("projectControl.sections.privacy.title")}</h3>
        <ul className="list-disc pl-5 text-xs text-stone-600 space-y-1">
          <li>{t("projectControl.sections.privacy.role", { role: summary.privacy?.role || "—" })}</li>
          <li>{t("projectControl.sections.privacy.internalView", { internal: String(summary.privacy?.internal) })}</li>
          <li>{t("projectControl.sections.privacy.actualCostExposed", { exposed: String(summary.privacy?.exposesActualCost) })}</li>
          <li>{t("projectControl.sections.privacy.redactedFields", { fields: summary.privacy?.redactedFieldsForNonInternal?.join(", ") || "—" })}</li>
          <li>{summary.privacy?.note || "—"}</li>
        </ul>
      </Card>
    </PageContainer>
  );
}

// MetricCard component
function MetricCard({ label, value, tone, withheld }: { label: string; value: string; tone?: string; withheld?: boolean }) {
  return (
    <Card className="min-h-0">
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`font-semibold ${withheld ? "text-stone-500" : tone || ""}`}>{withheld ? "Withheld" : value}</div>
    </Card>
  );
}

// BoqItemSelector component
function BoqItemSelector({ projectId, summary, onSelect, loading, internal }: { projectId: string; summary: ProjectControlSummary; onSelect: (id: string) => void; loading: boolean; internal: boolean }) {
  // We need to fetch BOQ items from the summary data
  // The summary doesn't include BOQ items list, so we'll need to fetch from a different endpoint
  // For now, show a message that drill-down requires selecting a BOQ item
  return (
    <div className="text-center py-8">
      <p className="text-stone-600 mb-4">{t("projectControl.sections.boqDrilldown.selectPrompt")}</p>
      <p className="text-xs text-stone-500">{t("projectControl.sections.boqDrilldown.navigateToBoq")}</p>
      <Link className="mt-4 inline-block text-sm underline text-blue-700" to={`/projects/${projectId}/boq`}>
        {t("projectControl.sections.boqDrilldown.openBoqPage")}
      </Link>
    </div>
  );
}

// BoqDrilldownView component
function BoqDrilldownView({ boqDrilldown, internal, projectId, onClose }: { boqDrilldown: BoqItemDrilldown; internal: boolean; projectId: string; onClose: () => void }) {
  const item = boqDrilldown.boqItem;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-semibold">{item.description} ({item.code})</h4>
          <p className="text-sm text-stone-600">{t("projectControl.sections.boqDrilldown.itemNumber", { number: item.itemNumber })} · {t("projectControl.sections.boqDrilldown.unit", { unit: item.unit })} · {t("projectControl.sections.boqDrilldown.boqQuantity", { qty: formatQty(item.boqQuantity) })}</p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>{t("common.close")}</Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label={t("projectControl.sections.boqDrilldown.boqRate")} value={moneyMinor(item.boqRateMinor, internal)} withheld={!internal} />
        <MetricCard label={t("projectControl.sections.boqDrilldown.boqAmount")} value={moneyMinor(item.boqAmountMinor, internal)} withheld={!internal} />
        <MetricCard label={t("projectControl.sections.boqDrilldown.quantityProgress")} value={pct(boqDrilldown.quantityProgress)} />
        <MetricCard label={t("projectControl.sections.boqDrilldown.actualCostTotal")} value={moneyMinor(boqDrilldown.actualCostTotalMinor, internal)} withheld={!internal} />
      </div>

      {/* Allocations */}
      {boqDrilldown.allocations.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.boqDrilldown.allocations")}</h5>
          <DataTable
            headers={[
              t("projectControl.sections.boqDrilldown.activity"),
              t("projectControl.sections.boqDrilldown.plannedQty"),
              t("projectControl.sections.boqDrilldown.measuredQty"),
              t("projectControl.sections.boqDrilldown.submittedQty"),
              t("projectControl.sections.boqDrilldown.certifiedQty"),
              t("projectControl.sections.boqDrilldown.remainingPlanned"),
              t("projectControl.sections.boqDrilldown.plannedRate"),
              t("projectControl.sections.boqDrilldown.plannedAmount"),
              t("projectControl.sections.boqDrilldown.earnedValue"),
              t("projectControl.sections.boqDrilldown.actualCost"),
              t("projectControl.sections.boqDrilldown.budgetAtCompletion"),
            ]}
            rows={boqDrilldown.allocations.map((a) => [
              <Link className="underline" to={`/projects/${projectId}/programme`}>{a.activityName || a.activityId}</Link>,
              formatQty(a.plannedQuantity),
              formatQty(a.measuredQuantity),
              formatQty(a.submittedQuantity),
              formatQty(a.certifiedQuantity),
              formatQty(a.remainingPlannedQuantity),
              moneyMinor(a.plannedRateMinor, internal),
              moneyMinor(a.plannedAmountMinor, internal),
              moneyMinor(a.earnedValueMinor, internal),
              moneyMinor(a.actualCostMinor, internal),
              moneyMinor(a.budgetAtCompletionMinor, internal),
            ])}
            emptyMessage={t("projectControl.sections.boqDrilldown.noAllocations")}
          />
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t("projectControl.sections.boqDrilldown.noAllocations")}</p>
      )}

      {/* Measurements */}
      {boqDrilldown.measurements.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.boqDrilldown.measurements")}</h5>
          <DataTable
            headers={[
              t("projectControl.sections.boqDrilldown.measurementDate"),
              t("projectControl.sections.boqDrilldown.activity"),
              t("projectControl.sections.boqDrilldown.measuredQty"),
              t("projectControl.sections.boqDrilldown.unit"),
              t("projectControl.sections.boqDrilldown.status"),
              t("projectControl.sections.boqDrilldown.submittedAt"),
              t("projectControl.sections.boqDrilldown.certifiedAt"),
              t("projectControl.sections.boqDrilldown.supersedes"),
            ]}
            rows={boqDrilldown.measurements.map((m) => [
              formatDate(m.measurementDate),
              m.stableActivityId,
              formatQty(m.measuredQuantity),
              m.unit,
              m.status,
              m.submittedAt ? formatDate(m.submittedAt) : "—",
              m.certifiedAt ? formatDate(m.certifiedAt) : "—",
              m.supersedesId ? `→ ${shortId(m.supersedesId)}` : "—",
            ])}
            emptyMessage={t("projectControl.sections.boqDrilldown.noMeasurements")}
          />
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t("projectControl.sections.boqDrilldown.noMeasurements")}</p>
      )}

      {/* Expenses */}
      {internal && boqDrilldown.expenses.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.boqDrilldown.expenses")}</h5>
          <DataTable
            headers={[
              t("projectControl.sections.boqDrilldown.expenseDate"),
              t("projectControl.sections.boqDrilldown.description"),
              t("projectControl.sections.boqDrilldown.category"),
              t("projectControl.sections.boqDrilldown.supplier"),
              t("projectControl.sections.boqDrilldown.amount"),
            ]}
            rows={boqDrilldown.expenses.map((e) => [
              formatDate(e.expenseDate),
              e.description,
              e.category,
              e.supplierPayee || "—",
              moneyMinorRaw(e.amountMinor),
            ])}
            emptyMessage={t("projectControl.sections.boqDrilldown.noExpenses")}
          />
        </div>
      ) : !internal ? (
        <div className="text-center py-4 text-sm text-stone-500">
          {t("projectControl.sections.boqDrilldown.expensesWithheld")}
        </div>
      ) : null}

      {/* Exceptions */}
      {boqDrilldown.exceptions.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.boqDrilldown.exceptions")}</h5>
          <div className="space-y-2">
            {boqDrilldown.exceptions.map((exc, idx) => (
              <div key={idx} className={`rounded border p-3 ${severityColor(exc.severity)}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs px-2 py-0.5 bg-white/50 rounded">{exc.code}</span>
                  <span className="text-xs uppercase tracking-wide font-medium">{exc.severity}</span>
                  {exc.incomplete && <span className="text-xs px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded">{t("projectControl.sections.exceptions.incompleteFlag")}</span>}
                </div>
                <p className="mt-1 text-sm">{exc.message || (internal ? "—" : t("common.withheld"))}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ActivitySelector component
function ActivitySelector({ projectId, summary, onSelect, loading, internal }: { projectId: string; summary: ProjectControlSummary; onSelect: (id: string) => void; loading: boolean; internal: boolean }) {
  return (
    <div className="text-center py-8">
      <p className="text-stone-600 mb-4">{t("projectControl.sections.activityDrilldown.selectPrompt")}</p>
      <p className="text-xs text-stone-500">{t("projectControl.sections.activityDrilldown.navigateToProgramme")}</p>
      <Link className="mt-4 inline-block text-sm underline text-blue-700" to={`/projects/${projectId}/programme`}>
        {t("projectControl.sections.activityDrilldown.openProgrammePage")}
      </Link>
    </div>
  );
}

// ActivityDrilldownView component
function ActivityDrilldownView({ activityDrilldown, internal, projectId, onClose }: { activityDrilldown: ActivityDrilldown; internal: boolean; projectId: string; onClose: () => void }) {
  const act = activityDrilldown.activity;
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h4 className="font-semibold">{act.name} {act.isSummary ? `(${t("projectControl.sections.activityDrilldown.summaryActivity")})` : ""}</h4>
          <p className="text-sm text-stone-600">
            {t("projectControl.sections.activityDrilldown.parent", { parent: act.parentId || "—" })}
            · {t("projectControl.sections.activityDrilldown.programme", { programme: act.programmeId })}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onClose}>{t("common.close")}</Button>
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <MetricCard label={t("projectControl.sections.activityDrilldown.quantityProgress")} value={pct(activityDrilldown.quantityProgress)} />
        <MetricCard label={t("projectControl.sections.activityDrilldown.plannedBudget")} value={moneyMinor(activityDrilldown.plannedBudgetMinor, internal)} withheld={!internal} />
        <MetricCard label={t("projectControl.sections.activityDrilldown.earnedValue")} value={moneyMinor(activityDrilldown.earnedValueMinor, internal)} withheld={!internal} />
        <MetricCard label={t("projectControl.sections.activityDrilldown.actualCost")} value={moneyMinor(activityDrilldown.actualCostMinor, internal)} withheld={!internal} />
        <MetricCard label={t("projectControl.sections.activityDrilldown.budgetAtCompletion")} value={moneyMinor(activityDrilldown.budgetAtCompletionMinor, internal)} withheld={!internal} />
      </div>

      {/* Allocations */}
      {activityDrilldown.allocations.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.activityDrilldown.allocations")}</h5>
          <DataTable
            headers={[
              t("projectControl.sections.activityDrilldown.boqItem"),
              t("projectControl.sections.activityDrilldown.unit"),
              t("projectControl.sections.activityDrilldown.plannedQty"),
              t("projectControl.sections.activityDrilldown.measuredQty"),
              t("projectControl.sections.activityDrilldown.submittedQty"),
              t("projectControl.sections.activityDrilldown.certifiedQty"),
              t("projectControl.sections.activityDrilldown.remainingPlanned"),
              t("projectControl.sections.activityDrilldown.plannedRate"),
              t("projectControl.sections.activityDrilldown.plannedAmount"),
              t("projectControl.sections.activityDrilldown.earnedValue"),
              t("projectControl.sections.activityDrilldown.actualCost"),
              t("projectControl.sections.activityDrilldown.budgetAtCompletion"),
              t("projectControl.sections.activityDrilldown.basis"),
            ]}
            rows={activityDrilldown.allocations.map((a) => [
              a.boqItemDescription || a.boqItemId,
              a.boqItemUnit || "—",
              formatQty(a.plannedQuantity),
              formatQty(a.measuredQuantity),
              formatQty(a.submittedQuantity),
              formatQty(a.certifiedQuantity),
              formatQty(a.remainingPlannedQuantity),
              moneyMinor(a.plannedRateMinor, internal),
              moneyMinor(a.plannedAmountMinor, internal),
              moneyMinor(a.earnedValueMinor, internal),
              moneyMinor(a.actualCostMinor, internal),
              moneyMinor(a.budgetAtCompletionMinor, internal),
              a.basis,
            ])}
            emptyMessage={t("projectControl.sections.activityDrilldown.noAllocations")}
          />
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t("projectControl.sections.activityDrilldown.noAllocations")}</p>
      )}

      {/* Measurements */}
      {activityDrilldown.measurements.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.activityDrilldown.measurements")}</h5>
          <DataTable
            headers={[
              t("projectControl.sections.activityDrilldown.measurementDate"),
              t("projectControl.sections.activityDrilldown.boqItem"),
              t("projectControl.sections.activityDrilldown.measuredQty"),
              t("projectControl.sections.activityDrilldown.unit"),
              t("projectControl.sections.activityDrilldown.status"),
              t("projectControl.sections.activityDrilldown.submittedAt"),
              t("projectControl.sections.activityDrilldown.certifiedAt"),
              t("projectControl.sections.activityDrilldown.supersedes"),
            ]}
            rows={activityDrilldown.measurements.map((m) => [
              formatDate(m.measurementDate),
              m.boqItemId,
              formatQty(m.measuredQuantity),
              m.unit,
              m.status,
              m.submittedAt ? formatDate(m.submittedAt) : "—",
              m.certifiedAt ? formatDate(m.certifiedAt) : "—",
              m.supersedesId ? `→ ${shortId(m.supersedesId)}` : "—",
            ])}
            emptyMessage={t("projectControl.sections.activityDrilldown.noMeasurements")}
          />
        </div>
      ) : (
        <p className="text-sm text-stone-600">{t("projectControl.sections.activityDrilldown.noMeasurements")}</p>
      )}

      {/* Exceptions */}
      {activityDrilldown.exceptions.length > 0 ? (
        <div>
          <h5 className="font-medium mb-2">{t("projectControl.sections.activityDrilldown.exceptions")}</h5>
          <div className="space-y-2">
            {activityDrilldown.exceptions.map((exc, idx) => (
              <div key={idx} className={`rounded border p-3 ${severityColor(exc.severity)}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs px-2 py-0.5 bg-white/50 rounded">{exc.code}</span>
                  <span className="text-xs uppercase tracking-wide font-medium">{exc.severity}</span>
                  {exc.incomplete && <span className="text-xs px-1.5 py-0.5 bg-rose-100 text-rose-700 rounded">{t("projectControl.sections.exceptions.incompleteFlag")}</span>}
                </div>
                <p className="mt-1 text-sm">{exc.message || (internal ? "—" : t("common.withheld"))}</p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function shortId(id: string): string {
  if (!id) return "—";
  return id.length <= 14 ? id : `${id.slice(0, 8)}…${id.slice(-4)}`;
}

export default ProjectControlDashboardPage;