import { useEffect, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  Building2,
  Clock3,
  FileCheck2,
  Flag,
  Link2,
  Plus,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { Link } from "react-router-dom";
import { EmptyState } from "../components/feedback/EmptyState";
import { ErrorState } from "../components/feedback/ErrorState";
import { LoadingState } from "../components/feedback/LoadingState";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { ContractorDiscoveryForm } from "../features/contractors/components/ContractorDiscoveryForm";
import { useAuth } from "../hooks/useAuth";
import { ApiError } from "../services/api/errors";
import { loadDashboard } from "./dashboardApi";
import {
  formatDashboardDate,
  getDashboardAttention,
  getDashboardSummary,
  getRecentActivity,
} from "./dashboard.utils";
import {
  VERIFICATION_STATES,
  type DashboardProjectPassport,
  type VerificationState,
} from "./dashboard.types";

type DashboardState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "loaded"; passports: DashboardProjectPassport[] };

function dashboardErrorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return "Your sign-in session has expired. Sign in again to load dashboard records.";
    }
    if (error.status === 403) {
      return "You are signed in, but this account does not have access to dashboard records.";
    }
    if (error.status === 404) {
      return "Dashboard records were not found.";
    }
    if (error.status >= 500) {
      return "The ContractorProof service could not load dashboard records. Please try again.";
    }
  }
  if (error instanceof TypeError) {
    return "We couldn't reach the ContractorProof service. Check the connection and try again.";
  }
  return "Dashboard records are currently unavailable. Please try again.";
}

function CountCard({ title, count, icon: Icon }: { title: string; count: number; icon: LucideIcon }) {
  return (
    <Card icon={Icon} className="!p-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-500">{title}</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-stone-900">
            {new Intl.NumberFormat().format(count)}
          </p>
        </div>
      </div>
    </Card>
  );
}

