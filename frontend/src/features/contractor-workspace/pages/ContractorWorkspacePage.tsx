import { Link } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Card } from "../../../components/ui/Card";
import { useAuth } from "../../../hooks/useAuth";

export function ContractorWorkspacePage() {
  const { user } = useAuth();
  void user;
  return (
    <section className="space-y-6">
      <PageHeader title="Contractor Workspace" description="Private contractor overview with projects, workforce, BOQ, procurement." />
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <h3 className="font-semibold">Projects</h3>
          <p className="text-sm text-stone-600">Manage your projects</p>
          <Link to="/projects" className="mt-2 inline-block text-sm underline">View projects</Link>
        </Card>
        <Card>
          <h3 className="font-semibold">Workforce</h3>
          <p className="text-sm text-stone-600">Workers, assignments, attendance, tasks</p>
          <Link to="/projects" className="mt-2 inline-block text-sm underline">Manage via projects</Link>
        </Card>
        <Card>
          <h3 className="font-semibold">BOQ</h3>
          <p className="text-sm text-stone-600">BOQ builder, templates, approvals, variations</p>
          <Link to="/projects" className="mt-2 inline-block text-sm underline">Manage via projects</Link>
        </Card>
        <Card>
          <h3 className="font-semibold">Procurement</h3>
          <p className="text-sm text-stone-600">Requests, quotations, purchases, deliveries</p>
          <Link to="/projects" className="mt-2 inline-block text-sm underline">Manage via projects</Link>
        </Card>
      </div>
    </section>
  );
}
