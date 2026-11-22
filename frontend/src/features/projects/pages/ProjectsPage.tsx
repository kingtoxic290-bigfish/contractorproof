import { Link } from "react-router-dom";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { QueryPanel } from "../../shared/QueryPanel";
import { NestLookupForm } from "../components/NestLookupForm";
import { ProjectList } from "../components/ProjectList";
import { useProjects } from "../hooks/useProjects";

export function ProjectsPage() {
  const { status, records, error, retry } = useProjects();
  const { hasRole } = useAuth();
  const canCreateProject = hasRole("CLIENT", "ADMIN");
  const isContractor = hasRole("CONTRACTOR");
  const isClient = hasRole("CLIENT");
  const isAdmin = hasRole("ADMIN");
  const isReviewer = hasRole("AUDITOR", "PROCUREMENT_OFFICER");

  const emptyTitle = isContractor
    ? "No projects assigned to you yet."
    : isClient
      ? "No projects yet."
      : isReviewer
        ? "No projects available for review."
        : "No projects available.";
  const emptyDescription = isContractor
    ? "Projects assigned to you by clients will appear here."
    : isClient
      ? "Create your first project to begin assigning contractors."
      : isReviewer
        ? "Projects within your authorized review scope will appear here."
        : "No projects are available to this account.";

  return (
    <section className="space-y-6">
      <PageHeader
        title={isContractor ? "My Assigned Projects" : "Projects"}
        description={isContractor
          ? "Open a project, review the active milestone, and submit the work evidence required for that stage."
          : isClient
            ? "Review active projects and move directly to the next milestone decision."
            : isAdmin
              ? "Review project activity, contractor assignments, and milestone progress."
              : "Projects available within your authorized oversight scope."}
        actions={
          canCreateProject ? (
            <Link
              to="/projects/new"
              className="inline-flex items-center justify-center rounded-md bg-ms-primary px-3.5 py-2 text-sm font-semibold text-white transition-colors hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              New project
            </Link>
          ) : null
        }
      />
      <QueryPanel
        status={status}
        error={error}
        onRetry={() => void retry()}
        loadingMessage="Loading project information..."
        emptyTitle={emptyTitle}
        emptyDescription={emptyDescription}
      >
        <ProjectList records={records} />
      </QueryPanel>
      {canCreateProject ? <NestLookupForm /> : null}
    </section>
  );
}
