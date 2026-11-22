import { useState } from "react";
import { Link } from "react-router-dom";
import { Plus, UserPlus } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { ErrorState } from "../../../components/feedback/ErrorState";
import { userFacingError } from "../../../services/api/errors";
import { assignProjectContractor } from "../../projects/api/projectsApi";
import { useProjects } from "../../projects/hooks/useProjects";
import { useTranslation } from "react-i18next";

/**
 * CLIENT action taken from a Contractor Passport.
 *
 * The next step of the discovery flow is selection: the contractor chosen here is
 * carried forward by the existing routes, PATCH /projects/:id/contractor for a
 * project that already exists, and POST /projects with the contractor preselected
 * for a new one. No separate assignment or invitation rule is introduced here,
 * and the client never has to supply an internal contractor identifier.
 */
export function SelectContractorPanel({
  contractor,
}: {
  contractor: { id: string; legalName: string; crbRegistrationNumber?: string | null };
}) {
  const { t } = useTranslation();
  const projects = useProjects();
  const [projectId, setProjectId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [assignedProjectId, setAssignedProjectId] = useState<string | null>(null);

  const assignable = projects.records.filter((project) => project.contractorId !== contractor.id);
  // Only claim there is nothing to assign once the list has actually loaded.
  // Otherwise a failed request reads as "you own no projects".
  const projectsLoaded = projects.status === "success" || projects.status === "empty";
  // Name plus CRB Registration Number in one string: the selection the client
  // makes is recognisable without exposing any internal contractor identifier.
  const selectedLabel = contractor.crbRegistrationNumber
    ? `${contractor.legalName} · ${t("contractors.crbRegistrationNumber")} ${contractor.crbRegistrationNumber}`
    : `${contractor.legalName} · ${t("contractors.crbRegistrationNumber")} ${t("contractors.notProvided")}`;

  async function submit() {
    if (!projectId) {
      return;
    }
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const updated = await assignProjectContractor(projectId, contractor.id);
      setAssignedProjectId(updated.id);
      setMessage(`${updated.name} ${t("contractors.isNowAssignedTo")} ${contractor.legalName}.`);
    } catch (cause) {
      setError(userFacingError(cause, t("contractors.couldNotAssign")));
    } finally {
      setSubmitting(false);
    }
  }


  return (
    <section aria-labelledby="select-contractor-heading" className="space-y-4">
      <div>
        <h2
          id="select-contractor-heading"
          className="flex items-center gap-2 font-serif text-xl text-stone-900"
        >
          <UserPlus className="h-5 w-5" aria-hidden="true" /> {t("contractors.selectContractor")}
        </h2>
        <p className="mt-1 text-sm text-stone-600">
          {t("contractors.selectedContractor")}{" "}
          <span className="font-medium text-stone-900">{selectedLabel}</span>. {t("contractors.identityCarriedIntoProject")}
        </p>
        <p className="mt-1 text-sm text-stone-600">
          {t("contractors.createOrAssignProject")}
        </p>
      </div>

      <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
        <h3 className="text-sm font-semibold text-stone-900">{t("contractors.createProject")}</h3>
        <p className="mt-1 text-sm text-stone-600">
          {t("contractors.contractorCarriedIntoForm")}
        </p>
        <p className="mt-3">
          <Link
            to={`/projects/new?contractorId=${encodeURIComponent(contractor.id)}`}
            className="inline-flex items-center gap-2 rounded-md bg-ms-primary px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            <Plus className="h-4 w-4" aria-hidden="true" /> {t("contractors.createNewProjectWithContractor")}
          </Link>
        </p>
      </div>

      <div>
        <h3 className="text-sm font-semibold text-stone-900">{t("contractors.assignToExistingProject")}</h3>
        <p className="mt-1 text-sm text-stone-600">
          {t("contractors.reassignProjectYouOwn")}
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block min-w-0 flex-1 text-sm" htmlFor={`assign-to-project-${contractor.id}`}>
          <span className="mb-1 block font-medium text-stone-800">{t("contractors.project")}</span>
          <select
            id={`assign-to-project-${contractor.id}`}
            value={projectId}
            onChange={(event) => {
              setProjectId(event.target.value);
              setMessage(null);
              setError(null);
            }}
            disabled={submitting || assignable.length === 0 || !projectsLoaded}
            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            <option value="">
              {projectsLoaded
                ? assignable.length === 0
                  ? t("contractors.noProjectAvailableToAssign")
                  : t("contractors.selectAProject")
                : t("contractors.projectsNotLoaded")}
            </option>
            {assignable.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name} · {project.contractorName}
              </option>
            ))}
          </select>
        </label>
        <Button
          type="button"
          variant="secondary"
          disabled={submitting || !projectId}
          onClick={() => void submit()}
        >
          {submitting ? t("contractors.assigning") : t("contractors.assignToProject")}
        </Button>
      </div>

      {projects.status === "error" || projects.status === "forbidden" ||
        projects.status === "unauthorized" || projects.status === "unavailable" ? (
        <ErrorState message={projects.error ?? t("contractors.projectsCouldNotBeLoaded")} onRetry={() => void projects.retry()} />
      ) : null}
      {projects.status === "loading" ? (
        <p className="text-sm text-stone-600">{t("contractors.loadingProjects")}</p>
      ) : null}
      {projectsLoaded && assignable.length === 0 ? (
        <p className="text-sm text-stone-600">
          {t("contractors.noProjectCanTakeAssignment")}
        </p>
      ) : null}
      {error ? <ErrorState message={error} /> : null}
      {message ? (
        <p className="text-sm font-medium text-emerald-800" role="status">
          {message}
        </p>
      ) : null}
      {assignedProjectId ? (
        <Link to={`/projects/${encodeURIComponent(assignedProjectId)}`} className="inline-flex text-sm font-semibold text-ms-primary underline underline-offset-2">
          {t("contractors.continueToProjectAndSendInvitation")}
        </Link>
      ) : null}
    </section>
  );
}