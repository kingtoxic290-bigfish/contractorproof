import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { siteOpsApi } from "../api/siteOperationsApi";
import { EvidenceAttach, EvidenceThumb, type AttachedLink } from "../components/EvidenceAttach";
import type { SiteIssue, CreateIssueInput, UpdateIssueInput, SiteIssueStatus, SiteIssuePriority, SiteVisibility } from "../types";

interface IssueForm {
  title: string;
  description: string;
  category: string;
  priority: SiteIssuePriority;
  impactNotes: string;
  delayNotes: string;
  visibility: SiteVisibility;
}

const STATUSES: SiteIssueStatus[] = ["OPEN", "IN_PROGRESS", "BLOCKED", "RESOLVED", "CLOSED"];
const PRIORITIES: SiteIssuePriority[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const VISIBILITIES: SiteVisibility[] = ["INTERNAL", "SHARED_WITH_CLIENT"];

export function SiteIssuesPage() {
  const { projectId } = useParams();
  const [rows, setRows] = useState<SiteIssue[]>([]);
  const renderEvidenceThumb = (e: { id?: string | null; evidenceId: string | null; fileName: string | null }) => (
    e.fileName != null
      ? <EvidenceThumb key={e.id || e.evidenceId || ""} evidenceId={e.evidenceId || ""} fileName={e.fileName} />
      : <EvidenceThumb key={e.id || e.evidenceId || ""} evidenceId={e.evidenceId || ""} />
  );
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<AttachedLink[]>([]);
  const [form, setForm] = useState<IssueForm>({
    title: "",
    description: "",
    category: "GENERAL",
    priority: "MEDIUM",
    impactNotes: "",
    delayNotes: "",
    visibility: "INTERNAL",
  });

  const load = async () => {
    if (!projectId) return;
    try {
      const res = await siteOpsApi.listIssues(projectId, filter ? `?status=${encodeURIComponent(filter)}` : "");
      setRows(res.data.issues || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    void load();
  }, [projectId, filter]);

  const create = async () => {
    if (!projectId || !form.title) return;
    try {
      const input: CreateIssueInput = {
        ...form,
        evidenceLinks: pending,
      };
      await siteOpsApi.createIssue(projectId, input);
      setPending([]);
      setForm({ ...form, title: "", description: "", impactNotes: "", delayNotes: "" });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const setStatus = async (id: string, status: SiteIssueStatus) => {
    try {
      const input: UpdateIssueInput = { status, historyNote: `Status set to ${status}` };
      await siteOpsApi.updateIssue(id, input);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const attach = async (id: string, links: AttachedLink[]) => {
    try {
      await siteOpsApi.addIssueEvidence(id, links);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Site Issues, Delays & Instructions"
        description="Project issue register. Attach evidence; logging a delay does not grant an EOT or alter contract dates."
        actions={projectId ? <Link className="underline text-sm" to={`/projects/${projectId}/communications`}>Communications</Link> : null}
      />
      {error ? <Card><p className="text-red-600 text-sm">{error}</p></Card> : null}
      <Card>
        <h3 className="font-semibold mb-2">Log issue / delay / instruction</h3>
        <div className="grid md:grid-cols-2 gap-2 text-sm">
          <input className="border rounded px-2 py-1" placeholder="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <input className="border rounded px-2 py-1" placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
          <textarea className="border rounded px-2 py-1 md:col-span-2" placeholder="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <select className="border rounded px-2 py-1" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value as SiteIssuePriority })}>
            {PRIORITIES.map((p) => <option key={p}>{p}</option>)}
          </select>
          <select className="border rounded px-2 py-1" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value as SiteVisibility })}>
            {VISIBILITIES.map((v) => <option key={v}>{v}</option>)}
          </select>
          <textarea className="border rounded px-2 py-1" placeholder="Impact notes" value={form.impactNotes} onChange={(e) => setForm({ ...form, impactNotes: e.target.value })} />
          <textarea className="border rounded px-2 py-1" placeholder="Delay notes (no contractual EOT)" value={form.delayNotes} onChange={(e) => setForm({ ...form, delayNotes: e.target.value })} />
        </div>
        {projectId ? (
          <div className="mt-2">
            <EvidenceAttach projectId={projectId} label="Attach issue evidence" onAttached={(l) => setPending((p) => [...p, ...l])} />
            {pending.map((p) => <EvidenceThumb key={p.evidenceId} evidenceId={p.evidenceId} fileName={p.fileName} />)}
          </div>
        ) : null}
        <button className="mt-2 rounded bg-ms-primary px-3 py-1 text-white" onClick={create}>Create issue</button>
      </Card>
      <Card>
        <div className="flex items-center gap-2 mb-2">
          <h3 className="font-semibold">Issue register</h3>
          <select className="border rounded px-2 py-1 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s}>{s}</option>)}
          </select>
        </div>
        {rows.length ? (
          <ul className="space-y-2 text-sm">
            {rows.map((r) => (
              <li key={r.id} className="border rounded p-2">
                <div className="font-medium">{r.title} — {r.status}/{r.priority} — {r.category}</div>
                <div>{r.description}</div>
                <div>Evidence: {(r.EvidenceLinks || []).map(renderEvidenceThumb)}</div>
                {projectId ? <EvidenceAttach projectId={projectId} label="Add evidence/resolution update" onAttached={(l) => void attach(r.id, l)} /> : null}
                {r.delayNotes ? <div className="text-amber-800">Delay notes: {r.delayNotes} (record only; not contractual EOT)</div> : null}
                <div className="mt-1">
                  Status:
                  <select className="border rounded" value={r.status} onChange={(e) => setStatus(r.id, e.target.value as SiteIssueStatus)}>
                    {STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <span className="text-xs text-stone-600">Visibility: {r.visibility} · History: {(r.History || []).length}</span>
                  {projectId ? <Link className="ml-2 underline text-xs" to={`/projects/${projectId}/communications`}>Raise/track communication</Link> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-stone-600">No issues.</p>
        )}
      </Card>
    </div>
  );
}