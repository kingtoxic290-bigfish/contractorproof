import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "../../../hooks/useAuth";
import { formatDateTime } from "../../../utils/format";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import { EvidenceStatus } from "../../evidence/components/EvidenceStatus";
import { VerificationStatus } from "../../verification/components/VerificationStatus";
import { useMilestoneWorkflowCounts } from "../hooks/useMilestoneWorkflowCounts";
import type { QueryStatus } from "../../shared/query";
import type { MilestoneStatusHistoryEntry, PublicMilestone } from "../types";

/**
 * Milestone status is shown as the exact Prisma MilestoneStatus value. No
 * colour, icon or wording is used that would imply a judgement beyond the
 * recorded state, and no percentage is shown because the model records statuses
 * and counts, not a numeric progress value.
 */
export function milestoneStatusLabel(status: string, t?: any): string {
  if (t) {
    return t(`milestones.milestoneStatus.${status.toLowerCase()}`) ?? status;
  }
  return STATUS_LABELS[status] ?? status;
}

/**
 * What each canonical milestone state means for the work.
 *
 * These describe the workflow, not the contractor. A rejected milestone is a
 * recorded outcome about a submission, never a judgement about the contractor.
 */
export function milestoneStatusMeaning(status: string, t?: any): string {
  if (t) {
    return t(`milestones.milestoneStatusMeaning.${status.toLowerCase()}`) ?? "The API returned a state this screen does not describe.";
  }
  return STATUS_MEANINGS[status] ?? "The API returned a state this screen does not describe.";
}

/**
 * Guidance shown for the roles that act on this milestone.
 *
 * It restates the recorded state and the next recorded step. It grants nothing:
 * every action remains subject to the same server authorization, and no state is
 * changed here.
 */
export function milestoneNextStep(
  status: string,
  perspective: "execute" | "review",
  t?: any,
): string | null {
  if (perspective === "execute") {
    switch (status) {
      case "PENDING":
        return t ? t("milestones.milestoneNextStep.execute.pending") : "Next step: start the milestone to record that work has begun.";
      case "IN_PROGRESS":
        return t ? t("milestones.milestoneNextStep.execute.inProgress") : "Next step: upload evidence for this milestone, then submit it for client review.";
      case "REJECTED":
        return t ? t("milestones.milestoneNextStep.execute.rejected") : "Next step: review the recorded outcome, rework the milestone, upload a new evidence version, then submit it for verification again.";
      case "PENDING_VERIFICATION":
        return t ? t("milestones.milestoneNextStep.execute.pendingVerification") : "This milestone is with the client for review. Further changes wait for the recorded review decision.";
      case "VERIFIED":
        return t ? t("milestones.milestoneNextStep.execute.verified") : "No further execution step is available on this milestone.";
      default:
        return null;
    }
  }

  switch (status) {
    case "PENDING":
    case "IN_PROGRESS":
      return t ? t("milestones.milestoneNextStep.review.pending") : "Nothing has been submitted for review yet. The assigned contractor is responsible for the execution steps.";
    case "PENDING_VERIFICATION":
      return t ? t("milestones.milestoneNextStep.review.pendingVerification") : "Next step: review the submitted evidence and record the review decision.";
    case "REJECTED":
      return t ? t("milestones.milestoneNextStep.review.rejected") : "The rework is executed by the assigned contractor. Review the new submission when it is resubmitted.";
    case "VERIFIED":
      return t ? t("milestones.milestoneNextStep.review.verified") : "This milestone is verified and counts towards project execution completion.";
    default:
      return null;
  }
}

const STATUS_LABELS: Record<string, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  PENDING_VERIFICATION: "Pending verification",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
};

const STATUS_MEANINGS: Record<string, string> = {
  PENDING: "Work has not started on this milestone.",
  IN_PROGRESS: "The assigned contractor is executing this milestone.",
  PENDING_VERIFICATION:
    "Evidence has been submitted and is waiting for client review.",
  VERIFIED: "This milestone passed verification and client review.",
  REJECTED:
    "The recorded submission was rejected. Rework and a new evidence version are required.",
};

export function MilestoneStatusBadge({ status }: { status: string }) {
  return (
    <span className="inline-flex items-center rounded border border-stone-300 bg-stone-50 px-2.5 py-1 text-sm font-medium text-stone-800">
      {milestoneStatusLabel(status)}
    </span>
  );
}

