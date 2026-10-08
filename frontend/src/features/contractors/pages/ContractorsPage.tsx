import { PageHeader } from "../../../components/ui/PageHeader";
import { ContractorDiscoveryForm } from "../components/ContractorDiscoveryForm";

export function ContractorsPage() {
  return (
    <section className="space-y-6">
      <PageHeader
        title="Find a Contractor"
        description="Search using the contractor's name or CRB Registration Number, then review their recorded Contractor Passport."
      />
      <ContractorDiscoveryForm />
    </section>
  );
}
