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
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useTranslation } from "react-i18next";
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
      return "The MjengoSmart service could not load dashboard records. Please try again.";
    }
  }
  if (error instanceof TypeError) {
    return "We couldn't reach the MjengoSmart service. Check the connection and try again.";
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

function projectWorkflow(passport: DashboardProjectPassport, role: string, t: (key: string) => string) {
  const currentMilestone = passport.milestones.find((milestone) => milestone.status !== "VERIFIED");
  const isAwaitingReview = currentMilestone?.status === "PENDING_VERIFICATION";
  const currentState = currentMilestone
    ? currentMilestone.status === "PENDING_VERIFICATION"
      ? t("dashboard.evidenceSubmitted")
      : currentMilestone.status === "IN_PROGRESS"
        ? t("dashboard.inProgress")
        : t("dashboard.notStarted")
    : passport.milestones.length > 0
      ? t("dashboard.allMilestonesVerified")
      : t("dashboard.noMilestonesYet");

  if (role === "CLIENT" && isAwaitingReview && currentMilestone) {
    return {
      currentMilestone,
      currentState,
      actionLabel: t("dashboard.reviewEvidence"),
      actionHref: `/milestones/${encodeURIComponent(currentMilestone.id)}/review`,
    };
  }
  if (role === "CONTRACTOR" && currentMilestone) {
    return {
      currentMilestone,
      currentState,
      actionLabel: currentMilestone.status === "IN_PROGRESS" ? t("dashboard.submitEvidence") : t("dashboard.openMilestone"),
      actionHref: currentMilestone.status === "IN_PROGRESS"
        ? `/evidence?projectId=${encodeURIComponent(passport.project.id)}&milestoneId=${encodeURIComponent(currentMilestone.id)}`
        : `/milestones/${encodeURIComponent(currentMilestone.id)}`,
    };
  }
  return {
    currentMilestone,
    currentState,
    actionLabel: t("dashboard.openProject"),
    actionHref: `/projects/${encodeURIComponent(passport.project.id)}`,
  };
}

export function DashboardPage() {
  const { user, hasRole } = useAuth();
  const { t } = useTranslation();
  const [state, setState] = useState<DashboardState>({ status: "loading" });
  const [reloadKey, setReloadKey] = useState(0);

  useDocumentTitle("common.pageTitles.dashboard");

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
          ? t("dashboard.contractorTitle")
          : user?.role === "CLIENT"
            ? t("dashboard.clientTitle")
              : user?.role === "ADMIN"
                ? t("dashboard.adminTitle")
                : t("dashboard.operationsTitle")}
        description={user?.role === "CONTRACTOR"
          ? t("dashboard.contractorDescription")
          : user?.role === "CLIENT"
            ? t("dashboard.clientDescription")
              : user?.role === "ADMIN"
                ? t("dashboard.adminDescription")
                : t("dashboard.operationsDescription")}
        actions={hasRole("CLIENT", "ADMIN") ? (
          <Link
            to="/projects/new"
            className="inline-flex items-center gap-2 rounded-lg bg-ms-primary px-4 py-2.5 text-base font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            <Plus className="h-5 w-5" aria-hidden="true" /> {t("dashboard.createProject")}
          </Link>
        ) : null}
      />

      {state.status === "loading" ? <LoadingState message={t("dashboard.loading")} /> : null}
      {state.status === "error" ? (
        <ErrorState message={state.message} onRetry={() => setReloadKey((key) => key + 1)} />
      ) : null}
      {user?.role === "CLIENT" ? <ContractorDiscoveryForm /> : null}
      {state.status === "loaded" ? <DashboardContent passports={state.passports} role={user?.role ?? "ADMIN"} t={t} /> : null}
    </section>
  );
}

