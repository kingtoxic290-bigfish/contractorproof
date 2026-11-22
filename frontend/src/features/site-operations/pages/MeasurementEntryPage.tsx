import { useEffect, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { Field, FieldGrid } from "../../../components/ui/Field";
import { DataTable } from "../../../components/ui/DataTable";
import { Button } from "../../../components/ui/Button";
import { PageContainer } from "../../../components/ui/PageContainer";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";
import { getProgramme } from "../../programme/api/programmePlanningApi";
import { listMeasurements, createDraftMeasurement, updateDraftMeasurement, submitMeasurement, supersedeMeasurement, getMappingsForActivity, type Measurement, type MeasurementFilters } from "../api/measurementApi";
import { useAuth } from "../../../hooks/useAuth";
import { userFacingError } from "../../../services/api/errors";
import { stateTone } from "../../../components/ui/statusTone";

type Programme = {
  id: string;
  name: string;
  activities: { id: string; name: string }[];
};

type BoqMapping = {
  id: string;
  boqItemId: string;
  boqItem: { description: string; unit: string; code?: string | null; itemNumber?: string | null; quantity: number };
  activityId: string;
  plannedQuantity: number;
};

type MeasurementStatus = "DRAFT" | "SUBMITTED" | "REVIEWED" | "CERTIFIED" | "REJECTED" | "SUPERSEDED";

function formatQty(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 6 });
}

function measurementStatusTone(status: MeasurementStatus): { tone: string; icon: React.ReactNode } {
  const st = stateTone(status);
  return { tone: st.tone, icon: <st.icon className="h-4 w-4" aria-hidden="true" /> };
}

