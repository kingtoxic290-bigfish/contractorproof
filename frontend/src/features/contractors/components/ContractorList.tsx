import { Link } from "react-router-dom";
import { ContractorSummary } from "./ContractorSummary";
import type { PublicContractor } from "../types";

export function ContractorList({ records }: { records: PublicContractor[] }) {
  return (
    <ul className="grid gap-4">
      {records.map((record) => (
        <li key={record.id}>
          <ContractorSummary
            contractor={record}
            actions={
              <>
                <Link
                  to={`/contractors/${encodeURIComponent(record.id)}`}
                  className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                >
                  View contractor
                </Link>
                <Link
                  to={`/contractors/${encodeURIComponent(record.id)}/passport`}
                  className="inline-flex min-h-11 items-center justify-center rounded-md bg-ms-primary px-4 py-2 text-base font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                >
                  Open Contractor Passport
                </Link>
              </>
            }
          />
        </li>
      ))}
    </ul>
  );
}
