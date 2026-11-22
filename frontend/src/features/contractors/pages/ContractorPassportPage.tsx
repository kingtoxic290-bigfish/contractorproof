import { ArrowLeft, ContactRound } from "lucide-react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { QueryPanel } from "../../shared/QueryPanel";
import { StateLabel } from "../../shared/StateLabel";
import { useAuth } from "../../../hooks/useAuth";
import { formatDateTime } from "../../../utils/format";
import { SelectContractorPanel } from "../components/SelectContractorPanel";
import { useContractorPassport, useOwnContractorPassport } from "../hooks/useContractorPassport";
import type { Counters, ContractorPassport, ContractorPassportProject } from "../types";
import { projectLifecycleLabel } from "../../projects/types";
import { milestoneStatusLabel } from "../../milestones/components/MilestoneExecutionSummary";

const OWN_PASSPORT_PATH = "/contractors/me/passport";

function CountList({ title, counts }: { title: string; counts: Counters }) {
  const entries = Object.entries(counts);
  return (
    <div className="min-w-0">
      <p className="text-sm font-semibold uppercase tracking-wide text-stone-600">{title}</p>
      {entries.length === 0 ? (
        <p className="mt-1 text-sm text-stone-600">Not provided</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
          {entries.map(([label, value]) => (
            <li key={label} className="text-base text-stone-900">
              <span className="font-semibold tabular-nums">{value}</span>{" "}
              <span className="text-stone-600">{label.replace(/_/g, " ").toLowerCase()}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function PassportIdentity({ passport }: { passport: ContractorPassport }) {
  const { contractor, crbRegistrations } = passport;
  const linkedAccount = contractor.account;
  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 border-b border-stone-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <p className="text-sm font-semibold uppercase tracking-wide text-stone-600">Contractor</p>
          <h2 className="mt-2 break-words font-serif text-4xl font-semibold leading-tight text-stone-950 sm:text-5xl">
            {contractor.legalName}
          </h2>
          <p className="mt-4 text-sm font-semibold text-stone-600">CRB Registration Number</p>
          <p className="mt-1 break-all font-mono text-2xl font-semibold text-stone-900">
            {contractor.crbRegistrationNumber ?? "Not provided"}
          </p>
        </div>
        <div className="shrink-0">
          <p className="mb-1.5 text-sm font-semibold text-stone-600">Recorded CRB status</p>
          <StateLabel value={contractor.crbStatus ?? "Not checked"} />
        </div>
      </div>
      <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">Contractor type</dt>
          <dd className="mt-1 break-words text-base text-stone-900">{contractor.crbType ?? "Not provided"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">Class</dt>
          <dd className="mt-1 break-words text-base text-stone-900">{contractor.crbClass ?? "Not provided"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">Category</dt>
          <dd className="mt-1 break-words text-base text-stone-900">{contractor.crbCategory ?? "Not provided"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">CRB check source</dt>
          <dd className="mt-1 break-words text-base text-stone-900">{contractor.crbSource ?? "Not checked"}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">CRB last verified</dt>
          <dd className="mt-1 break-words text-base text-stone-900">
            {formatDateTime(contractor.crbLastVerifiedAt) ?? "Not checked"}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-sm font-semibold text-stone-600">ContractorProof account</dt>
          <dd className="mt-1 break-words text-base text-stone-900">
            {linkedAccount?.role
              ? `${linkedAccount.role} · registered ${
                  formatDateTime(linkedAccount.registeredAt) ?? linkedAccount.registeredAt
                }`
              : "Not disclosed"}
          </dd>
        </div>
      </dl>

      <div className="border-t border-stone-200 pt-4">
        <h3 className="text-lg font-semibold text-stone-900">
          CRB registration checks ({crbRegistrations.checkCount})
        </h3>
        <p className="mt-1 text-base text-stone-600">
          Recorded outcomes of checks run against a CRB source. These are states reported by the
          source, not judgements about the contractor.
        </p>
        {crbRegistrations.history.length === 0 ? (
          <p className="mt-2 text-base text-stone-600">No CRB check has been recorded.</p>
        ) : (
          <ol className="mt-3 grid gap-2">
            {crbRegistrations.history.map((check) => (
              <li key={check.id} className="break-words border-b border-stone-100 pb-2 text-base last:border-0">
                <span className="font-mono text-sm text-stone-900">{check.registrationReference}</span>
                {" · "}
                <span className="font-semibold text-stone-900">{check.status}</span>
                {" · "}
                <span className="text-stone-600">{check.source}</span>
                {" · "}
                <span className="text-stone-600">{formatDateTime(check.checkedAt) ?? check.checkedAt}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  );
}

function PassportTotals({ passport }: { passport: ContractorPassport }) {
  const { totals, scope } = passport;
  return (
    <div className="space-y-5">
      <dl className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wide text-stone-500">Projects recorded</dt>
          <dd className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">{totals.projects}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wide text-stone-500">All milestones verified</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">
            {totals.projectsWithAllMilestonesVerified}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wide text-stone-500">With unverified milestones</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">
            {totals.projectsWithUnverifiedMilestones}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs uppercase tracking-wide text-stone-500">Without milestones</dt>
            <dd className="mt-1 text-3xl font-semibold tabular-nums text-stone-900">
            {totals.projectsWithoutMilestones}
          </dd>
        </div>
      </dl>

      <div className="grid gap-4 border-t border-stone-200 pt-5 sm:grid-cols-3">
        <CountList title="Milestones" counts={totals.milestones} />
        <CountList title="Evidence records" counts={totals.evidence} />
        <CountList title="Client decisions" counts={totals.attestations} />
      </div>

      <details className="border-t border-stone-200 pt-4">
        <summary className="cursor-pointer font-medium text-stone-700">Verification and audit totals</summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <CountList title="Verification outcomes" counts={totals.verification} />
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">Blockchain proof events</p>
            <p className="mt-1 text-base text-stone-900"><span className="font-semibold tabular-nums">{totals.blockchainProofs.total}</span> <span className="text-stone-600">({totals.blockchainProofs.confirmed} confirmed, {totals.blockchainProofs.pending} pending)</span></p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">Projects with withheld detail</p>
            <p className="mt-1 text-base tabular-nums text-stone-900">{scope.withheldProjectDetailCount}</p>
          </div>
          <div>
            <p className="text-xs uppercase tracking-wide text-stone-500">Passport scope</p>
            <p className="mt-1 text-base text-stone-900">{scope.isOwnPassport ? "Your own passport" : `Viewed as ${scope.viewerRole}`}</p>
          </div>
        </div>
      </details>

      <p className="border-t border-stone-200 pt-5 text-sm text-stone-600">
        {scope.milestoneCompletionBasis} {scope.verifiedHistoryBasis ?? ""} This passport presents
        recorded facts. It contains no rating, score, ranking or recommendation.
      </p>
    </div>
  );
}

function ProjectCard({ project }: { project: ContractorPassportProject }) {
  const verifiedMilestones = project.milestoneStatus.byStatus.VERIFIED ?? 0;
  return (
    <Card>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="break-words font-serif text-xl font-semibold text-stone-900">{project.name}</h3>
          <p className="mt-1 break-words text-sm text-stone-600">
            Project reference: {project.nestContractReference ?? project.ocid ?? "Not provided"}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <StateLabel value={project.lifecycleStatus ? projectLifecycleLabel(project.lifecycleStatus) : "Status unavailable"} />
            <span className="text-sm text-stone-700">
              {verifiedMilestones} of {project.milestoneStatus.total} milestones verified
            </span>
          </div>
        </div>
        <Link
          to={`/passports/${encodeURIComponent(project.id)}`}
          className="shrink-0 inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-base font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          View project
        </Link>
      </div>

      <details className="mt-4 border-t border-stone-200 pt-3">
        <summary className="cursor-pointer text-sm font-medium text-stone-700">Technical &amp; Audit Details</summary>
        <div className="mt-4 space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div><dt className="text-xs uppercase tracking-wide text-stone-500">Project reference</dt><dd className="mt-1 break-all font-mono text-xs text-stone-800">{project.nestContractReference ?? project.ocid ?? "Not provided"}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-stone-500">Client</dt><dd className="mt-1 break-words text-sm text-stone-900">{project.clientVisible ? (project.clientName ?? "Not provided") : "Withheld — another client's project"}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-stone-500">Contract status</dt><dd className="mt-1 break-words text-sm text-stone-900">{project.contractStatus ?? "Not provided"}</dd></div>
            <div><dt className="text-xs uppercase tracking-wide text-stone-500">Contract dates</dt><dd className="mt-1 break-words text-sm text-stone-900">{project.contractStartDate ?? "Not provided"}{project.contractEndDate ? ` – ${project.contractEndDate}` : ""}</dd></div>
          </dl>

          <div className="grid gap-3 border-t border-stone-200 pt-4 sm:grid-cols-2 lg:grid-cols-4">
            <CountList title="Milestone status" counts={project.milestoneStatus.byStatus} />
            <CountList title="Evidence status" counts={project.evidence.byStatus} />
            <CountList title="Client evaluations" counts={project.attestations} />
            <CountList title="Verification outcomes" counts={project.verification} />
          </div>

          <div className="border-t border-stone-200 pt-4">
            <h4 className="text-sm font-semibold text-stone-900">Milestones ({project.milestoneStatus.total})</h4>
            {project.milestoneStatus.total === 0 ? (
              <p className="mt-1 text-sm text-stone-600">No milestones are recorded.</p>
            ) : (
              <ul className="mt-2 grid gap-2">
                {project.milestones.map((milestone) => (
                  <li key={milestone.id} className="min-w-0 break-words text-sm">
                    <span className="font-medium text-stone-900">{milestone.name}</span>
                    {" · "}<span className="text-stone-700">{milestoneStatusLabel(milestone.status)}</span>
                    {" · "}<span className="text-stone-600">{milestone.evidence.total} evidence records</span>
                    {Object.values(milestone.evidence.attestations).some((count) => count > 0) ? (
                      <span className="text-stone-600">{" · "}{milestone.evidence.attestations.APPROVED ?? 0} approved, {milestone.evidence.attestations.REJECTED ?? 0} rejected evaluations</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </details>
    </Card>
  );
}

function ProjectGroup({
  heading,
  description,
  basis,
  projects,
  emptyMessage,
}: {
  heading: string;
  description: string;
  basis?: string;
  projects: ContractorPassportProject[];
  emptyMessage: string;
}) {
  return (
    <section aria-label={heading} className="space-y-3">
      <div>
        <h3 className="font-serif text-xl font-semibold text-stone-900">{heading}</h3>
        <p className="mt-1 text-sm text-stone-600">{description}</p>
        {basis ? <p className="mt-1 text-sm text-stone-500">{basis}</p> : null}
      </div>
      {projects.length === 0 ? (
        <p className="text-sm text-stone-600">{emptyMessage}</p>
      ) : (
        <ul className="grid gap-4">
          {projects.map((project) => (
            <li key={project.id}>
              <ProjectCard project={project} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PassportProjects({ passport }: { passport: ContractorPassport }) {
  if (passport.projects.length === 0) {
    return (
      <p className="text-sm text-stone-600">
        No project history has been recorded for this contractor.
      </p>
    );
  }

  const completedHistory = passport.projects.filter((project) =>
    project.lifecycleStatus === "COMPLETED" && project.milestoneStatus.allVerified,
  );
  const activeProjects = passport.projects.filter((project) =>
    project.lifecycleStatus !== undefined && project.lifecycleStatus !== "COMPLETED",
  );
  const unclassifiedProjects = passport.projects.filter((project) =>
    project.lifecycleStatus === undefined ||
    (project.lifecycleStatus === "COMPLETED" && !project.milestoneStatus.allVerified),
  );

  return (
    <div className="grid gap-8">
      <ProjectGroup
        heading="Completed verified project history"
        description="Projects recorded as completed after all recorded milestones were verified."
        projects={completedHistory}
        emptyMessage="No completed project has been recorded in verified history yet."
      />
      <ProjectGroup
        heading="Current / active projects"
        description="Projects whose recorded lifecycle is not yet completed."
        projects={activeProjects}
        emptyMessage="No project is currently active."
      />
      <ProjectGroup
        heading="Project history with incomplete lifecycle data"
        description="The Passport projection does not provide enough lifecycle information to classify these records as active or completed."
        projects={unclassifiedProjects}
        emptyMessage="All project records have a classifiable lifecycle state."
      />
    </div>
  );
}

export function ContractorPassportPage() {
  const { contractorId } = useParams();
  const { pathname } = useLocation();
  const { hasRole } = useAuth();
  // "/contractors/me/passport" is a literal route, so it carries no route param.
  const own = contractorId ? false : pathname.endsWith(OWN_PASSPORT_PATH);
  // Both hooks are always called so the rule of hooks holds; only the enabled
  // one issues a request.
  const ownPassport = useOwnContractorPassport(own);
  const selectedPassport = useContractorPassport(own ? undefined : contractorId);
  const passport = own ? ownPassport : selectedPassport;
  const canSelect = hasRole("CLIENT", "ADMIN");

  return (
    <section className="space-y-6">
      <PageHeader
        title={own ? "My Contractor Passport" : "Contractor Passport"}
        description="Recorded identity, registration, project execution and proof history. This passport presents factual history so you can make the decision. It contains no score, rating or recommendation."
        icon={ContactRound}
      />

      <Link
        to={own ? "/projects" : "/contractors"}
        className="inline-flex items-center gap-2 text-sm font-semibold text-ms-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        {own ? "Back to my assigned projects" : "Back to contractors"}
      </Link>

      <QueryPanel
        status={passport.status}
        error={passport.error}
        onRetry={() => void passport.retry()}
        loadingMessage="Loading contractor passport..."
      >
        {passport.data ? (
          <div className="space-y-6">
            <Card title="Registration and identity" description="Recorded contractor and CRB registration fields. ContractorProof does not replace CRB registration.">
              <PassportIdentity passport={passport.data} />
            </Card>

            <Card title="Recorded history" description="Counts derived from the projects, milestones, evidence, evaluations and proof events stored for this contractor.">
              <PassportTotals passport={passport.data} />
            </Card>

            <section aria-label="Project history" className="space-y-3">
              <div>
                <h2 className="font-serif text-xl text-stone-900">Project history</h2>
                <p className="mt-1 text-sm text-stone-600">
                  Completed verified work and current projects, separated by the project lifecycle record.
                </p>
              </div>
              <PassportProjects passport={passport.data} />
            </section>

            {canSelect && !own ? (
              <Card>
                <SelectContractorPanel
                  contractor={{
                    id: passport.data.contractor.id,
                    legalName: passport.data.contractor.legalName,
                    crbRegistrationNumber: passport.data.contractor.crbRegistrationNumber,
                  }}
                />
              </Card>
            ) : null}
          </div>
        ) : null}
      </QueryPanel>
    </section>
  );
}