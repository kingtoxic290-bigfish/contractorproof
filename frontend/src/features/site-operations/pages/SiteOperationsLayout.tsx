import { Link, Outlet, useParams } from "react-router-dom";

export function SiteOperationsLayout() {
  const { projectId } = useParams();
  const base = `/projects/${projectId}/site-operations`;
  const links = [
    ["Dashboard", base],
    ["Daily diary", `${base}/diary`],
    ["Progress & evidence", `/projects/${projectId}/programme`],
    ["Inspections", `${base}/inspections`],
    ["Issues & delays", `${base}/issues`],
    ["Workforce attendance", `/projects/${projectId}/workforce`],
    ["Materials & deliveries", `${base}/materials`],
    ["Evidence library", `${base}/evidence`],
    ["Daily reports", `${base}/reports`],
    ["Quantity measurements", `${base}/measurements`],
  ] as const;
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {links.map(([l, to]) => <Link key={l} className="rounded border px-2 py-1 hover:bg-stone-50" to={to}>{l}</Link>)}
        <Link className="ml-auto underline" to={`/projects/${projectId}`}>Project workspace</Link>
      </div>
      <Outlet />
    </section>
  );
}
