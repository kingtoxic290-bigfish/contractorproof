import { Link, useParams } from "react-router-dom";
import { useState } from "react";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { EvidenceList } from "../../evidence/components/EvidenceList";
import { MilestoneEvidenceVersions } from "../../evidence/components/EvidenceVersionHistory";
import { EvidenceStatus } from "../../evidence/components/EvidenceStatus";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import { QueryPanel } from "../../shared/QueryPanel";
import { RecordFields } from "../../shared/RecordFields";
import { useAuth } from "../../../hooks/useAuth";
import { useDocumentTitle } from "../../../hooks/useDocumentTitle";
import { useProject } from "../../projects/hooks/useProject";
import { useProjectMilestones } from "../hooks/useProjectMilestones";
import {
  MilestoneExecutionSummary,
  MilestoneStatusBadge,
  milestoneStatusMeaning,
  milestoneNextStep,
} from "../components/MilestoneExecutionSummary";
import { MilestoneProgressControls } from "../components/MilestoneProgressControls";
import { useMilestone } from "../hooks/useMilestone";
import { useMilestoneHistory } from "../hooks/useMilestoneHistory";
import { useTranslation } from "react-i18next";

export function MilestoneDetailPage() {
  const { milestoneId } = useParams();
  const { hasRole } = useAuth();
  const { t } = useTranslation();
  const milestone = useMilestone(milestoneId);
  const history = useMilestoneHistory(milestoneId);
  const [recordedStatus, setRecordedStatus] = useState<string | null>(null);
  const evidence = useEvidence(
    milestone.data?.id,
    undefined,
    milestone.status === "success" && Boolean(milestone.data),
  );
  const project = useProject(milestone.data?.projectId);
  const projectMilestones = useProjectMilestones(milestone.data?.projectId);
  const canExecute = hasRole("CONTRACTOR", "ADMIN");
  const canReview = hasRole("CLIENT", "ADMIN", "AUDITOR", "PROCUREMENT_OFFICER");
  const evidenceRecords = evidence.records ?? [];
  const currentStatus = recordedStatus ?? milestone.data?.status ?? "";
  const latestEvidence = evidenceRecords[0];
  const nextStep = milestoneNextStep(currentStatus, canExecute ? "execute" : "review");
  // A rework path is offered only when the recorded state actually asks for one:
  // a rejected milestone, or a submitted version whose comparison did not match.
  const reworkRequired =
    canExecute &&
    Boolean(milestone.data) &&
    (currentStatus === "REJECTED" || latestEvidence?.verificationStatus === "MISMATCH");
  const reviewAvailable = canReview && evidenceRecords.length > 0 && Boolean(milestone.data);
  const reviewRequired = currentStatus !== "VERIFIED" &&
    evidenceRecords.some((record) => record.status === "PENDING_VERIFICATION") &&
    currentStatus === "PENDING_VERIFICATION";
  const allProjectMilestonesVerified = projectMilestones.status === "success" &&
    projectMilestones.records.length > 0 &&
    projectMilestones.records.every((record) => record.status === "VERIFIED");

  useDocumentTitle("common.pageTitles.projectHistory");

  const executionSection = milestone.data ? (
    <Card title={t("milestones.execution")} description={t("milestones.factualStatusAndRecordedReviewEvents")}>
      {nextStep ? (
        <p className="mb-4 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-800">
          {nextStep}
        </p>
      ) : null}
      <MilestoneExecutionSummary
        milestone={
          recordedStatus
            ? { ...milestone.data, status: recordedStatus }
            : milestone.data
        }
        history={history.data ?? []}
        historyStatus={history.status}
      />
      <div className="mt-6 border-t border-stone-200 pt-4">
        <MilestoneProgressControls
          milestone={recordedStatus ? { ...milestone.data, status: recordedStatus } : milestone.data}
          evidenceIds={evidenceRecords.map((record) => record.id)}
          onRecorded={setRecordedStatus}
          historyRefresh={() => {
            void history.retry();
            void milestone.retry();
          }}
        />
      </div>
    </Card>
  ) : null;

  const evidenceSection = milestone.data ? (
    <div>
      <h2 className="mb-3 font-serif text-xl text-stone-900">{t("milestones.evidence")}</h2>
      <QueryPanel
        status={evidence.status}
        error={evidence.error}
        onRetry={() => void evidence.retry()}
        loadingMessage={t("milestones.loadingMilestoneEvidence")}
        emptyTitle={t("milestones.noEvidenceUploadedYet")}
        emptyDescription={t("milestones.noEvidenceRecordsFoundForThisMilestone")}
      >
        <details>
          <summary className="cursor-pointer font-medium text-stone-700">{t("milestones.evidenceRecordsAndTechnicalDetails", { count: evidenceRecords.length })}</summary>
          <div className="mt-4 space-y-6">
            <EvidenceList records={evidenceRecords} />
            <MilestoneEvidenceVersions records={evidenceRecords} />
          </div>
        </details>
      </QueryPanel>
    </div>
  ) : null;

  const reviewSection = reviewAvailable && milestone.data && currentStatus !== "VERIFIED" ? (
    <Card title={reviewRequired ? t("milestones.actionRequired") : t("milestones.reviewEvidence")}>
      <p className="text-sm text-stone-700">
        {t("milestones.currentMilestoneStatus")} <MilestoneStatusBadge status={currentStatus} />
      </p>
      <p className="mt-2 text-sm text-stone-600">
        {evidenceRecords.length} {t(evidenceRecords.length > 1 ? "milestones.evidenceRecordsSubmitted" : "milestones.evidenceRecordSubmitted")}
      </p>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link
          to={`/milestones/${encodeURIComponent(milestone.data.id)}/review`}
          className="inline-flex items-center rounded-md bg-ms-primary px-4 py-2.5 text-base font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          {t("milestones.reviewEvidence")}
        </Link>
      </div>
    </Card>
  ) : null;

  const verifiedProjectAction = currentStatus === "VERIFIED" && milestone.data ? (
    <Card title={t("milestones.milestoneVerified")}>
      <p className="font-semibold text-emerald-800">{t("milestones.milestoneVerified")}</p>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        {project.data?.lifecycleStatus === "IN_PROGRESS" && allProjectMilestonesVerified ? (
          <>
            <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(milestone.data.projectId)}/milestones/new`}>{t("milestones.createNextMilestone")}</Link>
            <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(milestone.data.projectId)}#project-lifecycle`}>{t("milestones.finishExecution")}</Link>
          </>
        ) : project.data?.lifecycleStatus === "EXECUTION_COMPLETE" ? (
          <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(milestone.data.projectId)}#project-lifecycle`}>{t("milestones.submitForFinalReview")}</Link>
        ) : project.data?.lifecycleStatus === "UNDER_FINAL_REVIEW" ? (
          <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(milestone.data.projectId)}#project-lifecycle`}>{t("milestones.completeProject")}</Link>
        ) : (
          <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(milestone.data.projectId)}`}>{t("milestones.openProject")}</Link>
        )}
      </div>
    </Card>
  ) : null;

  return (
    <section className="space-y-6">
      <PageHeader
        title={milestone.data?.name ?? t("milestones.milestone")}
        description={t("milestones.milestoneDetailIncludingEvidence")}
      />
      <p>
        <Link
          to={milestone.data ? `/projects/${encodeURIComponent(milestone.data.projectId)}` : "/projects"}
          className="text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        >
          {t("milestones.backToProject")}
        </Link>
      </p>
      <QueryPanel
        status={milestone.status}
        error={milestone.error}
        onRetry={() => void milestone.retry()}
        loadingMessage={t("milestones.loadingMilestoneInformation")}
      >
        {milestone.data ? (
          <Card>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <p className="text-sm font-semibold uppercase tracking-[0.12em] text-stone-500">{t("milestones.milestone")}</p>
              </div>
              <MilestoneStatusBadge status={currentStatus} />
            </div>

            <p className="mt-3 text-sm text-stone-700">{milestone.data.description || t("milestones.noDescriptionProvided")}</p>
            <p className="mt-3 text-sm text-stone-600">{milestoneStatusMeaning(currentStatus)}</p>

            <details className="mt-4 border-t border-stone-200 pt-4 text-sm">
              <summary className="cursor-pointer font-medium text-stone-700">{t("milestones.technicalDetails")}</summary>
              <div className="mt-3"><RecordFields record={{ ...milestone.data, status: currentStatus }} /></div>
            </details>
          </Card>
        ) : null}
      </QueryPanel>

      {reviewRequired ? reviewSection : null}
      {reviewRequired ? (
        <p className="text-sm font-medium text-amber-900" role="status">{t("milestones.evidenceSubmittedWaitingForClientReview")}</p>
      ) : null}
      {canExecute && currentStatus === "IN_PROGRESS" && !reviewRequired ? (
        <Link className="inline-flex min-h-11 items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white" to={`/evidence?projectId=${encodeURIComponent(milestone.data?.projectId ?? "")}&milestoneId=${encodeURIComponent(milestoneId ?? "")}`}>
          {t("milestones.submitEvidence")}
        </Link>
      ) : null}
      {verifiedProjectAction}
      {!reviewRequired && !reworkRequired ? executionSection : null}
      {!reviewRequired && !reworkRequired ? reviewSection : null}
      {reworkRequired && milestone.data ? (
        <Card
          title={t("milestones.reworkThisMilestone")}
          description={t("milestones.recordedStateAsksForNewEvidence")}
        >
          <ol className="grid gap-2 text-sm text-stone-800">
            <li>{t("milestones.step1ReviewRecordedVerificationResult")}</li>
            <li>{t("milestones.step2ReworkAndRecordProgress")}</li>
            <li>
              {t("milestones.step3UploadNewEvidenceVersion")}
            </li>
            <li>{t("milestones.step4SubmitForVerificationAgain")}</li>
          </ol>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              to={`/evidence?milestoneId=${encodeURIComponent(milestone.data.id)}`}
              className="text-sm font-semibold text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              {t("milestones.uploadNewEvidenceVersion")}
            </Link>
            {latestEvidence ? (
              <span className="text-sm text-stone-700">
                {t("milestones.latestRecordedComparison")}{" "}
                <EvidenceStatus
                  status={latestEvidence.status}
                  verificationStatus={latestEvidence.verificationStatus}
                />
              </span>
            ) : null}
          </div>
        </Card>
      ) : null}
      {reviewRequired ? evidenceSection : null}
      {reviewRequired ? executionSection : null}
      {!reviewRequired && reworkRequired ? executionSection : null}
      {!reviewRequired && reworkRequired ? reviewSection : null}
      {!reviewRequired ? evidenceSection : null}
      {reviewRequired && milestone.data ? (
        <Card title={t("milestones.technicalDetails")}>
          <RecordFields record={milestone.data} />
        </Card>
      ) : null}
    </section>
  );
}
