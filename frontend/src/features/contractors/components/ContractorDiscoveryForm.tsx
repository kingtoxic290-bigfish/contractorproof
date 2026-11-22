import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/feedback/ErrorState";
import { LoadingState } from "../../../components/feedback/LoadingState";
import { EmptyState } from "../../../components/feedback/EmptyState";
import { ContractorSummary } from "./ContractorSummary";
import { useContractorDiscovery } from "../hooks/useContractorDiscovery";
import { useTranslation } from "react-i18next";

/**
 * Contractor discovery.
 *
 * Searches only recorded MjengoSmart contractor records. The CRB number is
 * a regulatory identifier, not a live CRB lookup or verification result.
 */
export function ContractorDiscoveryForm() {
  const { t } = useTranslation();
  // The public landing page hands the number over as a query parameter, so a
  // visitor does not have to retype it. As with the contractor preselect on
  // project creation, this is only a form default: the search still runs when
  // the client submits, and nothing is looked up from the URL alone.
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("q") ?? searchParams.get("crb") ?? "");
  const { status, records, error, lastQuery, search, reset } = useContractorDiscovery();

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const trimmed = searchTerm.trim();
    if (!trimmed) {
      return;
    }
    void search(trimmed);
  }

  return (
    <Card
      title={t("contractors.findContractor")}
      description={t("contractors.discoveryDescription")}
      icon={Search}
    >
      <form className="flex flex-col gap-3 sm:flex-row sm:items-end" onSubmit={onSubmit}>
        <label className="block min-w-0 flex-1 text-base" htmlFor="contractor-search">
          <span className="mb-1.5 block font-semibold text-stone-800">{t("contractors.searchUsingNameOrCrb")}</span>
          <input
            id="contractor-search"
            name="search"
            placeholder={t("contractors.searchPlaceholder")}
            className="w-full rounded-md border border-stone-300 px-4 py-3 text-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            autoComplete="off"
            required
          />
        </label>
        <Button type="submit" disabled={status === "pending"} className="h-12 px-6 text-base">
          {status === "pending" ? t("contractors.searching") : t("contractors.search")}
        </Button>
      </form>

      <div className="mt-4">
        {status === "pending" ? <LoadingState message={t("contractors.searchingContractorRecords")} /> : null}
        {status === "error" || status === "forbidden" || status === "unauthorized" ||
        status === "unavailable" ? (
          <ErrorState
            message={error ?? t("contractors.couldNotRunSearch")}
            onRetry={() => void search(searchTerm.trim())}
          />
        ) : null}

        {status === "empty" || status === "notfound" ? (
          <EmptyState
            title={t("contractors.noMatchingContractor")}
            description={t("contractors.noMatchingContractorDescription", { query: lastQuery ?? searchTerm.trim() })}
          />
        ) : null}

        {status === "idle" ? (
          <p className="text-sm text-stone-600">
            {t("contractors.enterNameOrCrb")}
          </p>
        ) : null}

        {status === "success" ? (
          <ul className="grid gap-4">
            {records.map((record) => (
              <li key={record.id}>
                <ContractorSummary
                  contractor={record}
                  actions={
                    <Link
                      to={`/contractors/${encodeURIComponent(record.id)}/passport`}
                      className="inline-flex min-h-11 items-center justify-center rounded-md bg-ms-primary px-4 py-2 text-base font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                    >
                      {t("contractors.viewContractorPassport")}
                    </Link>
                  }
                />
              </li>
            ))}
          </ul>
        ) : null}

        {status === "success" ? (
          <p className="mt-3 text-sm text-stone-600">
            {t("contractors.nextStepReviewPassport")}
          </p>
        ) : null}

        {status === "success" || status === "empty" || status === "notfound" ? (
          <p className="mt-3">
            <button
              type="button"
              className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
              onClick={reset}
            >
              {t("contractors.clearSearch")}
            </button>
          </p>
        ) : null}

        {status === "empty" || status === "notfound" ? (
          <p className="mt-3 text-sm text-stone-600">
            {t("contractors.currentlySearchesRecorded")}
          </p>
        ) : null}
      </div>
    </Card>
  );
}