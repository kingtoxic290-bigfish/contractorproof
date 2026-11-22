import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { useProjectMilestones } from "../../milestones/hooks/useProjectMilestones";
import { useMilestoneHistory } from "../../milestones/hooks/useMilestoneHistory";
import {
  MilestoneExecutionSummary,
  MilestoneStatusBadge,
} from "../../milestones/components/MilestoneExecutionSummary";
import { QueryPanel } from "../../shared/QueryPanel";
import { RecordFields } from "../../shared/RecordFields";
import { ContractorAssignmentPanel } from "../components/ContractorAssignmentPanel";
import {
  ProjectLifecyclePanel,
  milestoneReadiness,
} from "../components/ProjectLifecyclePanel";
import { ProjectJourney, projectJourneySteps } from "../components/ProjectJourney";
import { ProjectInvitationPanel } from "../../invitations/components/ProjectInvitationPanel";
import { useProject } from "../hooks/useProject";
import { listPayments, createPayment, approvePayment, cancelPayment } from "../../payments/api/paymentsApi";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import { VerificationStatus } from "../../verification/components/VerificationStatus";
import { EvidenceStatus } from "../../evidence/components/EvidenceStatus";
import { projectLifecycleLabel } from "../types";
import { StateLabel } from "../../shared/StateLabel";
import { ProjectContractsPanel } from "../../contracts/components/ProjectContractsPanel";

