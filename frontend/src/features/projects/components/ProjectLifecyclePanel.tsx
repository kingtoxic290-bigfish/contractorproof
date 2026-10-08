import { useMemo } from "react";
import { Flag, ListChecks } from "lucide-react";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { QueryPanel } from "../../shared/QueryPanel";
import { StateLabel } from "../../shared/StateLabel";
import { useAuth } from "../../../hooks/useAuth";
import { formatDateTime } from "../../../utils/format";
import { useProjectLifecycleHistory } from "../hooks/useProjectLifecycleHistory";
import { useProjectLifecycleTransition } from "../hooks/useProjectLifecycleTransition";
import {
  PROJECT_LIFECYCLE_STATUSES,
  projectLifecycleLabel,
  projectLifecycleMeaning,
  type ProjectLifecycleHistoryEntry,
  type ProjectLifecycleStatus,
} from "../types";
import type { ProjectLifecycleTransitionResult } from "../api/projectsApi";

/**
 * Milestone status counts used for execution readiness.
 *
 * Only the canonical milestone statuses are counted. Anything the server has not
 * recorded as one of them is surfaced as "other recorded status" rather than
 * being folded into a favourable count.
 */
export type MilestoneReadiness = {
  total: number;
  verified: number;
  awaitingVerification: number;
  rejected: number;
  pending: number;
  inProgress: number;
  other: number;
  allVerified: boolean;
};

export function milestoneReadiness(
  milestones: Array<{ status: string }> | undefined,
): MilestoneReadiness {
  const records = milestones ?? [];
  const readiness: MilestoneReadiness = {
    total: records.length,
    verified: 0,
    awaitingVerification: 0,
    rejected: 0,
    pending: 0,
    inProgress: 0,
    other: 0,
    allVerified: false,
  };

  for (const milestone of records) {
    switch (milestone.status) {
      case "VERIFIED":
        readiness.verified += 1;
        break;
      case "PENDING_VERIFICATION":
        readiness.awaitingVerification += 1;
        break;
      case "REJECTED":
        readiness.rejected += 1;
        break;
      case "PENDING":
        readiness.pending += 1;
        break;
      case "IN_PROGRESS":
        readiness.inProgress += 1;
        break;
      default:
        readiness.other += 1;
    }
  }

  readiness.allVerified = readiness.total > 0 && readiness.verified === readiness.total;
  return readiness;
}

