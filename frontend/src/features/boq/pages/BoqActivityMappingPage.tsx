import { useEffect, useState, useCallback } from "react";
import { useParams } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { Field, FieldGrid } from "../../../components/ui/Field";
import { DataTable } from "../../../components/ui/DataTable";
import { Button } from "../../../components/ui/Button";
import { PageContainer } from "../../../components/ui/PageContainer";
import {
  createBoqActivityMapping,
  getBoq,
  listBoqs,
  listBoqActivityMappings,
  supersedeBoqActivityMapping,
  type Boq,
  type BoqItem,
  type BoqActivityMapping,
} from "../api/boqApi";
import { getProgramme } from "../../programme/api/programmePlanningApi";
import { useAuth } from "../../../hooks/useAuth";
import { userFacingError } from "../../../services/api/errors";

type ProgrammeActivity = { id: string; name: string };
type Programme = {
  id: string;
  name: string;
  activities: ProgrammeActivity[];
};

type ApiResponse = { data?: unknown };

function formatQty(v: number | null | undefined): string {
  if (v === null || v === undefined) return "—";
  return Number(v).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 6 });
}

function statusTone(status: string): { bg: string; text: string; border: string } {
  switch (status) {
    case "ACTIVE": return { bg: "bg-green-50", text: "text-green-700", border: "border-green-200" };
    case "SUPERSEDED": return { bg: "bg-stone-50", text: "text-stone-700", border: "border-stone-200" };
    default: return { bg: "bg-stone-50", text: "text-stone-600", border: "border-stone-200" };
  }
}

