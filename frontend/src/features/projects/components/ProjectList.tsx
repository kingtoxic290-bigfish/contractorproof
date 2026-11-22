import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Card } from "../../../components/ui/Card";
import { StateLabel } from "../../shared/StateLabel";
import { projectLifecycleLabel, type PublicProject } from "../types";

export function ProjectList({ records }: { records: PublicProject[] }) {
  return (
    <ul className="grid gap-4">
      {records.map((record) => {
        const { id, name, contractStatus, lifecycleStatus, contractorName, contractorCrbRegistrationNumber, clientName } = record;
        const statusLabel = lifecycleStatus ? projectLifecycleLabel(lifecycleStatus) : contractStatus ?? "Project recorded";
        return (
          <li key={id}>
            <Card>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <Link
                    to={`/projects/${encodeURIComponent(id)}`}
                    className="block font-serif text-2xl font-semibold leading-snug text-stone-900 underline decoration-stone-300 underline-offset-4 hover:text-ms-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                  >
                    {name}
                  </Link>
                  <p className="mt-2 text-sm text-stone-700">
                    Contractor: <span className="font-semibold text-stone-900">{contractorName}</span>
                  </p>
                  <p className="mt-1 text-sm text-stone-600">
                    Client: <span className="font-medium text-stone-700">{clientName ?? "Not provided"}</span>
                  </p>
                  {contractorCrbRegistrationNumber ? (
                    <p className="mt-1 text-sm text-stone-600">CRB {contractorCrbRegistrationNumber}</p>
                  ) : null}
                </div>

                <Link
                  to={`/projects/${encodeURIComponent(id)}`}
                  className="inline-flex shrink-0 items-center gap-1.5 self-start rounded-md bg-ms-primary px-3 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                >
                  View project
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-stone-200 pt-4">
                <span className="text-sm font-medium text-stone-600">Progress</span>
                <StateLabel value={statusLabel} className="text-sm px-2.5 py-1" />
              </div>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}