function LifecycleHistoryList({ entries }: { entries: ProjectLifecycleHistoryEntry[] }) {
  return (
    <ol className="space-y-3">
      {entries.map((entry) => {
        const recorded = formatDateTime(entry.createdAt) ?? entry.createdAt;
        return (
          <li key={entry.id} className="border-l-2 border-stone-200 pl-3">
            <p className="text-sm text-stone-900">
              {entry.previousStatus
                ? `${entry.previousStatus} → ${entry.newStatus}`
                : `Recorded as ${entry.newStatus}`}
            </p>
            <p className="text-xs text-stone-500">
              <time dateTime={entry.createdAt}>{recorded}</time>
              {entry.actorRole ? ` · ${entry.actorRole}` : ""}
              {entry.actorName ? ` · ${entry.actorName}` : ""}
              {entry.isBaseline ? " · baseline record" : ""}
            </p>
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
 * Project lifecycle and execution readiness.
 *
 * This panel reports the lifecycle state the server stored and exposes the
 * existing lifecycle completion capability when the recorded milestones and
 * the caller's role both permit it. Nothing here bypasses the server-side
 * state machine, and the server remains the only authority on every transition.
 */
export function ProjectLifecyclePanel({
  projectId,
  lifecycleStatus,
  readiness,
  clientId,
  contractorId,
  onTransition,
}: {
  projectId: string;
  lifecycleStatus?: ProjectLifecycleStatus;
  /** null while the milestone records this depends on are still loading. */
  readiness: MilestoneReadiness | null;
  clientId?: string | null;
  contractorId?: string;
  onTransition?: (result: ProjectLifecycleTransitionResult) => void;
}) {
  const history = useProjectLifecycleHistory(projectId);
  const transition = useProjectLifecycleTransition(projectId, history);
  const { user, hasRole } = useAuth();
  const status = transition.result?.project.lifecycleStatus ?? lifecycleStatus ?? null;
  const completedAt = transition.result?.historyEntry.newStatus === "COMPLETED"
    ? transition.result.historyEntry.createdAt
    : history.entries.find((entry) => entry.newStatus === "COMPLETED")?.createdAt;
  void contractorId;

  const nextTransitionStatus: ProjectLifecycleStatus | null =
    status === "CREATED"
      ? "IN_PROGRESS"
      : status === "IN_PROGRESS"
        ? "EXECUTION_COMPLETE"
        : status === "EXECUTION_COMPLETE"
          ? "UNDER_FINAL_REVIEW"
          : status === "UNDER_FINAL_REVIEW"
            ? "COMPLETED"
            : null;
  const nextTransitionLabel =
    status === "CREATED"
      ? "Start project"
      : status === "IN_PROGRESS"
        ? "Finish execution"
        : status === "EXECUTION_COMPLETE"
          ? "Submit for final review"
          : status === "UNDER_FINAL_REVIEW"
            ? "Complete project"
            : null;
  // CLIENT project reads are already scoped to owned projects. When the caller
  // supplies an owner id, also hide controls for a known non-owner; the server
  // remains authoritative for every transition.
  const projectOwnerOrAdmin =
    hasRole("ADMIN") ||
    (hasRole("CLIENT") && (!clientId || !user?.id || user.id === clientId));
  const canTransition =
    (status === "CREATED" && projectOwnerOrAdmin) ||
    (status === "IN_PROGRESS" && readiness?.allVerified === true && projectOwnerOrAdmin) ||
    ((status === "EXECUTION_COMPLETE" || status === "UNDER_FINAL_REVIEW") &&
      readiness?.allVerified === true &&
      projectOwnerOrAdmin);
  const transitionDescription =
    status === "CREATED"
      ? "Record that project execution has started."
      : status === "IN_PROGRESS"
        ? "All milestones are verified. Finish execution when ready."
        : "All milestones are verified. Record the next project lifecycle step when ready.";

  const readinessSummary = useMemo(() => {
    if (status === "COMPLETED" && readiness?.allVerified) {
      return `All ${readiness.total} recorded project milestone${readiness.total === 1 ? " is" : "s are"} verified.`;
    }
    if (!readiness) {
      return "Milestone states are still loading. Execution readiness is not stated until the milestone records have loaded.";
    }
    if (readiness.total === 0) {
      return "No milestones are recorded for this project, so execution cannot be completed yet.";
    }
    if (readiness.allVerified) {
      return `All ${readiness.total} recorded milestone${readiness.total === 1 ? " is" : "s are"} verified. The client or administrator may record execution completion; the server decides whether the transition is accepted.`;
    }
    return `${readiness.verified} of ${readiness.total} recorded milestone${readiness.total === 1 ? " is" : "s are"} verified. Execution completion is available only when every recorded milestone is verified.`;
  }, [readiness, status]);

  return (
    <Card
      title="Project lifecycle"
      description="The recorded project state. A verified milestone is a milestone outcome; the project lifecycle is a separate, client or administrator decision."
      icon={ListChecks}
    >
      <div className="space-y-4">
        <div>
          <p className="text-xs uppercase tracking-wide text-stone-500">Recorded project state</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {status ? <StateLabel value={status} /> : (
              <span className="text-sm text-stone-600">Not returned by the API</span>
            )}
            {status ? (
              <span className="text-sm font-medium text-stone-900">
                {projectLifecycleLabel(status)}
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm text-stone-600">
            {status
              ? projectLifecycleMeaning(status)
              : "This response did not include a lifecycle state, so no project state is claimed."}
          </p>
          {status === "COMPLETED" && completedAt ? (
            <p className="mt-2 text-sm font-medium text-emerald-800">
              Completed {formatDateTime(completedAt) ?? completedAt}
            </p>
          ) : null}
        </div>

        <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <Flag className="h-4 w-4" aria-hidden="true" /> Milestone progress details
          </p>
          <p className="mt-1 text-sm text-stone-700">{readinessSummary}</p>
          {readiness ? (
            <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-3">
              <div>
                <dt className="text-stone-500">Verified</dt>
                <dd className="mt-0.5 font-medium text-stone-900">{readiness.verified}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Awaiting verification</dt>
                <dd className="mt-0.5 font-medium text-stone-900">{readiness.awaitingVerification}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Rework required</dt>
                <dd className="mt-0.5 font-medium text-stone-900">{readiness.rejected}</dd>
              </div>
              <div>
                <dt className="text-stone-500">Not started</dt>
                <dd className="mt-0.5 font-medium text-stone-900">{readiness.pending}</dd>
              </div>
              <div>
                <dt className="text-stone-500">In progress</dt>
                <dd className="mt-0.5 font-medium text-stone-900">{readiness.inProgress}</dd>
              </div>
              {readiness.other > 0 ? (
                <div>
                  <dt className="text-stone-500">Other recorded status</dt>
                  <dd className="mt-0.5 font-medium text-stone-900">{readiness.other}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
          {readiness?.allVerified && status !== "COMPLETED" ? (
            <p className="mt-3 text-sm font-semibold text-emerald-800">Project ready for completion. All recorded milestones are verified.</p>
          ) : null}
          <details className="mt-3 text-xs text-stone-600">
            <summary className="cursor-pointer font-medium">Lifecycle audit details</summary>
            <p className="mt-2 leading-5">
              Server-recorded order: {PROJECT_LIFECYCLE_STATUSES.join(" → ")}. Completing a milestone does not complete the project.
            </p>
          </details>
        </div>

        {canTransition || transition.result ? (
          <div className="rounded-lg border border-stone-200 bg-stone-50 p-4">
            {canTransition && nextTransitionStatus && nextTransitionLabel ? (
              <>
                <p className="text-sm font-semibold text-stone-900">Next project step</p>
                <p className="mt-1 text-sm text-stone-700">
                  {transitionDescription}
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    disabled={transition.submitting}
                    onClick={() => {
                      void transition.submit({ status: nextTransitionStatus }).then((result) => {
                        if (result) onTransition?.(result);
                      });
                    }}
                  >
                    {transition.submitting ? "Recording..." : nextTransitionLabel}
                  </Button>
                  {transition.error ? (
                    <p className="text-sm text-red-700">{transition.error}</p>
                  ) : null}
                </div>
              </>
            ) : null}
            {transition.result ? (
              <p className="mt-3 text-sm font-medium text-emerald-800" role="status">
                Project completed. Recorded state: {projectLifecycleLabel(transition.result.project.lifecycleStatus)}.
              </p>
            ) : null}
          </div>
        ) : null}

        <details>
          <summary className="cursor-pointer text-sm font-medium text-stone-700">Project history</summary>
          <div className="mt-1">
            <QueryPanel
              status={history.status}
              error={history.error}
              onRetry={() => void history.retry()}
              loadingMessage="Loading project lifecycle history..."
              emptyTitle="No lifecycle transitions recorded."
              emptyDescription="No project lifecycle transition has been recorded for this project."
            >
              <LifecycleHistoryList entries={history.entries} />
            </QueryPanel>
          </div>
        </details>
      </div>
    </Card>
  );
}