function Count({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-stone-500">{label}</dt>
      <dd className="mt-0.5 font-medium text-stone-900">{value}</dd>
    </div>
  );
}

/**
 * A request that did not succeed must never be rendered as "nothing was
 * recorded". A failed lookup and an empty history look identical once both have
 * become an empty array, and the difference matters: one is a fact about the
 * project, the other is a statement about this session.
 */
function isUnloaded(status: QueryStatus): boolean {
  return status === "error" || status === "unavailable" || status === "forbidden" ||
    status === "unauthorized" || status === "notfound";
}

function unloadedMessage(status: QueryStatus, subject: string, t?: any): string {
  if (status === "forbidden" || status === "unauthorized") {
    return t ? t("milestones.notAvailableToYou", `${subject} are not available to you.`) : `${subject} are not available to you.`;
  }
  if (status === "notfound") {
    return t ? t("milestones.couldNotBeFound", `${subject} could not be found for this milestone.`) : `${subject} could not be found for this milestone.`;
  }
  return t ? t("milestones.couldNotBeLoaded", `${subject} could not be loaded. This does not mean they are absent.`) : `${subject} could not be loaded. This does not mean they are absent.`;
}

export function MilestoneHistoryTimeline({
  entries,
}: {
  entries: MilestoneStatusHistoryEntry[];
}) {
  const list = Array.isArray(entries) ? entries : [];

  if (list.length === 0) {
    return (
      <p className="text-sm text-stone-600">No recorded status history for this milestone yet.</p>
    );
  }

  return (
    <ol className="space-y-3">
      {list.map((entry) => {
        const recorded = formatDateTime(entry.createdAt) ?? entry.createdAt;
        return (
          <li key={entry.id} className="border-l-2 border-stone-200 pl-3">
            <p className="text-sm text-stone-900">
              {entry.previousStatus
                ? `${milestoneStatusLabel(entry.previousStatus)} → ${milestoneStatusLabel(entry.newStatus)}`
                : `Created as ${milestoneStatusLabel(entry.newStatus)}`}
            </p>
            <p className="text-xs text-stone-500">
              <time dateTime={entry.createdAt}>{recorded}</time>
              {entry.actorRole ? ` · ${entry.actorRole}` : ""}
              {entry.actorName ? ` · ${entry.actorName}` : ""}
              {entry.isBaseline ? " · baseline record" : ""}
            </p>
            {/* The evidence reference is the recorded evidence identifier. No
                internal actor identifier is read or shown. */}
            {entry.evidenceId ? (
              <p className="mt-1 break-all text-xs text-stone-500">
                Evidence referenced: {entry.evidenceId}
              </p>
            ) : null}
            {entry.reason ? (
              <p className="mt-1 whitespace-pre-wrap text-sm text-stone-700">{entry.reason}</p>
            ) : null}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * The factual execution state of one milestone.
 *
 * Everything shown is a stored status or a count of stored records: milestone
 * status, evidence submitted, technical verification, client review decisions,
 * corrections and disputes. These are different events and are labelled
 * separately. There is no combined score, ranking or verdict, and nothing here
 * is interpreted as contractor fault.
 */
export function MilestoneExecutionSummary({
  milestone,
  history,
  historyStatus,
  readOnly = false,
}: {
  milestone: Pick<PublicMilestone, "id" | "name" | "status">;
  history: MilestoneStatusHistoryEntry[];
  historyStatus: QueryStatus;
  readOnly?: boolean;
}) {
  const { t } = useTranslation();
  const { hasRole } = useAuth();
  const evidence = useEvidence(milestone.id, undefined, true);
  const workflow = useMilestoneWorkflowCounts(milestone.id);

  const records = evidence.records ?? [];
  const latest = records[0];
  const verificationStatus = latest?.verificationStatus ?? "PENDING";
  const evidenceStatus = latest?.status ?? "NO_EVIDENCE";
  const counts = workflow.data;
  const hasHistory = Array.isArray(history) && history.length > 0;
  // Until the request has actually succeeded, the count is unknown rather than
  // zero.
  const evidenceCount = isUnloaded(evidence.status) ? "—" : records.length;

  // These mirror the server's permission rules. The server remains the
  // authority: hiding a control is a usability measure, not the control.
  const canSubmitProgress = hasRole("CONTRACTOR", "ADMIN");
  const canApprove = hasRole("CLIENT", "ADMIN");
  const nextStep = milestoneNextStep(
    milestone.status,
    canSubmitProgress ? "execute" : "review",
    t,
  );

  return (
    <div className="space-y-4">
      <dl className="grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
        <div className="min-w-0">
          <dt className="text-stone-500">{t("milestones.milestoneStatusBadge")}</dt>
          <dd className="mt-0.5">
            <MilestoneStatusBadge status={milestone.status} />
          </dd>
          <dd className="mt-1 text-xs leading-5 text-stone-600">
            {milestoneStatusMeaning(milestone.status, t)}
          </dd>
        </div>
        <Count label={t("milestones.evidenceRecords")} value={evidenceCount} />
        <div className="min-w-0">
          <dt className="text-stone-500">{t("milestones.technicalVerification")}</dt>
          <dd className="mt-0.5 font-medium text-stone-900">
            <VerificationStatus status={verificationStatus} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-stone-500">{t("milestones.evidenceWorkflowState")}</dt>
          <dd className="mt-0.5 font-medium text-stone-900">
            <EvidenceStatus status={evidenceStatus} verificationStatus={verificationStatus} />
          </dd>
        </div>
      </dl>

      <div>
        <h3 className="text-sm font-semibold uppercase tracking-wide text-stone-500">
          {t("milestones.recordedReviewEvents")}
        </h3>
        {workflow.status === "loading" ? (
          <p className="mt-1 text-sm text-stone-600">{t("milestones.loadingRecordedReviewEvents")}</p>
        ) : isUnloaded(workflow.status) ? (
          <p className="mt-1 text-sm text-stone-600">
            {unloadedMessage(workflow.status, t("milestones.recordedReviewEvents"), t)}
          </p>
        ) : counts ? (
          <dl className="mt-1 grid gap-3 text-xs sm:grid-cols-3">
            <Count label={t("milestones.clientApprovals")} value={counts.approvedAttestations} />
            <Count label={t("milestones.clientRejections")} value={counts.rejectedAttestations} />
            <Count label={t("milestones.correctionsRequested")} value={counts.corrections} />
            {counts.openCorrections > 0 ? (
              <Count label={t("milestones.correctionsAwaitingResolution")} value={counts.openCorrections} />
            ) : null}
            <Count label={t("milestones.disputesRaised")} value={counts.disputes} />
            {counts.openDisputes > 0 ? (
              <Count label={t("milestones.disputesAwaitingResolution")} value={counts.openDisputes} />
            ) : null}
          </dl>
        ) : (
          <p className="mt-1 text-sm text-stone-600">
            {t("milestones.noRecordedReviewEvents")}
          </p>
        )}
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">
          {t("milestones.statusHistoryLabel")}
        </h3>
        <div className="mt-1">
          {historyStatus === "loading" ? (
            <p className="text-sm text-stone-600">{t("milestones.loadingStatusHistory")}</p>
          ) : isUnloaded(historyStatus) ? (
            <p className="text-sm text-stone-600">
              {unloadedMessage(historyStatus, t("milestones.statusHistoryLabel"), t)}
            </p>
          ) : hasHistory ? (
            <MilestoneHistoryTimeline entries={history} />
          ) : (
            <p className="text-sm text-stone-600">{t("milestones.noRecordedStatusHistory")}</p>
          )}
        </div>
      </div>

      {nextStep ? (
        <p className="rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-800">
          {nextStep}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Link
          to={`/evidence?milestoneId=${encodeURIComponent(milestone.id)}`}
          className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          {t("milestones.viewEvidence")}
        </Link>
        {!readOnly ? (
          <>
            <Link
              to={`/corrections?milestoneId=${encodeURIComponent(milestone.id)}`}
              className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              {t("milestones.corrections")}
            </Link>
            <Link
              to={`/disputes?milestoneId=${encodeURIComponent(milestone.id)}`}
              className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              {t("milestones.disputes")}
            </Link>
          </>
        ) : null}
        {!readOnly && canSubmitProgress ? (
          <Link
            to={`/milestones/${encodeURIComponent(milestone.id)}`}
            className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            {t("milestones.recordProgress")}
          </Link>
        ) : null}
        {!readOnly && canApprove ? (
          <Link
            to={`/milestones/${encodeURIComponent(milestone.id)}/review`}
            className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            {t("milestones.reviewSubmission")}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