function MilestoneDetail({
  milestone,
  canReview,
  canExecute,
  isCompleted,
  clientId,
  contractorId,
}: {
  milestone: {
    id: string;
    projectId: string;
    name: string;
    description?: string | null;
    status: string;
    policyId?: string | null;
    createdAt: string;
    updatedAt: string;
  };
  canReview: boolean;
  canExecute: boolean;
  isCompleted: boolean;
  clientId?: string | null;
  contractorId?: string | null;
}) {
  const evidence = useEvidence(milestone.id, undefined, true);
  const { hasRole } = useAuth();
  const isClient = hasRole("CLIENT") || hasRole("ADMIN");
  const history = useMilestoneHistory(milestone.id);
  const [payments, setPayments] = useState<unknown[]>([]);
  useEffect(() => {
    listPayments(milestone.projectId).then((r) => {
      const all = (r as { data?: { paymentInstructions?: unknown[] } }).data?.paymentInstructions ?? [];
      setPayments(all.filter((p) => (p as { milestoneId?: string }).milestoneId === milestone.id));
    }).catch(() => setPayments([]));
  }, [milestone.projectId, milestone.id]);
  const evidenceRecords = evidence.records ?? [];
  const evidenceCount = evidenceRecords.length;

  const latestEvidence = evidenceRecords[0];
  const verificationStatus = latestEvidence?.verificationStatus ?? "PENDING";
  const workflowStatus = latestEvidence?.status ?? "NO_EVIDENCE";
  const evidenceAwaitingReview = milestone.status !== "VERIFIED" &&
    evidenceRecords.some((record) => record.status === "PENDING_VERIFICATION");
  const primaryAction = isCompleted
    ? null
    : evidenceAwaitingReview && canReview
    ? { label: "Review evidence", href: `/milestones/${encodeURIComponent(milestone.id)}/review` }
    : canExecute && milestone.status === "IN_PROGRESS"
      ? { label: "Submit evidence", href: `/evidence?projectId=${encodeURIComponent(milestone.projectId)}&milestoneId=${encodeURIComponent(milestone.id)}` }
      : milestone.status === "VERIFIED"
        ? null
        : { label: canExecute ? "Continue milestone" : "Open milestone", href: `/milestones/${encodeURIComponent(milestone.id)}` };

  return (
    <Card>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <MilestoneStatusBadge status={milestone.status} />
        {evidenceAwaitingReview ? <span className="text-sm font-medium text-amber-900">Evidence submitted</span> : null}
      </div>
      <h3 className="mb-3 min-w-0 break-words text-xl font-semibold text-stone-900">
        <Link
          to={`/milestones/${encodeURIComponent(milestone.id)}`}
          className="underline decoration-stone-400 underline-offset-4 hover:text-ms-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          {milestone.name}
        </Link>
      </h3>

      <p className="text-sm text-stone-700">{milestone.description || "No description provided."}</p>
      <p className="mt-2 text-sm text-stone-600">
        {evidenceCount} evidence record{evidenceCount === 1 ? "" : "s"}
        {latestEvidence ? ` · Latest file: ${latestEvidence.fileName}` : " · No evidence submitted"}
      </p>
      {milestone.status === "VERIFIED" ? (
        <p className="mt-3 font-medium text-ms-primary">✓ Verified</p>
      ) : null}
      {milestone.status === "VERIFIED" && isClient ? (
        <button className="mt-2 rounded bg-ms-primary px-3 py-1 text-sm text-white" onClick={() => {
          const amount = (milestone as { approvedAmountMinor?: number }).approvedAmountMinor ?? 100;
          const currency = (milestone as { paymentCurrency?: string }).paymentCurrency ?? "TZS";
          createPayment({ projectId: milestone.projectId, milestoneId: milestone.id, contractorId: contractorId ?? "", clientId: clientId ?? "", amountMinor: amount, currency, idempotencyKey: `k-${Date.now()}`, requestFingerprint: "fp" }).then(() => {}).catch(() => {});
        }}>Create payment</button>
      ) : null}

      <div className="mt-3 space-y-2">
        <p className="text-sm font-medium">Payments</p>
        {payments.map((p) => {
  const item = p as { id: string; status: string };
  return (
    <div key={item.id} className="flex items-center justify-between text-xs">
      <span>{item.id} — {item.status}</span>
      <span className="space-x-2">
        <button className="rounded bg-ms-primary px-2 py-0.5 text-white" onClick={() => { approvePayment(item.id, "hash").catch(() => {}); }}>Approve</button>
        <button className="rounded bg-stone-700 px-2 py-0.5 text-white" onClick={() => { cancelPayment(item.id).catch(() => {}); }}>Cancel</button>
      </span>
    </div>
  );
})}
        {payments.length === 0 ? <p className="text-xs text-gray-500">No payments</p> : null}
        {milestone.status === "VERIFIED" && isClient ? (
          <button className="rounded bg-ms-primary px-2 py-1 text-xs text-white" onClick={() => { createPayment({ projectId: milestone.projectId, milestoneId: milestone.id, contractorId: "", clientId: "", amountMinor: 100, currency: "TZS", idempotencyKey: `k-${Date.now()}`, requestFingerprint: "fp" }).catch(() => {}); }}>Create payment</button>
        ) : null}
      </div>
      <details className="mt-4 border-t border-stone-200 pt-3 text-sm">
        <summary className="cursor-pointer font-medium text-stone-700">Technical details &amp; audit history</summary>
        <div className="mt-4 space-y-4">
          <dl className="grid gap-2 sm:grid-cols-3 text-xs">
            <div><dt className="text-stone-500">Technical verification</dt><dd className="font-medium text-stone-900"><VerificationStatus status={verificationStatus} /></dd></div>
            <div><dt className="text-stone-500">Evidence workflow</dt><dd className="font-medium text-stone-900"><EvidenceStatus status={workflowStatus} verificationStatus={verificationStatus} /></dd></div>
            <div><dt className="text-stone-500">Evidence records</dt><dd className="font-medium text-stone-900">{evidenceCount}</dd></div>
          </dl>
          {latestEvidence ? (
            <p className="break-all font-mono text-xs text-stone-700">SHA-256: {latestEvidence.sha256}</p>
          ) : null}
          {evidenceRecords.length > 0 ? (
            <ul className="space-y-2">
              {evidenceRecords.map((record) => (
                <li key={record.id} className="border-t border-stone-200 pt-2">
                  <p className="font-medium text-stone-800">{record.fileName}</p>
                  <p className="break-all font-mono text-xs text-stone-700">Evidence ID: {record.id}</p>
                  <p className="break-all font-mono text-xs text-stone-700">
                    Evidence version ID: {record.currentVersion?.id ?? record.currentVersionId ?? "Not available"}
                  </p>
                </li>
              ))}
            </ul>
          ) : null}
          <RecordFields record={{ ...milestone, description: milestone.description ?? undefined }} />
          <MilestoneExecutionSummary
            milestone={milestone}
            history={history.data ?? []}
            historyStatus={history.status}
            readOnly={isCompleted}
          />
        </div>
      </details>

      <div className="mt-4 flex flex-wrap gap-3">
        {primaryAction ? (
          <Link to={primaryAction.href} className="inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {primaryAction.label}
          </Link>
        ) : null}
        {milestone.status === "VERIFIED" ? (
          <span className="text-sm font-medium text-ms-primary">Milestone verified</span>
        ) : null}
        <Link to={`/milestones/${encodeURIComponent(milestone.id)}`} className="text-sm font-medium text-ms-primary underline underline-offset-2">Milestone details</Link>
      </div>
    </Card>
  );
}