function VerificationCount({ status, count }: { status: VerificationState; count: number }) {
  const config = {
    MATCH: { tone: "border-green-800 bg-green-50 text-green-900", icon: BadgeCheck },
    MISMATCH: { tone: "border-red-800 bg-red-50 text-red-900", icon: AlertTriangle },
    PENDING: { tone: "border-amber-800 bg-amber-50 text-amber-950", icon: Clock3 },
    UNAVAILABLE: { tone: "border-stone-500 bg-stone-100 text-stone-800", icon: ShieldCheck },
  }[status];
  const Icon = config.icon;

  return (
    <div className="flex items-center justify-between gap-4 border-b border-stone-200 py-3 last:border-b-0">
      <span className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-semibold ${config.tone}`}>
        <Icon aria-hidden="true" className="h-3.5 w-3.5" />
        <span>{status}</span>
      </span>
      <span className="font-semibold tabular-nums text-stone-900">
        {new Intl.NumberFormat().format(count)}
      </span>
    </div>
  );
}

function projectWorkflow(passport: DashboardProjectPassport, role: string) {
  const currentMilestone = passport.milestones.find((milestone) => milestone.status !== "VERIFIED");
  const isAwaitingReview = currentMilestone?.status === "PENDING_VERIFICATION";
  const currentState = currentMilestone
    ? currentMilestone.status === "PENDING_VERIFICATION"
      ? "Evidence submitted"
      : currentMilestone.status === "IN_PROGRESS"
        ? "In progress"
        : "Not started"
    : passport.milestones.length > 0
      ? "All recorded milestones are verified"
      : "No milestones yet";

  if (role === "CLIENT" && isAwaitingReview && currentMilestone) {
    return {
      currentMilestone,
      currentState,
      actionLabel: "Review Evidence",
      actionHref: `/milestones/${encodeURIComponent(currentMilestone.id)}/review`,
    };
  }
  if (role === "CONTRACTOR" && currentMilestone) {
    return {
      currentMilestone,
      currentState,
      actionLabel: currentMilestone.status === "IN_PROGRESS" ? "Submit Evidence" : "Open Milestone",
      actionHref: currentMilestone.status === "IN_PROGRESS"
        ? `/evidence?projectId=${encodeURIComponent(passport.project.id)}&milestoneId=${encodeURIComponent(currentMilestone.id)}`
        : `/milestones/${encodeURIComponent(currentMilestone.id)}`,
    };
  }
  return {
    currentMilestone,
    currentState,
    actionLabel: "Open Project",
    actionHref: `/projects/${encodeURIComponent(passport.project.id)}`,
  };
}

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const [state, setState] = useState<DashboardState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setState({ status: "loading" });
    loadDashboard()
      .then((passports) => {
        if (active) setState({ status: "loaded", passports });
      })
      .catch((error: unknown) => {
        if (active) setState({ status: "error", message: dashboardErrorMessage(error) });
      });
    return () => {
      active = false;
    };
  }, [reloadKey]);

  return (
    <section>
      <PageHeader
        title={user?.role === "CONTRACTOR"
          ? "Contractor Work Dashboard"
          : user?.role === "CLIENT"
            ? "Project Management Dashboard"
              : user?.role === "ADMIN"
                ? "Admin Dashboard"
                : "Operations Dashboard"}
        description={user?.role === "CONTRACTOR"
          ? "Assigned projects, evidence, and verification activity for your contractor account."
          : user?.role === "CLIENT"
            ? "Projects you own, assigned contractors, and review activity."
              : user?.role === "ADMIN"
                ? "System-wide project, contractor, verification, and proof activity."
                : "Accessible project, verification, and proof activity."}
        actions={hasRole("CLIENT", "ADMIN") ? (
          <Link
            to="/projects/new"
            className="inline-flex items-center gap-2 rounded-lg bg-[#0f3d3a] px-4 py-2.5 text-base font-semibold text-white hover:bg-[#0d3331] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
          >
            <Plus className="h-5 w-5" aria-hidden="true" /> Create Project
          </Link>
        ) : null}
      />

      {state.status === "loading" ? <LoadingState message="Loading project evidence and verification records..." /> : null}
      {state.status === "error" ? (
        <ErrorState message={state.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}
      {user?.role === "CLIENT" ? <ContractorDiscoveryForm /> : null}
      {state.status === "loaded" ? <DashboardContent passports={state.passports} role={user?.role ?? "ADMIN"} /> : null}
    </section>
  );
}

function DashboardContent({ passports, role }: { passports: DashboardProjectPassport[]; role: string }) {
  const summary = getDashboardSummary(passports);
  const activities = getRecentActivity(passports);
  const attention = getDashboardAttention(passports);
  const contractorCount = new Set(passports.map((passport) => passport.contractor.id)).size;
  const counts = role === "CONTRACTOR"
    ? [
        { title: "Assigned projects", count: summary.projectCount, icon: Building2 },
        { title: "Milestones in progress", count: summary.inProgressMilestoneCount, icon: Flag },
        { title: "Evidence under client review", count: summary.pendingEvidenceCount, icon: FileCheck2 },
        { title: "Evidence awaiting a result", count: summary.verificationCounts.PENDING, icon: Clock3 },
      ]
    : role === "CLIENT"
      ? [
          { title: "Active projects", count: summary.activeProjectCount, icon: Building2 },
          { title: "Assigned contractors", count: contractorCount, icon: BadgeCheck },
          { title: "Evidence awaiting your review", count: summary.pendingEvidenceCount, icon: FileCheck2 },
          { title: "Evidence awaiting a result", count: summary.verificationCounts.PENDING, icon: Clock3 },
        ]
      : [
          { title: "Projects", count: summary.projectCount, icon: Building2 },
          { title: "Contractors", count: contractorCount, icon: BadgeCheck },
          { title: "Milestones", count: summary.milestoneCount, icon: Flag },
          { title: "Evidence awaiting review", count: summary.pendingEvidenceCount, icon: FileCheck2 },
          { title: "Verification events", count: summary.verificationCount, icon: ShieldCheck },
        ];
  const projectTitle = role === "CONTRACTOR" ? "My assigned projects" : role === "CLIENT" ? "My projects" : "Projects";
  const emptyProjectTitle = role === "CONTRACTOR" ? "No projects have been assigned to you yet." : role === "CLIENT" ? "No projects yet." : "No projects available.";
  const emptyProjectDescription = role === "CONTRACTOR"
    ? "Projects assigned by a client will appear here."
    : role === "CLIENT"
      ? "Search by contractor name or CRB Registration Number, review the Contractor Passport, then invite the contractor to a project."
      : "No projects are accessible to this account.";
  const showContractorColumn = role !== "CONTRACTOR";
  const showProofOverview = role !== "CONTRACTOR" && role !== "CLIENT";
  const showTechnicalOverview = role === "ADMIN" || role === "AUDITOR" || role === "PROCUREMENT_OFFICER";

  return (
    <div className="space-y-6">
      {(role === "CLIENT" || role === "ADMIN") && attention.length > 0 ? (
        <Card title="Action required" description="Review and record decisions on submitted evidence." icon={AlertTriangle} className="border-l-4 border-l-amber-400">
          <ul className="divide-y divide-stone-200">
            {attention.map((item) => {
              const passport = passports.find((entry) => entry.project.id === item.projectId);
              const project = passport?.project;
              const milestone = passport?.milestones.find((m) => m.id === item.milestoneId);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-lg font-semibold text-stone-900">{project?.name ?? "Unknown project"}</p>
                    <p className="mt-1 text-base text-stone-700">
                      {milestone ? `${milestone.name} — ` : ""}Evidence submitted and awaiting your review.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to={`/milestones/${item.milestoneId}/review`}
                      className="inline-flex items-center rounded-md bg-[#0f3d3a] px-4 py-2.5 text-base font-semibold text-white hover:bg-[#0d3331] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
                    >
                      Review evidence
                    </Link>
                    {project ? (
                      <Link
                        to={`/projects/${project.id}`}
                        className="inline-flex items-center rounded-md border border-stone-300 px-4 py-2.5 text-base font-semibold text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
                      >
                        Open project
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card title={projectTitle} description="Project progress and the next action for your role." icon={Building2}>
        {passports.length === 0 ? (
          <>
            <EmptyState title={emptyProjectTitle} description={emptyProjectDescription} />
            {role === "CLIENT" || role === "ADMIN" ? (
              <Link to="/projects/new" className="mt-4 inline-flex items-center gap-2 text-base font-semibold text-teal-900 underline underline-offset-4">
                <Plus className="h-4 w-4" aria-hidden="true" /> Create Project
              </Link>
            ) : null}
          </>
        ) : (
          <ul className="divide-y divide-stone-200">
            {passports.map((passport) => {
              const workflow = projectWorkflow(passport, role);
              return (
                <li key={passport.project.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <Link className="break-words font-semibold text-[#0f3d3a] underline underline-offset-4" to={`/projects/${encodeURIComponent(passport.project.id)}`}>
                      {passport.project.name}
                    </Link>
                    <p className="mt-1 text-sm text-stone-600">
                      {showContractorColumn ? passport.contractor.legalName : "Assigned project"}
                    </p>
                    {passport.project.contractStatus ? (
                      <p className="mt-1 text-xs text-stone-500">Contract status: {passport.project.contractStatus}</p>
                    ) : null}
                    <p className="mt-2 text-sm font-medium text-stone-800">
                      {workflow.currentMilestone ? `${workflow.currentMilestone.name} · ` : ""}{workflow.currentState}
                    </p>
                  </div>
                  <Link
                    to={workflow.actionHref}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-[#0f3d3a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0d3331] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
                  >
                    {workflow.actionLabel}
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      <section aria-label="Summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {counts.map((count) => <CountCard key={count.title} {...count} />)}
      </section>

      {showTechnicalOverview ? <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Verification results" description="Persisted verification results, by recorded state." icon={ShieldCheck}>
          {VERIFICATION_STATES.map((status) => (
            <VerificationCount key={status} status={status} count={summary.verificationCounts[status]} />
          ))}
        </Card>

        {showProofOverview ? (
          <Card title="Blockchain proof" description="Integrity events returned by the project records." icon={Link2}>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-stone-600">Confirmed</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.confirmedProofCount}</dd>
              </div>
              <div>
                <dt className="text-sm text-stone-600">Pending</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.pendingProofCount}</dd>
              </div>
              <div>
                <dt className="text-sm text-stone-600">No proof events</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.projectsWithoutProof}</dd>
              </div>
            </dl>
          </Card>
        ) : null}
      </div> : null}

      {showTechnicalOverview ? <Card title="Recent activity" description="Chronological records returned by the project passport projection." icon={Clock3}>
        {activities.length === 0 ? (
          <EmptyState title="No recent activity available." description="No timestamped project, milestone, evidence, verification, attestation or proof records were returned." />
        ) : (
          <ol className="divide-y divide-stone-200">
            {activities.map((activity) => (
              <li key={activity.id} className="flex flex-col gap-1 py-3 first:pt-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                <div>
                  <p className="font-medium text-stone-900">{activity.label}</p>
                  <p className="mt-1 text-sm text-stone-600">{activity.detail}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3 text-sm">
                  <time dateTime={activity.at} className="text-stone-600">{formatDashboardDate(activity.at)}</time>
                  <Link className="font-semibold text-[#0f3d3a] underline underline-offset-4" to={`/projects/${activity.projectId}`}>
                    Project
                  </Link>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Card> : null}
    </div>
  );
}