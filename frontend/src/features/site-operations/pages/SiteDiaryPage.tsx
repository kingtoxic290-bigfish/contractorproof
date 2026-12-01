import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";
import type { SiteDiary, CreateDiaryInput, SiteVisibility } from "../types";

interface DiaryForm {
  reportDate: string;
  summary: string;
  weather: string;
  siteConditions: string;
  workCarriedOut: string;
  delays: string;
  siteInstructions: string;
  safetyObservations: string;
  visibility: SiteVisibility;
  activitiesText: string;
}

export function SiteDiaryPage() {
  const { projectId } = useParams();
  const [rows, setRows] = useState<SiteDiary[]>([]);
  const renderEvidenceThumb = (e: { id?: string | null; evidenceId: string | null; fileName: string | null }) => (
    e.fileName != null
      ? <EvidenceThumb key={e.id || e.evidenceId || ""} evidenceId={e.evidenceId || ""} fileName={e.fileName} />
      : <EvidenceThumb key={e.id || e.evidenceId || ""} evidenceId={e.evidenceId || ""} />
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<AttachedLink[]>([]);
  const [form, setForm] = useState<DiaryForm>({
    reportDate: new Date().toISOString().slice(0, 10),
    summary: "",
    weather: "",
    siteConditions: "",
    workCarriedOut: "",
    delays: "",
    siteInstructions: "",
    safetyObservations: "",
    visibility: "INTERNAL",
    activitiesText: "",
  });

  const load = async () => {
    if (!projectId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await siteOpsApi.listDiaries(projectId);
      setRows(res.data.diaries || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [projectId]);

  const create = async () => {
    if (!projectId || !form.summary.trim()) return;
    try {
      const input: CreateDiaryInput = {
        ...form,
        activities: form.activitiesText.split("\n").map((s) => s.trim()).filter(Boolean).map((name) => ({ activityName: name })),
        evidenceLinks: pending,
      };
      await siteOpsApi.createDiary(projectId, input);
      setForm({
        ...form,
        summary: "",
        workCarriedOut: "",
        delays: "",
        activitiesText: "",
        reportDate: new Date().toISOString().slice(0, 10),
      });
      setPending([]);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const finalize = async (id: string) => {
    try {
      await siteOpsApi.finalizeDiary(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const publish = async (id: string) => {
    try {
      await siteOpsApi.publishDiary(id);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const supersede = async (id: string) => {
    const summary = prompt("Superseding summary (finalized original preserved):");
    if (summary == null) return;
    try {
      await siteOpsApi.supersedeDiary(id, { summary });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const openReport = async (id: string) => {
    try {
      const r = await siteOpsApi.diaryReport(id);
      const rep = r.data.report;
      const w = window.open("", "_blank");
      if (w) {
        w.document.write(`<pre>${JSON.stringify(rep, null, 2)}</pre>`);
        w.document.close();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader title="Daily Site Diary" description="Capture work, attach photos/documents (existing evidence storage), finalize and share controlled reports." />
      {error ? <Card><p className="text-red-600 text-sm">{error}</p></Card> : null}
      <Card>
        <h3 className="font-semibold mb-2">New diary entry</h3>
        <div className="grid md:grid-cols-2 gap-2 text-sm">
          <label>Date<input type="date" className="border rounded px-2 py-1 w-full" value={form.reportDate} onChange={(e) => setForm({ ...form, reportDate: e.target.value })} /></label>
          <label>Visibility<select className="border rounded px-2 py-1 w-full" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as SiteVisibility })}><option value="INTERNAL">INTERNAL (contractor-private)</option><option value="SHARED_WITH_CLIENT">SHARED_WITH_CLIENT (authorized client view)</option></select></label>
          <label className="md:col-span-2">Summary<textarea className="border rounded px-2 py-1 w-full" value={form.summary} onChange={(e) => setForm({ ...form, summary: e.target.value })} /></label>
          <label>Weather<input className="border rounded px-2 py-1 w-full" value={form.weather} onChange={(e) => setForm({ ...form, weather: e.target.value })} /></label>
          <label>Site conditions<input className="border rounded px-2 py-1 w-full" value={form.siteConditions} onChange={(e) => setForm({ ...form, siteConditions: e.target.value })} /></label>
          <label className="md:col-span-2">Work carried out<textarea className="border rounded px-2 py-1 w-full" value={form.workCarriedOut} onChange={(e) => setForm({ ...form, workCarriedOut: e.target.value })} /></label>
          <label>Delays/disruptions (private unless shared in controlled report view policy)<textarea className="border rounded px-2 py-1 w-full" value={form.delays} onChange={(e) => setForm({ ...form, delays: e.target.value })} /></label>
          <label>Site instructions/observations<textarea className="border rounded px-2 py-1 w-full" value={form.siteInstructions} onChange={(e) => setForm({ ...form, siteInstructions: e.target.value })} /></label>
          <label>Safety observations (not regulatory certification)<textarea className="border rounded px-2 py-1 w-full" value={form.safetyObservations} onChange={(e) => setForm({ ...form, safetyObservations: e.target.value })} /></label>
          <label>Activities worked on (one per line)<textarea className="border rounded px-2 py-1 w-full" value={form.activitiesText} onChange={(e) => setForm({ ...form, activitiesText: e.target.value })} /></label>
        </div>
        {projectId ? <div className="mt-2"><EvidenceAttach projectId={projectId} label="Capture/select photos/documents for this diary" onAttached={(l) => setPending((p) => [...p, ...l])} /></div> : null}
        {pending.length ? <div className="text-xs mt-1">Pending attachments: {pending.map((p) => <EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName} />)}</div> : null}
        <button className="mt-2 rounded bg-ms-primary px-3 py-1 text-white" onClick={create}>Save diary</button>
      </Card>
      <Card>
        <h3 className="font-semibold mb-2">Diary history</h3>
        {loading ? <p>Loading…</p> : rows.length ? (
          <ul className="space-y-2 text-sm">
            {rows.map((r) => (
              <li key={r.id} className="border rounded p-2">
                <div className="font-medium">{new Date(r.reportDate).toLocaleDateString()} — {r.status} {r.isFinalized ? "(finalized)" : ""} — {r.visibility}</div>
                <div>{r.summary}</div>
                <div className="text-xs text-stone-600">Activities: {(r.Activities || []).map((a) => a.activityName).join(", ") || "—"} · Evidence: {(r.EvidenceLinks || []).map(renderEvidenceThumb)}</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  <button className="underline" onClick={() => openReport(r.id)}>View controlled report</button>
                  {!r.isFinalized ? <button className="underline" onClick={() => finalize(r.id)}>Finalize</button> : (
                    <>
                      <button className="underline" onClick={() => publish(r.id)}>Publish/share with homeowner</button>
                      <button className="underline" onClick={() => supersede(r.id)}>Supersede (preserve history)</button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">No diary entries.</p>
        )}
      </Card>
    </div>
  );
}