function PaymentsList({ projectId }: { projectId: string }) {
  const [items, setItems] = useState<unknown[]>([]);
  useEffect(() => {
    listPayments(projectId).then((r) => setItems((r as { data?: { paymentInstructions?: unknown[] } }).data?.paymentInstructions ?? [])).catch(() => setItems([]));
  }, [projectId]);
  return (
    <ul className="mt-2 space-y-1">
      {items.map((p) => { const item = p as { id: string; status: string }; return (
        <li key={item.id} className="text-sm">{item.id} — {item.status}</li>
      ); })}
      {items.length === 0 ? <li className="text-sm text-gray-500">No payments</li> : null}
    </ul>
  );
}

export function ProjectDetailPage() {
  const { projectId } = useParams();
  const { user, hasRole } = useAuth();
  const canExecuteMilestone = hasRole("CONTRACTOR", "ADMIN");
  const canReview = hasRole("CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER");
  // Only roles that can already read a contractor passport may be linked to it.
  const canViewContractorPassport = hasRole("CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER");
  const project = useProject(projectId);
  const [assignedProject, setAssignedProject] = useState<typeof project.data>(null);
  const projectData = assignedProject ?? project.data;
  const canManageProject = hasRole("ADMIN") ||
    (hasRole("CLIENT") && (!projectData?.clientId || !user?.id || user.id === projectData.clientId));
  const canReviewMilestone = canManageProject;
  useEffect(() => {
    if (
      assignedProject &&
      project.data?.id === assignedProject.id &&
      project.data.lifecycleStatus === assignedProject.lifecycleStatus &&
      project.data.contractorId === assignedProject.contractorId
    ) {
      setAssignedProject(null);
    }
  }, [assignedProject, project.data]);
  const isCompleted = projectData?.lifecycleStatus === "COMPLETED";
  const milestones = useProjectMilestones(projectId);
  const projectEvidence = useEvidence(undefined, projectData?.id, Boolean(projectData));
  // Readiness is only stated once the milestone records have actually loaded, so
  // a failed or in-flight milestone query is never reported as "no milestones".
  const milestonesLoaded = milestones.status === "success" || milestones.status === "empty";
  const readiness = milestonesLoaded ? milestoneReadiness(milestones.records) : null;
  const evidenceLoaded = projectEvidence.status === "success" || projectEvidence.status === "empty";
  const reviewMilestone =
    milestonesLoaded && evidenceLoaded
      ? milestones.records.find((milestone) =>
          milestone.status === "PENDING_VERIFICATION" &&
          projectEvidence.records.some(
            (record) => record.milestoneId === milestone.id && record.status === "PENDING_VERIFICATION",
          ),
        )
      : undefined;
  const incompleteMilestone = milestonesLoaded
    ? milestones.records.find((milestone) => milestone.status !== "VERIFIED")
    : undefined;
  const currentMilestone = reviewMilestone ?? incompleteMilestone ??
    (isCompleted ? milestones.records.at(-1) : undefined);
  const currentMilestoneEvidence = currentMilestone
    ? projectEvidence.records.filter((record) => record.milestoneId === currentMilestone.id)
    : [];
  const createNextMilestone =
    canManageProject && readiness?.allVerified === true && projectData?.lifecycleStatus === "IN_PROGRESS";
  const createFirstMilestone = canManageProject && readiness?.total === 0 && projectData?.lifecycleStatus === "IN_PROGRESS";
  const waitingForContractorEvidence = Boolean(
    currentMilestone && currentMilestone.status === "IN_PROGRESS" &&
    currentMilestoneEvidence.length === 0 && !canExecuteMilestone,
  );
  const lifecycleStatus = projectData?.lifecycleStatus;
  const nextStep = reviewMilestone && canReviewMilestone
    ? { label: "Next step: Review evidence", actionLabel: "Review evidence", href: `/milestones/${encodeURIComponent(reviewMilestone.id)}/review` }
    : !reviewMilestone && createNextMilestone && projectData
      ? { label: "Next step: Add another milestone or finish execution", actionLabel: "Create next milestone", href: `/projects/${encodeURIComponent(projectData.id)}/milestones/new` }
      : !reviewMilestone && createFirstMilestone && projectData
        ? { label: "Next step: Add the first milestone", actionLabel: "Create milestone", href: `/projects/${encodeURIComponent(projectData.id)}/milestones/new` }
      : !reviewMilestone && incompleteMilestone && milestonesLoaded && evidenceLoaded
      ? { label: "Next step: Continue milestone", actionLabel: "Continue milestone", href: `/milestones/${encodeURIComponent(incompleteMilestone.id)}` }
      : canManageProject && lifecycleStatus === "CREATED"
        ? { label: "Next step: Start project", actionLabel: "Start project", href: "#project-lifecycle" }
      : canManageProject && readiness?.allVerified && lifecycleStatus === "EXECUTION_COMPLETE"
        ? { label: "Next step: Submit for final review", actionLabel: "Submit for final review", href: "#project-lifecycle" }
        : canManageProject && lifecycleStatus === "UNDER_FINAL_REVIEW"
          ? { label: "Next step: Complete project", actionLabel: "Complete project", href: "#project-lifecycle" }
          : null;
    const currentMilestoneAction = currentMilestone && !isCompleted
      ? reviewMilestone
        ? canReviewMilestone
          ? { label: "Review Evidence", href: `/milestones/${encodeURIComponent(currentMilestone.id)}/review` }
          : null
        : currentMilestone.status === "VERIFIED"
          ? null
          : canExecuteMilestone && currentMilestone.status === "IN_PROGRESS"
            ? { label: "Submit Evidence", href: `/evidence?projectId=${encodeURIComponent(currentMilestone.projectId)}&milestoneId=${encodeURIComponent(currentMilestone.id)}` }
            : !canExecuteMilestone && !waitingForContractorEvidence && incompleteMilestone?.id === currentMilestone.id && nextStep
              ? { label: nextStep.actionLabel, href: nextStep.href }
              : canExecuteMilestone
                ? { label: "Continue Milestone", href: `/milestones/${encodeURIComponent(currentMilestone.id)}` }
                : null
      : null;

  return (
    <section className="space-y-6">
      <PageHeader
        title={projectData?.name ?? "Project"}
        description={user?.role === "CONTRACTOR"
          ? "This project was assigned to your contractor account. Review the current milestone and submit the work evidence required for it."
          : "Keep the project decision focused on the current milestone and the next action the client needs to take."}
      />
      <p>
        <Link
          to="/projects"
          className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          Back to projects
        </Link>
      </p>
      {projectData ? (
        <section aria-label="Project story" className="space-y-4">
          <div className="border-b border-stone-200 pb-3">
            <h2 className="text-sm font-semibold uppercase tracking-[0.12em] text-stone-500">Project story</h2>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-stone-200 pb-3">
            <div>
              {projectData.lifecycleStatus ? (
                <div className="mb-2 flex flex-wrap items-center gap-2" aria-label="Current project status">
                  <span className="text-sm font-semibold text-stone-700">Project status</span>
                  <StateLabel value={projectLifecycleLabel(projectData.lifecycleStatus)} />
                </div>
              ) : null}
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Contractor</p>
              <p className="mt-1 text-lg font-semibold text-stone-900">
                {projectData.contractorName || "No contractor assigned"}{projectData.contractorId ? " ✓ Assigned" : ""}
              </p>
              {projectData.contractorCrbRegistrationNumber ? (
                <p className="mt-1 text-sm text-stone-600">CRB {projectData.contractorCrbRegistrationNumber}</p>
              ) : null}
            </div>
            {canViewContractorPassport && projectData.contractorId ? (
              <Link
                to={`/contractors/${encodeURIComponent(projectData.contractorId)}/passport`}
                className="inline-flex items-center rounded-md border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
              >
                View Contractor Passport
              </Link>
            ) : null}
          </div>

          <Card>
            <h2 className="text-lg font-semibold">Payments</h2>
            <PaymentsList projectId={projectData.id} />
          </Card>
          {projectData.clientName && projectData.contractorId ? (
            <ProjectContractsPanel
              projectId={projectData.id}
              projectName={projectData.name}
              contractorId={projectData.contractorId}
              contractorName={projectData.contractorName}
              clientName={projectData.clientName}
              canCreate={canManageProject && !isCompleted}
            />
          ) : null}

          {readiness ? (
            <section aria-label="Project progress" className="border-b border-stone-200 pb-3">
              <h2 className="text-sm font-semibold text-stone-900">Project progress</h2>
              <p className="mt-1 text-sm font-medium text-stone-800">
                {readiness.verified} of {readiness.total} milestones verified
              </p>
              <p className="mt-1 text-sm text-stone-600">The project is being completed milestone by milestone.</p>
            </section>
          ) : null}
          {readiness && projectData.lifecycleStatus ? (
            <ProjectJourney steps={projectJourneySteps(projectData.lifecycleStatus, readiness)} />
          ) : null}
          {currentMilestone && !isCompleted ? (
            <section aria-label="Current milestone" className="border-b border-stone-200 pb-4">
              <h2 className="text-sm font-semibold text-stone-900">Current milestone</h2>
              <h3 className="mt-1 text-lg font-semibold text-stone-900">{currentMilestone.name}</h3>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <MilestoneStatusBadge status={currentMilestone.status} />
                {reviewMilestone ? <span className="text-sm font-medium text-amber-900">Evidence submitted</span> : null}
              </div>
              <p className="mt-2 text-sm text-stone-700">
                Evidence: {currentMilestoneEvidence[0]?.fileName ?? "No evidence submitted yet"}
              </p>
              <p className="text-sm text-stone-600">
                {currentMilestoneEvidence.length} evidence record{currentMilestoneEvidence.length === 1 ? "" : "s"}
              </p>
            </section>
          ) : null}
          {isCompleted ? (
            <section className="border-l-4 border-ms-primary bg-ms-primary-soft px-4 py-3" aria-label="Project completed">
              <h2 className="text-base font-semibold text-primary-bright">Project Completed ✓</h2>
              <p className="mt-1 text-sm text-ms-primary">
                {readiness?.allVerified
                  ? "All project milestones have been verified. This completed project is part of the contractor's Passport history."
                  : "Verified milestone details are shown in the project history below."}
              </p>
            </section>
          ) : nextStep || waitingForContractorEvidence ? (
            <section className="border-l-4 border-ms-primary bg-stone-50 px-4 py-3" aria-label="Next action">
              <div>
                <h2 className="text-base font-semibold text-stone-900">Next action</h2>
                <p className="text-sm font-medium text-stone-800">
                  {waitingForContractorEvidence
                    ? "Waiting for contractor evidence."
                    : reviewMilestone
                      ? "Review the submitted evidence and its integrity result."
                      : nextStep?.label.replace(/^Next step: /, "")}
                </p>
                {readiness?.allVerified && lifecycleStatus === "IN_PROGRESS" ? (
                  <p className="mt-1 text-sm text-stone-700">
                    All milestones are verified. Finish execution, then submit for final review before completing the project.
                  </p>
                ) : null}
                {currentMilestoneAction ? (
                  <Link
                    to={currentMilestoneAction.href}
                    className="mt-2 inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    {currentMilestoneAction.label}
                  </Link>
                ) : !currentMilestone && nextStep ? (
                  <Link
                    to={nextStep.href}
                    className="mt-2 inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    {nextStep.actionLabel}
                  </Link>
                ) : null}
              </div>
              {createNextMilestone ? (
                <Link
                  to="#project-lifecycle"
                  className="ml-3 inline-flex items-center rounded-md border border-stone-300 px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                >
                  Finish execution
                </Link>
              ) : null}
            </section>
          ) : null}
        </section>
      ) : null}
      <QueryPanel
        status={project.status}
        error={project.error}
        onRetry={() => void project.retry()}
        loadingMessage="Loading project information..."
      >
        {projectData ? (
          <Card className="!p-5">
            {canManageProject && !isCompleted && !projectData.contractorId ? (
              <ContractorAssignmentPanel
                projectId={projectData.id}
                contractorId={projectData.contractorId}
                onAssigned={setAssignedProject}
              />
            ) : null}
            {!isCompleted && canManageProject && projectData.contractorId ? (
              <ProjectInvitationPanel
                projectId={projectData.id}
                contractorId={projectData.contractorId}
                contractorName={projectData.contractorName}
              />
            ) : null}
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-stone-500">Client</p>
                <p className="mt-2 text-lg font-medium text-stone-900">
                  {projectData.clientName ?? (user?.role === "CLIENT" ? `${user.fullName} (you)` : "Client not provided")}
                </p>
              </div>
            </div>

            {projectData.description ? (
              <p className="mt-4 text-sm leading-6 text-stone-700">{projectData.description}</p>
            ) : null}

            <div className="mt-5 flex flex-wrap gap-3">
              <Link
                to={`/passports/${encodeURIComponent(projectData.id)}`}
                className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
              >
                View Project Passport
              </Link>
              {!nextStep && !isCompleted && canManageProject ? (
                <>
                  <Link
                    to={`/projects/${encodeURIComponent(projectData.id)}/milestones/new`}
                    className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    Create milestone
                  </Link>
                </>
              ) : null}
            </div>

            <details className="mt-5 border-t border-stone-200 pt-4 text-sm">
              <summary className="cursor-pointer font-medium text-stone-700">Technical details &amp; audit history</summary>
              <div className="mt-3">
                <RecordFields record={{ ...projectData, name: undefined }} />
              </div>
            </details>
          </Card>
        ) : null}
      </QueryPanel>
      {projectData ? (
        <>
          <section aria-label="Milestones">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
              <div>
                <h2 className="font-serif text-xl text-stone-900">Milestones</h2>
                <p className="mt-1 text-sm text-stone-600">See each milestone, its status, submitted evidence, and next action.</p>
              </div>
              {canManageProject && !isCompleted ? (
                <>
                  <Link to={`/projects/${encodeURIComponent(projectData.id)}/milestones/new`} className="text-sm font-semibold text-ms-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
                    Create milestone
                  </Link>
                </>
              ) : null}
            </div>
            <QueryPanel
              status={milestones.status}
              error={milestones.error}
              onRetry={() => void milestones.retry()}
              loadingMessage="Loading milestone information..."
              emptyTitle="No milestones available."
              emptyDescription="No milestone records were found for this project."
            >
              <ul className="grid gap-4">
                {milestones.records.map((record) => (
                  <li key={record.id}>
                    <MilestoneDetail
                      milestone={record}
                      canReview={canReview}
                      canExecute={canExecuteMilestone}
                      isCompleted={isCompleted}
                      clientId={projectData.clientId}
                      contractorId={projectData.contractorId}
                    />
                  </li>
                ))}
              </ul>
            </QueryPanel>
          </section>
          <div id="project-lifecycle">
            <ProjectLifecyclePanel
              projectId={projectData.id}
              lifecycleStatus={projectData.lifecycleStatus}
              readiness={readiness}
              clientId={projectData.clientId}
              contractorId={projectData.contractorId}
              onTransition={(result) => {
                setAssignedProject({ ...projectData, lifecycleStatus: result.project.lifecycleStatus });
                void project.retry();
              }}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}