export function BoqActivityMappingPage() {
  const { projectId } = useParams();
  const { hasRole } = useAuth();

  const [boqs, setBoqs] = useState<Boq[]>([]);
  const [selectedBoq, setSelectedBoq] = useState<Boq | null>(null);
  const [selectedItem, setSelectedItem] = useState<BoqItem | null>(null);
  const [programme, setProgramme] = useState<Programme | null>(null);
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null);
  const [plannedQuantity, setPlannedQuantity] = useState("");
  const [supersedeQty, setSupersedeQty] = useState<Record<string, string>>({});
  const [mappings, setMappings] = useState<BoqActivityMapping[]>([]);
  const [loading, setLoading] = useState(false);
  const [boqLoading, setBoqLoading] = useState(false);
  const [mappingLoading, setMappingLoading] = useState(false);
  const [supersedingId, setSupersedingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const canManage = hasRole("ADMIN") || hasRole("CLIENT");

  const getProgrammeName = (programmeId: string | null | undefined): string => {
    if (!programmeId || !programme) return "—";
    return programme.id === programmeId ? programme.name : "—";
  };

  const getActivityName = (activityId: string | null | undefined): string => {
    if (!activityId || !programme) return "—";
    const activity = programme.activities.find((a) => a.id === activityId);
    return activity?.name || "—";
  };

  const getBoqItemDetails = (boqItemId: string | null | undefined): { description: string; unit: string } | null => {
    if (!boqItemId || !selectedBoq?.BoqItem) return null;
    const item = selectedBoq.BoqItem.find((i) => i.id === boqItemId);
    return item ? { description: item.description, unit: item.unit } : null;
  };

  const loadBoqs = useCallback(async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await listBoqs(projectId);
      setBoqs(res.data.boqs || []);
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to load BOQs"));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void loadBoqs();
  }, [projectId, loadBoqs]);

  const selectBoq = async (boqId: string) => {
    setBoqLoading(true);
    setError(null);
    setSelectedBoq(null);
    setSelectedItem(null);
    setMappings([]);
    try {
      const res = await getBoq(boqId);
      const full = (res.data as { boq?: Boq })?.boq || null;
      setSelectedBoq(full);
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to load BOQ"));
    } finally {
      setBoqLoading(false);
    }
  };

  const loadMappingsForBoq = useCallback(async () => {
    setMappingLoading(true);
    setError(null);
    try {
      const res = await listBoqActivityMappings(projectId || "");
      const rows = res.data.mappings || [];
      // Filter mappings by checking if the boqItemId belongs to the selected BOQ
      const selectedBoqItemIds = new Set(selectedBoq?.BoqItem?.map((item) => item.id) || []);
      const boqMappings = rows.filter((m) => selectedBoqItemIds.has(m.boqItemId));
      setMappings(boqMappings);
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to load mappings"));
    } finally {
      setMappingLoading(false);
    }
  }, [projectId, selectedBoq]);

  useEffect(() => {
    if (selectedBoq?.id) {
      void loadMappingsForBoq();
    }
  }, [selectedBoq, loadMappingsForBoq]);

  const loadProgramme = useCallback(async () => {
    if (!projectId) return;
    try {
      const res = (await getProgramme(projectId)) as ApiResponse;
      const data = (res.data as { id?: string; name?: string; activities?: unknown[] }) || res as unknown as { id?: string; name?: string; activities?: unknown[] };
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
  }, [projectId, loadProgramme]);

  const selectItem = (item: BoqItem) => {
    setSelectedItem(item);
    setSelectedActivityId(null);
    setPlannedQuantity("");
  };

  const allocateQty = useCallback(() => {
    if (!selectedItem || !selectedActivityId || !plannedQuantity || !programme) return;
    const qty = Number(plannedQuantity);
    if (!Number.isFinite(qty) || qty <= 0) return;
    setMappingLoading(true);
    setError(null);
    setSuccess(null);
    const body = {
      boqItemId: selectedItem.id,
      programmeId: programme.id,
      activityId: selectedActivityId,
      baselineId: null,
      revisionId: null,
      plannedQuantity: qty,
      plannedRateMinor: null,
    };
    const boqId = selectedBoq?.id;
    if (!boqId) return;
    void createBoqActivityMapping(boqId, body)
      .then(() => {
        setSuccess("Mapping created successfully.");
        setPlannedQuantity("");
        setSelectedActivityId(null);
        void loadMappingsForBoq();
      })
      .catch((e: unknown) => {
        setError(userFacingError(e, "Failed to create mapping."));
      })
      .finally(() => setMappingLoading(false));
  }, [selectedItem, selectedActivityId, plannedQuantity, programme, selectedBoq, loadMappingsForBoq]);

  const supersedeMapping = useCallback(async (mappingId: string) => {
    const qtyStr = supersedeQty[mappingId];
    const qty = Number(qtyStr);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Please enter a valid quantity greater than 0.");
      return;
    }
    setSupersedingId(mappingId);
    setError(null);
    try {
      await supersedeBoqActivityMapping(mappingId, { plannedQuantity: qty, plannedRateMinor: null, baselineId: null, revisionId: null });
      setSuccess("Mapping superseded successfully.");
      setSupersedeQty((prev) => { const next = { ...prev }; delete next[mappingId]; return next; });
      if (selectedBoq) await loadMappingsForBoq();
    } catch (e: unknown) {
      setError(userFacingError(e, "Failed to supersede mapping."));
    } finally {
      setSupersedingId(null);
    }
  }, [supersedeQty, selectedBoq, loadMappingsForBoq]);

  const allocatedFor = useCallback((itemId: string): number => {
    return mappings
      .filter((m) => m.boqItemId === itemId && m.status === "ACTIVE")
      .reduce((sum, m) => sum + Number(m.plannedQuantity || 0), 0);
  }, [mappings]);

  const remainingQty = useCallback((itemId: string): number | null => {
    const item = (selectedBoq?.BoqItem || []).find((i) => i.id === itemId);
    if (!item) return null;
    return Number(item.quantity) - allocatedFor(itemId);
  }, [selectedBoq?.BoqItem, allocatedFor]);

  const isOverAllocated = useCallback((itemId: string): boolean => {
    const rem = remainingQty(itemId);
    return rem !== null && rem < 0;
  }, [remainingQty]);

  const itemRows = (selectedBoq?.BoqItem || []) || [];

  const canCreate = canManage && !!selectedItem && !!selectedActivityId && !!plannedQuantity && !!programme && !mappingLoading;

  return (
    <PageContainer>
      <PageHeader
        title="BOQ-to-Programme Mapping"
        description="Connect approved BOQ items to programme activities and track allocated quantities."
      />
      {error ? <Card><p className="text-sm text-red-600">{error}</p></Card> : null}
      {success ? <Card><p className="text-sm text-green-600">{success}</p></Card> : null}

      {!projectId ? (
        <Card><p className="text-sm text-stone-600">No project context available.</p></Card>
      ) : (
        <div className="space-y-6">
          <Card>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-semibold">Select BOQ</h3>
              {canManage && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedBoq(null)} disabled={!selectedBoq}>
                  Clear selection
                </Button>
              )}
            </div>
            {loading ? (
              <p className="text-sm text-stone-600">Loading BOQs...</p>
            ) : boqs.length === 0 ? (
              <p className="text-sm text-stone-600">No BOQs found for this project.</p>
            ) : (
              <ul className="space-y-1">
                {boqs.map((b) => (
                  <li
                    key={b.id}
                    className={`rounded border p-3 ${selectedBoq?.id === b.id ? "border-ms-primary bg-ms-primary/5" : "border-stone-200"}`}
                    onClick={() => void selectBoq(b.id)}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">{b.title}</p>
                        <p className="text-sm text-stone-600">
                          v{b.version} · {b.status}{b.isOfficial ? " · Official" : ""}
                        </p>
                      </div>
                      <span className="text-xs font-semibold">
                        {selectedBoq?.id === b.id ? "Selected" : "Select"}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {selectedBoq && (
            <>
              <Card>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">{selectedBoq.title} — Items</h3>
                  <span className="text-xs font-semibold text-stone-500">
                    {selectedBoq.status} {selectedBoq.isOfficial ? "· Official" : ""}
                  </span>
                </div>
                {boqLoading ? (
                  <p className="text-sm text-stone-600">Loading BOQ items...</p>
                ) : itemRows.length === 0 ? (
                  <p className="text-sm text-stone-600">No items in this BOQ.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b">
                          <th className="p-2 text-left">Item</th>
                          <th className="p-2 text-left">Unit</th>
                          <th className="p-2 text-right">Qty</th>
                          <th className="p-2 text-right">Allocated</th>
                          <th className="p-2 text-right">Remaining</th>
                          <th className="p-2 text-left">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {itemRows.map((it) => {
                          const rem = remainingQty(it.id);
                          return (
                            <tr key={it.id} className={`border-b ${selectedItem?.id === it.id ? "bg-ms-primary/5" : ""}`}>
                              <td className="p-2">{it.description}</td>
                              <td className="p-2">{it.unit}</td>
                              <td className="p-2 text-right">{formatQty(it.quantity)}</td>
                              <td className="p-2 text-right">{formatQty(allocatedFor(it.id))}</td>
                              <td className={`p-2 text-right font-medium ${rem !== null && rem < 0 ? "text-red-600" : ""}`}>
                                {rem === null ? "—" : formatQty(rem)}
                              </td>
                              <td className="p-2">
                                <Button
                                  variant={selectedItem?.id === it.id ? "primary" : "secondary"}
                                  size="sm"
                                  onClick={() => selectItem(it)}
                                >
                                  {selectedItem?.id === it.id ? "Selected" : `Select ${it.description}`}
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              {selectedItem && (
                <>
                  <Card>
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Allocate {selectedItem.description}</h3>
                      <span className="text-xs font-semibold text-stone-500">
                        Unit: {selectedItem.unit} · BOQ qty: {formatQty(selectedItem.quantity)}
                      </span>
                    </div>
                    <FieldGrid>
                      <Field label="BOQ Item">
                        {selectedItem.code ? `${selectedItem.code}` : "—"}{" "}
                        {selectedItem.itemNumber ? ` · ${selectedItem.itemNumber}` : ""}
                      </Field>
                      <Field label="Description">{selectedItem.description}</Field>
                      <Field label="Unit">{selectedItem.unit}</Field>
                      <Field label="BOQ Quantity">{formatQty(selectedItem.quantity)}</Field>
                      <Field label="Allocated (ACTIVE mappings)">
                        {formatQty(allocatedFor(selectedItem.id))}
                      </Field>
                      <Field label="Remaining">
                        <span className={`font-medium ${isOverAllocated(selectedItem.id) ? "text-red-600" : ""}`}>
                          {formatQty(remainingQty(selectedItem.id))}
                        </span>
                      </Field>
                    </FieldGrid>
                  </Card>

                  <Card>
                    <div className="mb-4 flex items-center justify-between">
                      <h3 className="text-lg font-semibold">Create Mapping</h3>
                      {!canManage ? (
                        <span className="text-xs text-stone-500">Mapping creation requires ADMIN or CLIENT role.</span>
                      ) : null}
                    </div>
                    {!canManage ? (
                      <p className="text-sm text-stone-600">You do not have permission to create mappings.</p>
                    ) : (
                      <div className="space-y-3">
                        <Field label="Programme">
                          <span className="text-sm text-stone-700">
                            {programme?.name || "No programme found for this project"}
                          </span>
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
                        <Field label={`Planned Quantity (${selectedItem.unit})`}>
                          <input
                            aria-label={`Planned Quantity (${selectedItem.unit})`}
                            className="w-full rounded border px-2 py-1"
                            type="number"
                            step="any"
                            min="0"
                            value={plannedQuantity}
                            onChange={(evt) => setPlannedQuantity(evt.target.value)}
                            disabled={mappingLoading}
                            placeholder="0"
                          />
                        </Field>
                        <Field label="Remaining Quantity">
                          <span className="font-mono text-sm">
                            {formatQty(remainingQty(selectedItem.id))} {selectedItem.unit}
                            {isOverAllocated(selectedItem.id) ? " · OVER ALLOCATED" : ""}
                          </span>
                        </Field>
                        <Button
                          variant="primary"
                          disabled={!canCreate || mappingLoading}
                          onClick={allocateQty}
                        >
                          {mappingLoading ? "Creating…" : "Create Mapping"}
                        </Button>
                        {isOverAllocated(selectedItem.id) && (
                          <p className="text-sm text-red-600">
                            The planned quantity exceeds the remaining BOQ item quantity. Backend will reject if submitted.
                          </p>
                        )}
                      </div>
                    )}
                  </Card>
                </>
              )}

              <Card>
                <div className="mb-4 flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Existing Mappings</h3>
                  <Button variant="ghost" size="sm" onClick={() => void loadMappingsForBoq()}>
                    Refresh
                  </Button>
                </div>
                {mappingLoading ? (
                  <p className="text-sm text-stone-600">Loading mappings...</p>
                ) : mappings.length === 0 ? (
                  <p className="text-sm text-stone-600">No mappings for this BOQ yet.</p>
                ) : (
                  <DataTable
                    headers={["Item", "Programme / Activity", "Qty", "Unit", "Status", "Baseline / Revision", "Actions"]}
                    rows={mappings.map((m) => {
                      const boqItemDetails = getBoqItemDetails(m.boqItemId);
                      return [
                        <span key="item">{boqItemDetails?.description || "—"}</span>,
                        <span key="prog-act">{`${getProgrammeName(m.programmeId)} / ${getActivityName(m.activityId)}`}</span>,
                        <span key="qty" className="text-right">{formatQty(m.plannedQuantity)}</span>,
                        <span key="unit">{boqItemDetails?.unit || "—"}</span>,
                        <span key="status">
                          <span className={`inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-semibold uppercase tracking-[0.06em] ${statusTone(m.status).bg} ${statusTone(m.status).text} ${statusTone(m.status).border}`}>
                            {m.status}
                          </span>
                        </span>,
                        <span key="baseline-revision" className="text-xs text-stone-600">
                          {m.baselineId ? `Baseline: ${m.baselineId.slice(0,8)}` : "—"}{m.revisionId ? ` / Rev: ${m.revisionId.slice(0,8)}` : ""}
                        </span>,
                        <span key="actions">
                          {canManage && m.status === "ACTIVE" ? (
                            <div className="flex items-center gap-2">
                              <input
                                className="w-24 rounded border px-2 py-1 text-sm"
                                type="number"
                                step="any"
                                min="0"
                                value={supersedeQty[m.id] || ""}
                                onChange={(evt) => setSupersedeQty((prev) => ({ ...prev, [m.id]: evt.target.value }))}
                                placeholder="New qty"
                              />
                              <Button
                                variant="secondary"
                                size="sm"
                                disabled={supersedingId === m.id || !supersedeQty[m.id]}
                                onClick={() => supersedeMapping(m.id)}
                              >
                                Supersede
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-stone-500">{m.status}</span>
                          )}
                        </span>,
                      ];
                    })}
                    emptyMessage="No mappings found."
                  />
                )}
              </Card>
            </>
          )}
        </div>
      )}
    </PageContainer>
  );
}
