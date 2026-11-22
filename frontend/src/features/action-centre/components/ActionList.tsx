import { Link } from "react-router-dom";
import type { ActionItem } from "../api/actionCentreApi";

const colors: Record<string,string> = { OVERDUE:"text-red-700 bg-red-50", DUE_TODAY:"text-amber-800 bg-amber-50", UPCOMING:"text-blue-800 bg-blue-50", AWAITING_RESPONSE:"text-stone-800 bg-stone-100" };
const fmt = (v?: string|null) => v ? new Date(v).toLocaleString() : "—";

export function ActionList({ items, empty }: { items: ActionItem[]; empty: string }) {
  if (!items.length) return <p className="text-sm text-stone-600">{empty}</p>;
  return <ul className="space-y-2">{items.map((a)=> (
    <li key={a.id} className="rounded border p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded px-2 py-0.5 text-xs font-medium ${colors[a.urgency]||""}`}>{a.urgency.replace(/_/g," ")}</span>
        <span className="font-medium">{a.title}</span>
        <span className="text-xs text-stone-500">[{a.projectName}]</span>
      </div>
      {a.detail ? <div className="text-stone-700 mt-1">{a.detail}</div> : null}
      {a.reason ? <div className="text-stone-700 mt-1"><b>Why attention is needed:</b> {a.reason}</div> : null}
      <div className="mt-1 grid gap-x-4 gap-y-0.5 text-xs text-stone-600 sm:grid-cols-2 lg:grid-cols-3">
        <span><b>Status:</b> {a.status || "—"}</span>
        <span><b>Submitted/recorded:</b> {fmt(a.submittedAt)}</span>
        <span><b>Due:</b> {a.dueDate ? fmt(a.dueDate) : "—"}</span>
        {a.submittedBy ? <span><b>Submitted by:</b> {a.submittedBy}</span> : null}
        {a.nextResponsible ? <span><b>Next responsible:</b> {a.nextResponsible}</span> : null}
        {a.supportingCount != null ? <span><b>Supporting items:</b> {a.supportingCount}</span> : null}
      </div>
      {a.authorizedActions?.length ? <div className="mt-1 text-xs text-stone-700"><b>Available actions (authorized):</b> {a.authorizedActions.join(" · ")}</div> : null}
      <div className="mt-2 flex gap-3 text-xs">
        <Link className="rounded bg-ms-primary px-2 py-1 text-white" to={a.to}>Open & take action</Link>
        <span className="self-center text-stone-500">Actions are enforced by backend authorization and source workflow rules.</span>
      </div>
    </li>
  ))}</ul>;
}
