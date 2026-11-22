import { Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { ErrorState } from "../../../components/feedback/ErrorState";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import { EvidenceFileActions } from "../../evidence/components/EvidenceFileActions";
import { formatFileSize } from "../../evidence/validation";
import { QueryPanel } from "../../shared/QueryPanel";
import { useAttestation } from "../../verification/hooks/useAttestation";
import { listAttestations } from "../../verification/api/attestationApi";
import { createVerification } from "../../verification/api/verificationApi";
import { useVerificationHistory } from "../../verification/hooks/useVerificationHistory";
import { VerificationStatus } from "../../verification/components/VerificationStatus";
import type { PublicVerification } from "../../verification/types";
import { useAsyncResource } from "../../shared/useAsyncResource";
import { useProject } from "../../projects/hooks/useProject";
import { useProjectMilestones } from "../hooks/useProjectMilestones";
import { milestoneReadiness } from "../../projects/components/ProjectLifecyclePanel";
import { ProjectJourney, projectJourneySteps } from "../../projects/components/ProjectJourney";
import { useMilestone } from "../hooks/useMilestone";
import { useMilestoneHistory, useMilestoneTransition } from "../hooks/useMilestoneHistory";
import { MilestoneHistoryTimeline } from "../components/MilestoneExecutionSummary";
import type { QueryStatus } from "../../shared/query";

function isUnloadedStatus(status: QueryStatus): boolean {
  return status === "error" || status === "unavailable" || status === "forbidden" ||
    status === "unauthorized" || status === "notfound";
}

function verificationMeaning(status: string, t: any): string {
  switch (status) {
    case "MATCH":
      return t("milestones.integrityResult.match", "The submitted evidence matches the fingerprint recorded for this submission.");
    case "MISMATCH":
      return t("milestones.integrityResult.mismatch", "The submitted evidence does not match the recorded fingerprint.");
    case "PENDING":
      return t("milestones.integrityResult.pending", "The evidence is awaiting technical verification.");
    case "UNAVAILABLE":
      return t("milestones.integrityResult.unavailable", "The technical verification result is currently unavailable.");
    default:
      return t("milestones.integrityResult.unavailable", "The technical verification result is currently unavailable.");
  }
}

function ProjectNextActions({
  projectId,
  contractorId,
  lifecycleStatus,
  allMilestonesVerified,
  t,
}: {
  projectId: string;
  contractorId?: string;
  lifecycleStatus?: string;
  allMilestonesVerified: boolean;
  t: any;
}) {
  if (lifecycleStatus === "COMPLETED") {
    return (
      <div>
        <p>{t("milestones.milestoneApprovedAndAdded")}</p>
        {contractorId ? <Link className="font-semibold text-ms-primary underline" to={`/contractors/${encodeURIComponent(contractorId)}/passport`}>{t("common.viewContractorPassport")}</Link> : null}
      </div>
    );
  }
  if (lifecycleStatus === "IN_PROGRESS" && allMilestonesVerified) {
    return (
      <div className="flex flex-wrap gap-4">
        <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(projectId)}/milestones/new`}>{t("milestones.createNextMilestone")}</Link>
        <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(projectId)}#project-lifecycle`}>{t("milestones.finishExecution")}</Link>
      </div>
    );
  }
  if (lifecycleStatus === "EXECUTION_COMPLETE") {
    return <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(projectId)}#project-lifecycle`}>{t("milestones.submitForFinalReview")}</Link>;
  }
  if (lifecycleStatus === "UNDER_FINAL_REVIEW") {
    return <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(projectId)}#project-lifecycle`}>{t("milestones.completeProject")}</Link>;
  }
  return <Link className="font-semibold text-ms-primary underline" to={`/projects/${encodeURIComponent(projectId)}`}>{t("milestones.openProject")}</Link>;
}

/**
 * Client review of one milestone submission.
 *
 * Approval here means exactly one thing: the client reviewed this submission
 * and approved it. It is not a statement that the contractor is trustworthy, and
 * nothing on this page is aggregated into a judgement.
 *
 * The three outcomes are deliberately distinct records:
 *   - approval / rejection  -> an attestation, then a milestone status transition
 *   - correction request     -> the existing corrections workflow
 *   - dispute                -> the existing disputes workflow
 */