function MeasurementStatusBadge({ status }: { status: MeasurementStatus }) {
  const { tone, icon } = measurementStatusTone(status);
  const label = status;
  return (
    <span
      data-testid="status-badge"
      className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold uppercase tracking-[0.06em] ${tone}`}
      aria-label={label}
    >
      {icon}
      <span>{label}</span>
    </span>
  );
}

export function MeasurementEntryPage() {
  const { projectId } = useParams();
  const { user, hasRole } = useAuth();

  const isContractor = hasRole("CONTRACTOR");
  const isAdmin = hasRole("ADMIN");

  const [programme, setProgramme] = useState<Programme | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [mappings, setMappings] = useState<BoqMapping[]>([]);
  const [selectedMapping, setSelectedMapping] = useState<BoqMapping | null>(null);
  const [measurementDate, setMeasurementDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [measuredQuantity, setMeasuredQuantity] = useState("");
  const [location, setLocation] = useState("");
  const [notes, setNotes] = useState("");
  const [pendingEvidence, setPendingEvidence] = useState<AttachedLink[]>([]);
  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [superseding, setSuperseding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [editingMeasurementId, setEditingMeasurementId] = useState<string | null>(null);

  const loadProgramme = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = await getProgramme(projectId);
      const data = res.data as { id?: string; name?: string; activities?: unknown[] } || {};
      setProgramme({
        id: data.id || "",
        name: data.name || "Programme",
        activities: (data.activities || []).map((a: unknown) => ({ id: String((a as { id?: string }).id), name: String((a as { name?: string }).name || "") })),
      });
    } catch {
      setProgramme(null);
    }
  }, [projectId]);

  useEffect(() => {
    void loadProgramme();
  }, [loadProgramme]);

  const loadMappings = useCallback(async () => {
    if (!selectedActivityId || !programme) return;
    try {
      const res = await getMappingsForActivity(programme.id, selectedActivityId);
      setMappings(res.data.mappings || []);
      setSelectedMapping(null);
      setMeasuredQuantity("");
      setLocation("");
      setNotes("");
      setPendingEvidence([]);
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to load BOQ mappings"));
    }
  }, [selectedActivityId, programme]);

  useEffect(() => {
    if (selectedActivityId) {
      void loadMappings();
    }
  }, [loadMappings, selectedActivityId]);

  const handleSaveDraft = async () => {
    if (!selectedMapping || !measuredQuantity || !projectId || !programme || !selectedActivityId) return;
    const qty = Number(measuredQuantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Please enter a valid quantity greater than 0.");
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      if (editingMeasurementId) {
        await updateDraftMeasurement(editingMeasurementId, {
          measurementDate,
          measuredQuantity: qty,
          unit: selectedMapping.boqItem.unit,
          location: location || null,
          notes: notes || null,
          evidenceId: pendingEvidence[0]?.evidenceId || null,
        });
        setSuccess("Draft updated successfully.");
      } else {
        await createDraftMeasurement({
          projectId,
          programmeId: programme.id,
          stableActivityId: selectedActivityId,
          boqItemId: selectedMapping.boqItemId,
          boqActivityLinkId: selectedMapping.id,
          measurementDate,
          measuredQuantity: qty,
          unit: selectedMapping.boqItem.unit,
          location: location || null,
          notes: notes || null,
          evidenceId: pendingEvidence[0]?.evidenceId || null,
        });
        setSuccess("Draft measurement created successfully.");
        setMeasuredQuantity("");
        setLocation("");
        setNotes("");
        setPendingEvidence([]);
      }
      setEditingMeasurementId(null);
      await loadHistory();
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to save draft"));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!editingMeasurementId) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      await submitMeasurement(editingMeasurementId);
      setSuccess("Measurement submitted for review.");
      setEditingMeasurementId(null);
      await loadHistory();
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to submit measurement"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSupersede = async (measurementId: string) => {
    const reason = prompt("Enter correction reason for superseding this measurement:");
    if (!reason) return;
    setSuperseding(true);
    setError(null);
    setSuccess(null);
    try {
      await supersedeMeasurement(measurementId, reason);
      setSuccess("Measurement superseded.");
      await loadHistory();
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to supersede measurement"));
    } finally {
      setSuperseding(false);
    }
  };

  const handleEditDraft = (m: Measurement) => {
    setEditingMeasurementId(m.id);
    setSelectedMapping(mappings.find(map => map.boqItemId === m.boqItemId) || null);
    setMeasuredQuantity(String(m.measuredQuantity));
    setLocation(m.location || "");
    setNotes(m.notes || "");
    if (m.evidenceId) {
      setPendingEvidence([{ evidenceId: m.evidenceId, fileName: "Attached evidence" }]);
    } else {
      setPendingEvidence([]);
    }
  };

  const [history, setHistory] = useState<Measurement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [filters, setFilters] = useState<MeasurementFilters>({});

  const loadHistory = useCallback(async () => {
    if (!projectId) return;
    setHistoryLoading(true);
    setError(null);
    try {
      const res = await listMeasurements(projectId, filters);
      setHistory(res.data.measurements || []);
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to load measurement history"));
    } finally {
      setHistoryLoading(false);
    }
  }, [projectId, filters]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory]);

  const canCreateDraft = isContractor || isAdmin;

  const mappingRows = mappings.map((m) => [
    m.boqItem.description,
    m.boqItem.unit,
    formatQty(m.boqItem.quantity),
    formatQty(m.plannedQuantity),
    <Button variant="secondary" size="sm" onClick={() => setSelectedMapping(m)}>Select</Button>,
  ]);

  const historyRows = history.map((m) => [
    m.boqItem?.description || m.boqItemId,
    m.activity?.name || m.stableActivityId,
    formatQty(m.measuredQuantity),
    m.unit,
    new Date(m.measurementDate).toLocaleDateString(),
    <MeasurementStatusBadge status={m.status} />,
    m.submitter?.fullName || m.submittedById || "—",
    m.evidenceId ? <EvidenceThumb evidenceId={m.evidenceId} fileName="Evidence" /> : <span className="text-stone-500">—</span>,
    m.status === "DRAFT" && (isContractor || isAdmin) && m.submittedById === user?.id
      ? <Button variant="secondary" size="sm" onClick={() => handleEditDraft(m)}>Edit</Button>
      : m.status === "SUBMITTED" && (isContractor || isAdmin) && m.submittedById === user?.id
        ? <Button variant="primary" size="sm" onClick={() => { setEditingMeasurementId(m.id); handleSubmit(); }}>Submit</Button>
        : m.status !== "SUPERSEDED" && m.status !== "REJECTED" && (isContractor || isAdmin)
          ? <Button variant="ghost" size="sm" disabled={superseding} onClick={() => handleSupersede(m.id)}>{superseding ? "Superseding…" : "Supersede"}</Button>
          : <span className="text-stone-500">—</span>,
  ]);

  return (
    <PageContainer>
      <PageHeader
        title="Site Quantity Measurement"
        description="Record executed quantities against BOQ activity mappings. Draft → Submit → Review → Certify workflow."
        actions={!canCreateDraft ? <span className="text-xs text-stone-500">Contractor or Admin role required to record measurements</span> : null}
      />
      {error ? <Card><p className="text-sm text-red-600">{error}</p></Card> : null}
      {success ? <Card><p className="text-sm text-green-600">{success}</p></Card> : null}

      {!projectId ? (
        <Card><p className="text-sm text-stone-600">No project context available.</p></Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">1. Select Programme & Activity</h3>
            </div>
            <FieldGrid>
              <Field label="Programme">
                {programme ? (
                  <span className="text-sm text-stone-700">{programme.name}</span>
                ) : (
                  <span className="text-sm text-stone-500">Loading…</span>
                )}
              </Field>
              <Field label="Activity">
                <select
                  aria-label="Activity"
                  className="w-full rounded border px-2 py-1"
                  disabled={!programme}
                  value={selectedActivityId || ""}
                  onChange={(evt) => setSelectedActivityId(evt.target.value || null)}
                >
                  <option value="">Select activity</option>
                  {programme?.activities.map((a) => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </Field>
            </FieldGrid>
          </Card>

          {selectedActivityId && (
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-lg font-semibold">2. BOQ Items Mapped to Activity</h3>
                <span className="text-xs text-stone-500">{mappings.length} item(s)</span>
              </div>
              {mappings.length === 0 ? (
                <p className="text-sm text-stone-600">No BOQ items mapped to this activity. Use BOQ → Programme Mapping to create mappings.</p>
              ) : (
                <DataTable
                  headers={["BOQ Item", "Unit", "BOQ Qty", "Allocated Qty", "Action"]}
                  rows={mappingRows}
                  emptyMessage="No mappings found."
                />
              )}
            </Card>
          )}

          {selectedMapping && (
            <Card>
              <div className="mb-4 flex items-center justify-between">
                <h3 data-testid="record-measurement-heading" className="text-lg font-semibold">3. Record Measurement — {selectedMapping.boqItem.description}</h3>
                <span className="text-xs font-semibold text-stone-500">
                  Unit: {selectedMapping.boqItem.unit} · BOQ Qty: {formatQty(selectedMapping.boqItem.quantity)} · Allocated: {formatQty(selectedMapping.plannedQuantity)}
                </span>
              </div>
              {!canCreateDraft ? (
                <p className="text-sm text-stone-600">You do not have permission to record measurements.</p>
              ) : (
                <div className="space-y-3">
                  <FieldGrid>
                    <Field label="Measurement Date">
                      <input
                        type="date"
                        className="w-full rounded border px-2 py-1"
                        value={measurementDate}
                        onChange={(evt) => setMeasurementDate(evt.target.value)}
                        required
                      />
                    </Field>
                    <Field label={`Measured Quantity (${selectedMapping.boqItem.unit})`}>
                      <input
                        type="number"
                        step="any"
                        min="0"
                        className="w-full rounded border px-2 py-1"
                        value={measuredQuantity}
                        onChange={(evt) => setMeasuredQuantity(evt.target.value)}
                        placeholder="0"
                        required
                      />
                    </Field>
                    <Field label="Location / Work Section">
                      <input
                        type="text"
                        className="w-full rounded border px-2 py-1"
                        value={location}
                        onChange={(evt) => setLocation(evt.target.value)}
                        placeholder="e.g., Grid A-3, Level 2"
                      />
                    </Field>
                    <Field label="Notes">
                      <textarea
                        className="w-full rounded border px-2 py-1"
                        rows={2}
                        value={notes}
                        onChange={(evt) => setNotes(evt.target.value)}
                        placeholder="Measurement notes, method, conditions…"
                      />
                    </Field>
                  </FieldGrid>
                  <Field label="Supporting Evidence">
                    <EvidenceAttach
                      projectId={projectId!}
                      label="Attach photos/documents"
                      onAttached={(links) => setPendingEvidence(links)}
                    />
                    {pendingEvidence.length > 0 && (
                      <div className="text-xs mt-1">
                        Attached: {pendingEvidence.map((p) => <EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName} />)}
                      </div>
                    )}
                  </Field>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      disabled={saving || !measuredQuantity || !measurementDate}
                      onClick={handleSaveDraft}
                    >
                      {saving ? "Saving…" : editingMeasurementId ? "Update Draft" : "Save as Draft"}
                    </Button>
                    {editingMeasurementId && (
                      <Button
                        variant="secondary"
                        disabled={submitting}
                        onClick={handleSubmit}
                      >
                        {submitting ? "Submitting…" : "Submit for Review"}
                      </Button>
                    )}
                    {editingMeasurementId && (
                      <Button variant="ghost" size="sm" onClick={() => { setEditingMeasurementId(null); setMeasuredQuantity(""); setLocation(""); setNotes(""); setPendingEvidence([]); }}>
                        Cancel Edit
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </Card>
          )}

          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h3 data-testid="measurement-history-heading" className="text-lg font-semibold">Measurement History</h3>
              <Button variant="ghost" size="sm" onClick={loadHistory}>Refresh</Button>
            </div>
            <div className="flex flex-wrap gap-2 mb-4 text-sm">
              <select
                className="rounded border px-2 py-1"
                value={filters.status || ""}
                onChange={(evt) => setFilters({ ...filters, status: evt.target.value || undefined })}
              >
                <option value="">All statuses</option>
                <option value="DRAFT">DRAFT</option>
                <option value="SUBMITTED">SUBMITTED</option>
                <option value="REVIEWED">REVIEWED</option>
                <option value="CERTIFIED">CERTIFIED</option>
                <option value="REJECTED">REJECTED</option>
                <option value="SUPERSEDED">SUPERSEDED</option>
              </select>
              <input
                type="date"
                className="rounded border px-2 py-1"
                value={filters.from || ""}
                onChange={(evt) => setFilters({ ...filters, from: evt.target.value || undefined })}
                placeholder="From date"
              />
              <input
                type="date"
                className="rounded border px-2 py-1"
                value={filters.to || ""}
                onChange={(evt) => setFilters({ ...filters, to: evt.target.value || undefined })}
                placeholder="To date"
              />
              <label className="flex items-center gap-1">
                <input type="checkbox" checked={filters.includeSuperseded || false} onChange={(evt) => setFilters({ ...filters, includeSuperseded: evt.target.checked })} />
                Include superseded
              </label>
            </div>
            {historyLoading ? (
              <p className="text-sm text-stone-600">Loading measurements…</p>
            ) : history.length === 0 ? (
              <p className="text-sm text-stone-600">No measurements found for this project.</p>
            ) : (
              <DataTable
                headers={["BOQ Item", "Activity", "Qty", "Unit", "Date", "Status", "Submitter", "Evidence", "Actions"]}
                rows={historyRows}
                emptyMessage="No measurements found."
              />
            )}
          </Card>
        </div>
      )}
    </PageContainer>
  );
}