function DashboardContent({ passports, role, t }: { passports: DashboardProjectPassport[]; role: string; t: (key: string) => string }) {
  const summary = getDashboardSummary(passports);
  const activities = getRecentActivity(passports);
  const attention = getDashboardAttention(passports);
  const contractorCount = new Set(passports.map((passport) => passport.contractor.id)).size;
  const counts = role === "CONTRACTOR"
    ? [
        { title: t("dashboard.assignedProjects"), count: summary.projectCount, icon: Building2 },
        { title: t("dashboard.milestonesInProgress"), count: summary.inProgressMilestoneCount, icon: Flag },
        { title: t("dashboard.evidenceUnderClientReview"), count: summary.pendingEvidenceCount, icon: FileCheck2 },
        { title: t("dashboard.evidenceAwaitingResult"), count: summary.verificationCounts.PENDING, icon: Clock3 },
      ]
    : role === "CLIENT"
      ? [
          { title: t("dashboard.activeProjects"), count: summary.activeProjectCount, icon: Building2 },
          { title: t("dashboard.assignedContractors"), count: contractorCount, icon: BadgeCheck },
          { title: t("dashboard.evidenceAwaitingYourReview"), count: summary.pendingEvidenceCount, icon: FileCheck2 },
          { title: t("dashboard.evidenceAwaitingResult"), count: summary.verificationCounts.PENDING, icon: Clock3 },
        ]
      : [
          { title: t("dashboard.projects"), count: summary.projectCount, icon: Building2 },
          { title: t("dashboard.contractors"), count: contractorCount, icon: BadgeCheck },
          { title: t("dashboard.milestones"), count: summary.milestoneCount, icon: Flag },
          { title: t("dashboard.evidenceAwaitingReview"), count: summary.pendingEvidenceCount, icon: FileCheck2 },
          { title: t("dashboard.verificationEvents"), count: summary.verificationCount, icon: ShieldCheck },
        ];
  const projectTitle = role === "CONTRACTOR" ? t("dashboard.myAssignedProjects") : role === "CLIENT" ? t("dashboard.myProjects") : t("dashboard.projects");
  const emptyProjectTitle = role === "CONTRACTOR" ? t("dashboard.noProjectsAssigned") : role === "CLIENT" ? t("dashboard.noProjectsYet") : t("dashboard.noProjectsAvailable");
  const emptyProjectDescription = role === "CONTRACTOR"
    ? t("dashboard.projectsAssignedToYou")
    : role === "CLIENT"
      ? t("dashboard.searchByCrb")
      : t("dashboard.noProjectsAccessible");
  const showContractorColumn = role !== "CONTRACTOR";
  const showProofOverview = role !== "CONTRACTOR" && role !== "CLIENT";
  const showTechnicalOverview = role === "ADMIN" || role === "AUDITOR" || role === "PROCUREMENT_OFFICER";

  return (
    <div className="space-y-6">
      {(role === "CLIENT" || role === "ADMIN") && attention.length > 0 ? (
        <Card title={t("dashboard.actionRequired")} description={t("dashboard.actionRequiredDescription")} icon={AlertTriangle} className="border-l-4 border-l-amber-400">
          <ul className="divide-y divide-stone-200">
            {attention.map((item) => {
              const passport = passports.find((entry) => entry.project.id === item.projectId);
              const project = passport?.project;
              const milestone = passport?.milestones.find((m) => m.id === item.milestoneId);
              return (
                <li key={item.id} className="flex flex-wrap items-center justify-between gap-4 py-4 first:pt-0 last:pb-0">
                  <div>
                    <p className="text-lg font-semibold text-stone-900">{project?.name ?? t("dashboard.unknownProject")}</p>
                    <p className="mt-1 text-base text-stone-700">
                      {milestone ? `${milestone.name} — ` : ""}{t("dashboard.evidenceSubmittedAwaitingReview")}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    <Link
                      to={`/milestones/${item.milestoneId}/review`}
                      className="inline-flex items-center rounded-md bg-ms-primary px-4 py-2.5 text-base font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                    >
                      {t("dashboard.reviewEvidence")}
                    </Link>
                    {project ? (
                      <Link
                        to={`/projects/${project.id}`}
                        className="inline-flex items-center rounded-md border border-stone-300 px-4 py-2.5 text-base font-semibold text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                      >
                        {t("dashboard.openProject")}
                      </Link>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}

      <Card title={projectTitle} description={t("dashboard.projectProgress")} icon={Building2}>
        {passports.length === 0 ? (
          <>
            <EmptyState title={emptyProjectTitle} description={emptyProjectDescription} />
            {role === "CLIENT" || role === "ADMIN" ? (
              <Link to="/projects/new" className="mt-4 inline-flex items-center gap-2 text-base font-semibold text-ms-primary underline underline-offset-4">
                <Plus className="h-4 w-4" aria-hidden="true" /> {t("dashboard.createProject")}
              </Link>
            ) : null}
          </>
        ) : (
          <ul className="divide-y divide-stone-200">
            {passports.map((passport) => {
              const workflow = projectWorkflow(passport, role, t);
              return (
                <li key={passport.project.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <Link className="break-words font-semibold text-ms-primary underline underline-offset-4" to={`/projects/${encodeURIComponent(passport.project.id)}`}>
                      {passport.project.name}
                    </Link>
                    <p className="mt-1 text-sm text-stone-600">
                      {showContractorColumn ? passport.contractor.legalName : t("dashboard.assignedProject")}
                    </p>
                    {passport.project.contractStatus ? (
                      <p className="mt-1 text-xs text-stone-500">{t("dashboard.contractStatus")}: {passport.project.contractStatus}</p>
                    ) : null}
                    <p className="mt-2 text-sm font-medium text-stone-800">
                      {workflow.currentMilestone ? `${workflow.currentMilestone.name} · ` : ""}{workflow.currentState}
                    </p>
                  </div>
                  <Link
                    to={workflow.actionHref}
                    className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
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
        <Card title={t("dashboard.verificationResults")} description={t("dashboard.verificationResultsDescription")} icon={ShieldCheck}>
          {VERIFICATION_STATES.map((status) => (
            <VerificationCount key={status} status={status} count={summary.verificationCounts[status]} />
          ))}
        </Card>

        {showProofOverview ? (
          <Card title={t("dashboard.blockchainProof")} description={t("dashboard.blockchainProofDescription")} icon={Link2}>
            <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-sm text-stone-600">{t("dashboard.confirmed")}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.confirmedProofCount}</dd>
              </div>
              <div>
                <dt className="text-sm text-stone-600">{t("dashboard.pending")}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.pendingProofCount}</dd>
              </div>
              <div>
                <dt className="text-sm text-stone-600">{t("dashboard.noProofEvents")}</dt>
                <dd className="mt-1 text-2xl font-semibold tabular-nums text-stone-900">{summary.projectsWithoutProof}</dd>
              </div>
            </dl>
          </Card>
        ) : null}
      </div> : null}

      {showTechnicalOverview ? <Card title={t("dashboard.recentActivity")} description={t("dashboard.recentActivityDescription")} icon={Clock3}>
        {activities.length === 0 ? (
          <EmptyState title={t("dashboard.noRecentActivity")} description={t("dashboard.noRecentActivityDescription")} />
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
                  <Link className="font-semibold text-ms-primary underline underline-offset-4" to={`/projects/${activity.projectId}`}>
                    {t("dashboard.projectLink")}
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