export function MilestoneReviewPage() {
  const { t } = useTranslation();
  const { milestoneId } = useParams();
  const { hasRole } = useAuth();
  const milestone = useMilestone(milestoneId);
  const history = useMilestoneHistory(milestoneId);
  const evidence = useEvidence(milestoneId, undefined, milestone.status === "success");
  const attestation = useAttestation();
  const resetAttestation = attestation.reset;
  const transition = useMilestoneTransition(milestoneId, history);

  const [reason, setReason] = useState("");
  const [selectedEvidenceId, setSelectedEvidenceId] = useState("");
  const [automaticVerification, setAutomaticVerification] = useState<{
    state: "idle" | "checking" | "complete" | "failed";
    result: PublicVerification | null;
    error: string | null;
  }>({ state: "idle", result: null, error: null });
  const attemptedVersion = useRef<string | null>(null);

  const canReview = hasRole("CLIENT", "ADMIN");
  const records = evidence.records ?? [];
  const evidenceId = selectedEvidenceId || records[0]?.id || "";
  const selectedEvidence = records.find((record) => record.id === evidenceId);
  const currentVersionId = selectedEvidence?.currentVersionId ?? undefined;
  const loadAttestations = useCallback(
    () => evidenceId && milestoneId
      ? listAttestations({ evidenceId, milestoneId })
      : Promise.resolve([]),
    [evidenceId, milestoneId],
  );
  const attestations = useAsyncResource(loadAttestations, Boolean(evidenceId && milestoneId));
  const verificationHistory = useVerificationHistory(evidenceId || undefined, currentVersionId);
  const existingVerificationRecord = verificationHistory.records[0] ?? null;
  const existingVerification = existingVerificationRecord?.verification ?? null;
  const verificationResult = automaticVerification.result ?? existingVerification;
  const proofConfirmed = Boolean(
    (automaticVerification.result?.proof?.txHash &&
      automaticVerification.result.proof.blockNumber &&
      automaticVerification.result.proof.blockNumber > 0) ||
      verificationHistory.records[0]?.proof?.confirmed,
  );
  const verificationStatus = automaticVerification.error
    ? "UNAVAILABLE"
    : verificationResult?.status ?? selectedEvidence?.verificationStatus ?? "PENDING";
  const project = useProject(milestone.data?.projectId);
  const projectMilestones = useProjectMilestones(project.data?.id);
  const projectMilestonesLoaded = projectMilestones.status === "success" || projectMilestones.status === "empty";
  const readiness = projectMilestonesLoaded ? milestoneReadiness(projectMilestones.records) : null;
  const approvalRecorded =
    attestation.result?.decision === "APPROVED" ||
    (attestations.data ?? []).some((record) => record.decision === "APPROVED");
  const decisionRecorded = Boolean(attestation.result) ||
    (attestations.status === "success" && (attestations.data?.length ?? 0) > 0);
  const milestoneVerified = (transition.result?.milestone.status ?? milestone.data?.status) === "VERIFIED";
  const proofRecord = automaticVerification.result?.proof ?? verificationHistory.records[0]?.proof ?? null;
  const blockchainProofStatus = proofConfirmed ? "Confirmed" : proofRecord ? "Pending" : "Unavailable";
  const currentVerificationId = automaticVerification.result?.id ?? existingVerification?.id ?? "Not recorded";
  const currentVerificationSource = verificationResult?.source ?? "Not recorded";
  const workflowParams = new URLSearchParams();
  if (milestone.data?.projectId) workflowParams.set("projectId", milestone.data.projectId);
  if (milestone.data?.id) workflowParams.set("milestoneId", milestone.data.id);
  if (evidenceId) workflowParams.set("evidenceId", evidenceId);
  if (proofRecord?.id) workflowParams.set("originalEventId", proofRecord.id);
  const correctionHref = `/corrections?${workflowParams.toString()}`;
  const disputeHref = `/disputes?${workflowParams.toString()}`;
  const retryVerificationHistory = verificationHistory.retry;
  const verificationHistoryStatus = verificationHistory.status;

  useEffect(() => {
    if (
      !canReview ||
      evidence.status !== "success" ||
      !selectedEvidence ||
      !currentVersionId ||
      verificationHistoryStatus === "idle" ||
      verificationHistoryStatus === "loading" ||
      (existingVerificationRecord !== null &&
        (existingVerificationRecord.verification.status !== "MATCH" ||
          existingVerificationRecord.proof?.confirmed === true)) ||
      (existingVerificationRecord === null && selectedEvidence.verificationStatus !== "PENDING")
    ) {
      return;
    }
    const key = `${selectedEvidence.id}:${currentVersionId}`;
    if (attemptedVersion.current === key) return;
    attemptedVersion.current = key;
    let active = true;
    setAutomaticVerification({ state: "checking", result: null, error: null });
    void createVerification({ evidenceId: selectedEvidence.id, evidenceVersionId: currentVersionId })
      .then((result) => {
        if (!active) return;
        setAutomaticVerification({ state: "complete", result, error: null });
        retryVerificationHistory();
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setAutomaticVerification({
          state: "failed",
          result: null,
          error: cause instanceof Error ? cause.message : "Technical verification could not be completed.",
        });
        retryVerificationHistory();
      });
    return () => {
      active = false;
    };
  }, [
    canReview,
    currentVersionId,
    evidence.status,
    selectedEvidence,
    existingVerificationRecord,
    retryVerificationHistory,
    verificationHistoryStatus,
  ]);

  useEffect(() => {
    resetAttestation();
  }, [resetAttestation, evidenceId]);

  if (!canReview) {
    return (
      <section className="space-y-4">
        <PageHeader title={t("milestones.reviewSubmission")} />
        <ErrorState message={t("milestones.factualStatusAndRecordedReviewEvents")} />
      </section>
    );
  }

  async function record(decision: "APPROVED" | "REJECTED") {
    if (!milestoneId || !evidenceId) {
      return;
    }
    const recorded = await attestation.attest({
      milestoneId,
      evidenceId,
      decision,
      ...(reason.trim() ? { comment: reason.trim() } : {}),
    });
    if (!recorded) {
      return;
    }
    await attestations.retry();
    if (decision === "REJECTED") {
      await transition.submit({
        status: "REJECTED",
        evidenceId,
        ...(reason.trim() ? { reason: reason.trim() } : {}),
      });
    }
    setReason("");
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title={t("milestones.verification")}
        description={t("milestones.reviewEvidenceAndSystemResult")}
      />

      <QueryPanel
        status={milestone.status}
        error={milestone.error}
        onRetry={() => void milestone.retry()}
        loadingMessage={t("milestones.loadingMilestoneInformation")}
      >
{milestone.data ? (
            <div className="space-y-5">
              <nav aria-label={t("common.milestoneContext", "Milestone context")} className="text-sm text-stone-600">
                <ol className="flex flex-wrap items-center gap-2">
                  <li>
                    <Link
                      className="font-medium text-ms-primary underline underline-offset-2"
                      to={`/projects/${encodeURIComponent(milestone.data.projectId)}`}
                    >
                      {project.data?.name ?? t("common.project")}
                    </Link>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li>
                    <Link
                      className="font-medium text-ms-primary underline underline-offset-2"
                      to={`/milestones/${encodeURIComponent(milestone.data.id)}`}
                    >
                      {milestone.data.name}
                    </Link>
                  </li>
                  <li aria-hidden="true">/</li>
                  <li aria-current="page" className="font-semibold text-stone-900">{t("milestones.verification")}</li>
                </ol>
              </nav>

              <dl className="grid gap-3 border-b border-stone-200 pb-4 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-stone-500">{t("milestones.project")}</dt>
                  <dd className="font-semibold text-stone-900">{project.data?.name ?? t("common.project")}</dd>
                </div>
                <div>
                  <dt className="text-stone-500">{t("milestones.milestone")}</dt>
                  <dd className="font-semibold text-stone-900">{milestone.data.name}</dd>
                </div>
              </dl>

            {project.data?.lifecycleStatus && readiness ? (
              <ProjectJourney steps={projectJourneySteps(project.data.lifecycleStatus, readiness)} />
            ) : null}

            <section aria-label={t("milestones.currentPosition", "Current position")} className="border-b border-stone-200 pb-4">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">{t("milestones.currentPosition")}</h2>
              {!selectedEvidence ? (
                <p className="mt-2 text-sm text-stone-800">{t("milestones.waitingForContractorEvidence")}</p>
              ) : (
                <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                  <div><dt className="text-stone-500">{t("milestones.evidenceSubmittedLabel")}</dt><dd className="font-medium text-stone-800">{t("milestones.evidenceSubmitted")}</dd></div>
                  <div><dt className="text-stone-500">{t("milestones.integrityCheck")}</dt><dd className="font-medium text-stone-800">{verificationStatus}</dd></div>
                  <div><dt className="text-stone-500">{t("milestones.blockchainProof")}</dt><dd className="font-medium text-stone-800">{blockchainProofStatus}</dd></div>
                  <div><dt className="text-stone-500">{t("milestones.clientDecision")}</dt><dd className="font-medium text-stone-800">{decisionRecorded ? t("milestones.recorded") : t("milestones.awaitingDecision")}</dd></div>
                </dl>
              )}
              <p className="mt-3 text-sm font-medium text-stone-900">{t("milestones.nextAction")}</p>
              <p className="mt-1 text-sm text-stone-700">
                {milestoneVerified
                  ? t("milestones.continueToNextStep")
                  : approvalRecorded
                    ? t("milestones.completeMilestoneVerification")
                    : !selectedEvidence
                      ? t("milestones.contractorNeedsToSubmitEvidence")
                      : verificationStatus === "MATCH" && proofConfirmed
                        ? t("milestones.reviewIntegrityResultAndDecide")
                        : t("milestones.reviewIntegrityResultApprovalAfterMatch")}
              </p>
            </section>

            <Card
              title={t("milestones.reviewSubmittedEvidence")}
              description={t("milestones.reviewContractorEvidenceBeforeDecision")}
            >
              {records.length > 1 ? (
                <label className="mb-4 block max-w-xl text-sm">
                  <span className="mb-1 block font-medium text-stone-800">{t("milestones.evidenceSubmission")}</span>
                  <select
                    id="review-evidence"
                    value={evidenceId}
                    onChange={(event) => setSelectedEvidenceId(event.target.value)}
                    className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    {records.map((record) => (
                      <option key={record.id} value={record.id}>{record.fileName}</option>
                    ))}
                  </select>
                </label>
              ) : null}

              {selectedEvidence ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h2 className="break-words text-lg font-semibold text-stone-900">{selectedEvidence.fileName}</h2>
                    <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                      <div>
                        <dt className="text-stone-500">{t("milestones.fileType")}</dt>
                        <dd className="text-stone-800">{selectedEvidence.mimeType}</dd>
                      </div>
                      <div>
                        <dt className="text-stone-500">{t("milestones.fileSize")}</dt>
                        <dd className="text-stone-800">{formatFileSize(selectedEvidence.sizeBytes)}</dd>
                      </div>
                      <div>
                        <dt className="text-stone-500">{t("milestones.submission")}</dt>
                        <dd className="text-stone-800">
                          {t("milestones.version")} {selectedEvidence.currentVersion?.versionNumber ?? 1}
                        </dd>
                      </div>
                    </dl>
                    <p className="mt-2 text-sm text-stone-600">
                      {t("milestones.submittedBy")} {project.data?.contractorName ?? t("common.theContractor")}.
                    </p>
                  </div>
                  <EvidenceFileActions evidenceId={selectedEvidence.id} fileName={selectedEvidence.fileName} />
                </div>
              ) : (
                <p className="text-sm text-stone-600">
                  {t("milestones.noEvidenceSubmittedYet")}
                </p>
              )}
            </Card>

            <Card title={t("milestones.systemIntegrityCheck")}>
              <div className="grid gap-5 sm:grid-cols-2">
                <div>
                  <p className="text-sm font-medium text-stone-700">{t("milestones.integrityResultLabel")}</p>
                  <div className="mt-2">
                    <VerificationStatus status={verificationStatus} />
                  </div>
                  <p className="mt-3 text-sm leading-6 text-stone-700">
                    {verificationMeaning(verificationStatus, t)}
                  </p>
                </div>
                <div className="rounded-md border border-stone-200 bg-stone-50 p-4">
                  <p className="text-sm font-medium text-stone-800">{t("milestones.blockchainProofLabel")}</p>
                  <p
                    className={`mt-2 inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm font-semibold ${
                      proofConfirmed
                        ? "border-ms-primary-soft bg-ms-primary-soft text-ms-primary"
                        : blockchainProofStatus === "Pending"
                          ? "border-amber-300 bg-amber-50 text-amber-900"
                          : "border-stone-300 bg-white text-stone-700"
                    }`}
                  >
                    {proofConfirmed ? <Check className="h-4 w-4" aria-hidden="true" /> : null}
                    BLOCKCHAIN {blockchainProofStatus.toUpperCase()}
                  </p>
                  <p className="mt-3 text-sm leading-6 text-stone-600">
                    {proofConfirmed
                      ? t("milestones.blockchainConfirmed")
                      : blockchainProofStatus === "Pending"
                        ? t("milestones.blockchainPending")
                        : t("milestones.blockchainNotAvailable")}
                  </p>
                </div>
              </div>
              {automaticVerification.error ? (
                <p role="alert" className="mt-4 text-sm text-red-800">
                  {t("milestones.verificationUnavailable")}
                </p>
              ) : null}
            </Card>

            <Card
              title={t("milestones.yourReview")}
              description={t("milestones.reviewEvidenceAndSystemResult")}
            >
              {!decisionRecorded && !milestoneVerified ? (
                <div className="flex flex-wrap items-center gap-3">
                  {attestations.status === "success" ? (
                    <Button
                      type="button"
                      size="md"
                      className="h-11 px-5 text-base"
                      disabled={!evidenceId || verificationStatus !== "MATCH" || !proofConfirmed || attestation.phase === "submitting" || transition.submitting}
                      onClick={() => void record("APPROVED")}
                    >
                      <Check className="h-5 w-5" aria-hidden="true" />
                      {t("milestones.approveMilestone")}
                    </Button>
                  ) : null}
                  <Link
                    to={correctionHref}
                    className="inline-flex items-center rounded-md border border-stone-300 px-4 py-2.5 text-base font-medium text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    {t("milestones.requestCorrection")}
                  </Link>
                  <Link
                    to={disputeHref}
                    className="inline-flex items-center rounded-md border border-stone-300 px-4 py-2.5 text-base font-medium text-stone-800 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  >
                    {t("milestones.raiseDispute")}
                  </Link>
                </div>
              ) : null}
              {!decisionRecorded && !milestoneVerified && attestations.status === "loading" ? (
                <p className="mb-3 text-sm text-stone-600">{t("milestones.checkingApprovalAvailability")}</p>
              ) : null}
              {!decisionRecorded && !milestoneVerified && verificationStatus !== "MATCH" ? (
                <p className="mt-3 text-sm text-stone-600">
                  {t("milestones.approvalRequiresMatchAndProof")}
                </p>
              ) : null}
              {attestation.error ? <ErrorState message={attestation.error} /> : null}
              {approvalRecorded && !milestoneVerified && currentVersionId ? (
                <div className="mt-4 border-t border-stone-200 pt-4" role="status">
                  <p className="font-semibold text-ms-primary">{t("milestones.approvalRecorded")}</p>
                  <p className="mt-1 text-sm text-stone-700">
                    {t("milestones.continueToCompleteVerification")}
                  </p>
                  <Link
                    className="mt-3 inline-flex items-center font-semibold text-ms-primary underline underline-offset-2"
                    to={`/verification?evidenceId=${encodeURIComponent(evidenceId)}&evidenceVersionId=${encodeURIComponent(currentVersionId)}&milestoneId=${encodeURIComponent(milestone.data.id)}&projectId=${encodeURIComponent(milestone.data.projectId)}`}
                  >
                    {t("milestones.markMilestoneVerified")}
                  </Link>
                </div>
              ) : null}
              {decisionRecorded && !approvalRecorded && !milestoneVerified ? (
                <p className="text-sm text-stone-700">{t("milestones.decisionAlreadyRecorded")}</p>
              ) : null}
              {milestoneVerified ? (
                <div className="mt-4 border-t border-stone-200 pt-4" role="status">
                  <p className="flex items-center gap-2 text-lg font-semibold text-ms-primary">
                    <Check className="h-5 w-5" aria-hidden="true" />
                    {t("milestones.milestoneVerifiedLabel")}
                  </p>
                  <p className="mt-1 text-sm text-stone-700">
                    {t("milestones.milestoneApprovedAndAdded")}
                  </p>
<div className="mt-3">
                    <ProjectNextActions
                      projectId={milestone.data.projectId}
                      contractorId={project.data?.contractorId}
                      lifecycleStatus={project.data?.lifecycleStatus}
                      allMilestonesVerified={readiness?.allVerified === true}
                      t={t}
                    />
                  </div>
                </div>
              ) : null}
              {transition.error ? <ErrorState message={transition.error} /> : null}
            </Card>

<details className="rounded-md border border-stone-200 bg-white px-4 py-3">
              <summary className="cursor-pointer font-semibold text-stone-800">
                {t("milestones.technicalDetailsAuditHistory")}
              </summary>
              <div className="mt-5 space-y-6 text-sm">
                <section aria-labelledby="verification-current-audit">
                  <h2 id="verification-current-audit" className="font-semibold text-stone-900">{t("milestones.currentRecord")}</h2>
                  <dl className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div><dt className="text-stone-500">{t("milestones.projectIdentifier")}</dt><dd className="break-all font-mono text-xs text-stone-800">{milestone.data.projectId}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.milestoneIdentifier")}</dt><dd className="break-all font-mono text-xs text-stone-800">{milestone.data.id}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.evidenceId")}</dt><dd className="break-all font-mono text-xs text-stone-800">{selectedEvidence?.id ?? t("common.notAvailable")}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.evidenceVersionId")}</dt><dd className="break-all font-mono text-xs text-stone-800">{currentVersionId ?? t("common.notAvailable")}</dd></div>
                    <div className="sm:col-span-2"><dt className="text-stone-500">{t("milestones.sha256Fingerprint")}</dt><dd className="break-all font-mono text-xs text-stone-800">{selectedEvidence?.sha256 ?? t("common.notAvailable")}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.verificationId")}</dt><dd className="break-all font-mono text-xs text-stone-800">{currentVerificationId}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.verificationSource")}</dt><dd className="text-stone-800">{currentVerificationSource}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.verificationStatus")}</dt><dd className="text-stone-800">{verificationStatus}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.blockchainProofStatus")}</dt><dd className="text-stone-800">{blockchainProofStatus}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.blockchainEventId")}</dt><dd className="break-all font-mono text-xs text-stone-800">{proofRecord?.id ?? t("common.notRecorded")}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.transactionHash")}</dt><dd className="break-all font-mono text-xs text-stone-800">{proofRecord?.txHash ?? t("common.notRecorded")}</dd></div>
                    <div><dt className="text-stone-500">{t("milestones.blockNumber")}</dt><dd className="text-stone-800">{proofRecord?.blockNumber ?? t("common.notRecorded")}</dd></div>
                  </dl>
                  {automaticVerification.error ? (
                    <p className="mt-3 break-words text-xs text-stone-600">{t("milestones.verificationDetail")}: {automaticVerification.error}</p>
                  ) : null}
                  {transition.result ? (
                    <p className="mt-3 text-xs text-stone-600">{t("milestones.recordedMilestoneState")}: {transition.result.milestone.status}</p>
                  ) : null}
                </section>

                <section aria-labelledby="verification-history-heading" className="border-t border-stone-200 pt-4">
                  <h2 id="verification-history-heading" className="font-semibold text-stone-900">{t("milestones.historicalVerificationRecords")}</h2>
                  {verificationHistoryStatus === "loading" ? (
                    <p className="mt-2 text-stone-600">{t("milestones.loadingVerificationHistory")}</p>
                  ) : isUnloadedStatus(verificationHistoryStatus) ? (
                    <p className="mt-2 text-stone-600">{t("milestones.verificationHistoryNotAvailable")}</p>
                  ) : verificationHistory.records.length === 0 ? (
                    <p className="mt-2 text-stone-600">{t("milestones.noEarlierVerificationRecords")}</p>
                  ) : (
                    <ol className="mt-3 space-y-4">
                      {verificationHistory.records.map((entry) => (
                        <li key={entry.verification.id} className="border-l-2 border-stone-200 pl-3">
                          <div className="flex flex-wrap items-center gap-2">
                            <VerificationStatus status={entry.verification.status} />
                            <time className="text-xs text-stone-500" dateTime={entry.verification.createdAt}>{entry.verification.createdAt}</time>
                          </div>
                          <dl className="mt-2 grid gap-2 sm:grid-cols-2">
                            <div><dt className="text-stone-500">{t("milestones.verificationIdLabel")}</dt><dd className="break-all font-mono text-xs text-stone-800">{entry.verification.id}</dd></div>
                            <div><dt className="text-stone-500">{t("milestones.sourceLabel")}</dt><dd className="text-stone-800">{entry.verification.source}</dd></div>
                            <div><dt className="text-stone-500">{t("milestones.evidenceVersionLabel")}</dt><dd className="break-all font-mono text-xs text-stone-800">{entry.evidenceId} / {entry.evidenceVersionId} (version {entry.versionNumber})</dd></div>
                            <div><dt className="text-stone-500">{t("milestones.sha256FingerprintLabel")}</dt><dd className="break-all font-mono text-xs text-stone-800">{entry.sha256}</dd></div>
                            <div><dt className="text-stone-500">{t("milestones.blockchainProofLabel2")}</dt><dd className="text-stone-800">{entry.proof?.confirmed ? t("verification.blockchainConfirmed") : entry.proof ? t("verification.blockchainPending") : t("verification.blockchainNotRecorded")}</dd></div>
                            {entry.proof ? (
                              <>
                                <div><dt className="text-stone-500">{t("milestones.transactionHashLabel")}</dt><dd className="break-all font-mono text-xs text-stone-800">{entry.proof.txHash ?? t("common.notRecorded")}</dd></div>
                                <div><dt className="text-stone-500">{t("milestones.blockNumberLabel")}</dt><dd className="text-stone-800">{entry.proof.blockNumber ?? t("common.notRecorded")}</dd></div>
                              </>
                            ) : null}
                          </dl>
                        </li>
                      ))}
                    </ol>
                  )}
                </section>

                <section aria-labelledby="milestone-history-heading" className="border-t border-stone-200 pt-4">
                  <h2 id="milestone-history-heading" className="font-semibold text-stone-900">{t("milestones.milestoneStatusHistory")}</h2>
                  {history.status === "loading" ? (
                    <p className="mt-2 text-stone-600">{t("milestones.loadingStatusHistory")}</p>
                  ) : isUnloadedStatus(history.status) ? (
                    <p className="mt-2 text-stone-600">
                      {history.status === "forbidden" || history.status === "unauthorized"
                        ? t("milestones.statusHistoryNotAvailableToYou")
                        : t("milestones.statusHistoryCouldNotBeLoaded")}
                    </p>
                  ) : (
                    <div className="mt-3">
                      <MilestoneHistoryTimeline entries={history.data ?? []} />
                    </div>
                  )}
                  {attestations.data?.length ? (
                    <div className="mt-4">
                      <h3 className="font-medium text-stone-800">{t("milestones.recordedClientDecisions")}</h3>
                      <ul className="mt-2 space-y-2">
                        {attestations.data.map((entry) => (
                          <li key={entry.id} className="border-l-2 border-stone-200 pl-3 text-stone-700">
                            {entry.decision} · {entry.verifierRole} · {entry.createdAt}
                            {entry.comment ? <p className="mt-1 whitespace-pre-wrap">{entry.comment}</p> : null}
                            <p className="break-all font-mono text-xs text-stone-500">{t("milestones.decisionId")}: {entry.id}</p>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}
                </section>
              </div>
            </details>
          </div>
        ) : null}
      </QueryPanel>
    </section>
  );
}
