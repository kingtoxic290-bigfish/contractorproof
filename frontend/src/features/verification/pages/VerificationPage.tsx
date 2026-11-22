import { FormEvent, useCallback, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import type { PublicEvidence } from "../../evidence/types";
import { useMilestone } from "../../milestones/hooks/useMilestone";
import { useMilestoneHistory, useMilestoneTransition } from "../../milestones/hooks/useMilestoneHistory";
import { useOfficialProjectPassport } from "../../passports/hooks/useOfficialProjectPassport";
import { QueryPanel } from "../../shared/QueryPanel";
import { useAsyncResource } from "../../shared/useAsyncResource";
import { listAttestations } from "../api/attestationApi";
import { AttestationForm } from "../components/AttestationForm";
import { EvidenceReview } from "../components/EvidenceReview";
import { HumanReview } from "../components/HumanReview";
import { VerificationCompare } from "../components/VerificationCompare";
import { VerificationHistory } from "../components/VerificationHistory";
import { isUuid } from "../validation";

function optionalUuid(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && isUuid(trimmed) ? trimmed : undefined;
}

function reviewPath(record: PublicEvidence, projectId?: string): string {
  const params = new URLSearchParams();
  params.set("evidenceId", record.id);
  params.set("milestoneId", record.milestoneId);
  if (projectId) {
    params.set("projectId", projectId);
  }
  if (record.currentVersionId) {
    params.set("evidenceVersionId", record.currentVersionId);
  }
  return `/verification?${params.toString()}`;
}

export function VerificationPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const projectId = optionalUuid(searchParams.get("projectId"));
  const milestoneId = optionalUuid(searchParams.get("milestoneId"));
  const evidenceId = optionalUuid(searchParams.get("evidenceId"));
  const evidenceVersionId = optionalUuid(searchParams.get("evidenceVersionId"));
  const { status, records, error, retry } = useEvidence(milestoneId, projectId);
  const { hasRole } = useAuth();
  const [projectInput, setProjectInput] = useState(projectId ?? "");
  const [milestoneInput, setMilestoneInput] = useState(milestoneId ?? "");

  const selected =
    evidenceId != null ? (records.find((record) => record.id === evidenceId) ?? null) : null;
  const selectedVersionId = selected?.currentVersionId ?? evidenceVersionId;
  const selectedMilestoneId = selected?.milestoneId ?? milestoneId;
  const milestone = useMilestone(selectedMilestoneId);
  const history = useMilestoneHistory(selectedMilestoneId);
  const transition = useMilestoneTransition(selectedMilestoneId, history);
  const projectPassport = useOfficialProjectPassport(milestone.data?.projectId);
  const loadAttestations = useCallback(
    () => listAttestations({ evidenceId: selected?.id, milestoneId: selectedMilestoneId }),
    [selected?.id, selectedMilestoneId],
  );
  const attestations = useAsyncResource(
    loadAttestations,
    Boolean(selected?.id && selectedMilestoneId),
  );
  const approvedAttestationCount = (attestations.data ?? []).filter(
    (attestation) =>
      attestation.evidenceId === selected?.id &&
      attestation.milestoneId === selectedMilestoneId &&
      attestation.decision === "APPROVED",
  ).length;
  const milestoneStatus = transition.result?.milestone.status ?? milestone.data?.status;
  const passportMilestone = projectPassport.data?.milestones.find(
    (record) => record.id === selectedMilestoneId,
  );
  const requiredApprovalCount = milestone.data?.policyId
    ? projectPassport.status === "success"
      ? passportMilestone?.policy?.requiredApprovals ?? 1
      : null
    : 1;
  const approvalsSatisfied =
    requiredApprovalCount !== null && approvedAttestationCount >= requiredApprovalCount;
  const canCompleteMilestone =
    hasRole("CLIENT", "ADMIN") &&
    Boolean(selected?.id && selectedMilestoneId) &&
    milestone.status === "success" &&
    milestoneStatus === "PENDING_VERIFICATION" &&
    attestations.status === "success" &&
    approvalsSatisfied;
  const selectedPassportEvidence = passportMilestone?.evidence.find(
    (entry) => entry.id === selected?.id,
  );
  const selectedPassportVersion = selectedPassportEvidence?.versions.find(
    (version) => version.id === selectedVersionId,
  );
  const blockchainProofStatus = projectPassport.status === "loading"
    ? "Loading proof status..."
    : selectedPassportVersion?.blockchainProof?.confirmed
      ? "Confirmed"
      : selectedPassportVersion?.blockchainProof
        ? "Pending"
        : "Unavailable";
  const navigationProjectId = projectId ?? milestone.data?.projectId;
  const clientDecision = attestations.status === "loading"
    ? "Checking recorded decision"
    : approvalsSatisfied
      ? "Approval recorded"
      : attestations.data?.some((entry) => entry.decision === "REJECTED")
        ? "Rejection recorded"
        : attestations.status === "success"
          ? "Awaiting approval"
          : "Decision status unavailable";
  const nextAction = milestoneStatus === "VERIFIED"
    ? "Milestone verified. Continue to Project Detail for the next step."
    : canCompleteMilestone
      ? "Complete milestone verification."
      : !selected
        ? "Select submitted evidence to see the current review state."
        : selected.verificationStatus !== "MATCH" || blockchainProofStatus !== "Confirmed"
          ? "Review the integrity result. Approval requires MATCH and confirmed blockchain proof."
          : "Review the evidence and record the client decision in Milestone Review.";

  function applyFilters(event: FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (optionalUuid(projectInput)) {
      next.set("projectId", projectInput.trim());
    }
    if (optionalUuid(milestoneInput)) {
      next.set("milestoneId", milestoneInput.trim());
    }
    if (evidenceId) {
      next.set("evidenceId", evidenceId);
    }
    if (evidenceVersionId) {
      next.set("evidenceVersionId", evidenceVersionId);
    }
    setSearchParams(next);
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Milestone verification"
        description="Complete the milestone after reviewing the stored fingerprint, audit history, and human attestation."
      />

      {selectedMilestoneId ? (
        <nav aria-label="Workflow breadcrumb" className="text-sm text-stone-600">
          <ol className="flex flex-wrap items-center gap-2">
            {navigationProjectId ? (
              <li>
                <Link className="font-medium text-ms-primary underline underline-offset-2" to={`/projects/${encodeURIComponent(navigationProjectId)}`}>
                  Project
                </Link>
              </li>
            ) : null}
            {navigationProjectId ? <li aria-hidden="true">/</li> : null}
            <li>
              <Link className="font-medium text-ms-primary underline underline-offset-2" to={`/milestones/${encodeURIComponent(selectedMilestoneId)}`}>
                Milestone
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-semibold text-stone-900">Milestone verification</li>
          </ol>
        </nav>
      ) : null}

      {selectedMilestoneId ? (
        <section aria-label="Current position" className="border-b border-stone-200 pb-4">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-stone-500">Current position</h2>
          <dl className="mt-2 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-stone-500">Evidence</dt><dd className="font-medium text-stone-900">{selected ? "Evidence submitted" : "Not selected"}</dd></div>
            <div><dt className="text-stone-500">Integrity check</dt><dd className="font-medium text-stone-900">{selected?.verificationStatus ?? "Not available"}</dd></div>
            <div><dt className="text-stone-500">Blockchain proof</dt><dd className="font-medium text-stone-900">{blockchainProofStatus}</dd></div>
            <div><dt className="text-stone-500">Client decision</dt><dd className="font-medium text-stone-900">{clientDecision}</dd></div>
          </dl>
          <p className="mt-3 text-sm font-semibold text-stone-900">Next action</p>
          <p className="mt-1 text-sm text-stone-700">{nextAction}</p>
          {selected && hasRole("CLIENT", "ADMIN") && milestoneStatus !== "VERIFIED" ? (
            <Link
              className="mt-2 inline-flex text-sm font-semibold text-ms-primary underline underline-offset-2"
              to={`/milestones/${encodeURIComponent(selectedMilestoneId)}/review`}
            >
              Open Milestone Review
            </Link>
          ) : null}
        </section>
      ) : null}

      <details className="rounded-lg border border-stone-200 bg-white px-4 py-3">
        <summary className="cursor-pointer font-semibold text-stone-800">Technical verification and audit details</summary>
        <div className="mt-5 space-y-6">
          <Card
            title="1. Submitted evidence"
            description="Evidence records and their stored fingerprints. Select a record to inspect its technical history."
          >
            <form className="grid gap-3 sm:grid-cols-2" onSubmit={applyFilters}>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-stone-800">Project identifier</span>
                <input
                  className="w-full rounded-md border border-stone-300 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  value={projectInput}
                  onChange={(event) => setProjectInput(event.target.value)}
                  autoComplete="off"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-stone-800">Milestone identifier</span>
                <input
                  className="w-full rounded-md border border-stone-300 px-3 py-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                  value={milestoneInput}
                  onChange={(event) => setMilestoneInput(event.target.value)}
                  autoComplete="off"
                />
              </label>
              <div className="sm:col-span-2">
                <Button type="submit">Apply filters</Button>
              </div>
            </form>
            <p className="mt-3 text-sm text-stone-600">
              Open evidence from the {" "}
              <Link
                className="font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
                to="/evidence"
              >
                evidence
              </Link>{" "}
              page, or navigate here from a project or milestone.
            </p>
          </Card>

          <QueryPanel
            status={status}
            error={error}
            onRetry={() => void retry()}
            loadingMessage="Loading evidence for review..."
            emptyTitle="No evidence is currently available to review."
            emptyDescription="No evidence records were returned for the current filter. Adjust the project or milestone filter, or open evidence from the evidence page."
          >
            <ul className="grid gap-3">
              {records.map((record) => {
                const active = record.id === evidenceId;
                return (
                  <li key={record.id}>
                    <Link
                      to={reviewPath(record, projectId)}
                      className={`block rounded-md border px-3 py-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary ${
                        active ? "border-ms-primary bg-ms-primary-soft" : "border-stone-200 bg-white hover:bg-stone-50"
                      }`}
                    >
                      <p className="text-sm font-medium text-stone-900">{record.fileName}</p>
                      <p className="mt-1 text-sm text-stone-600">
                        Workflow {record.status} · Fingerprint compare {record.verificationStatus}
                      </p>
                      <p className="mt-1 break-all font-mono text-xs text-stone-700">{record.sha256}</p>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </QueryPanel>

          <EvidenceReview
            evidence={selected}
            evidenceId={evidenceId}
            evidenceVersionId={selectedVersionId}
            milestoneId={selectedMilestoneId}
            projectId={projectId}
          />

          <section aria-label="Technical verification" className="space-y-6">
            <h2 className="font-serif text-2xl text-stone-900">2. Technical verification</h2>
            <p className="text-sm text-stone-600">
              Results are system-controlled and immutable to users. Only authorized internal reviewers can request a new technical comparison.
            </p>
            <VerificationHistory evidenceId={evidenceId} evidenceVersionId={selectedVersionId} />
            <VerificationCompare
              evidenceId={evidenceId}
              evidenceVersionId={selectedVersionId}
              projectName={projectPassport.data?.project.name}
              milestoneName={milestone.data?.name}
              evidenceName={selected?.fileName}
              attestationSummary={
                attestations.status === "success"
                  ? approvalsSatisfied
                    ? "Approved by an authorized reviewer."
                    : attestations.data?.some((entry) => entry.decision === "REJECTED")
                      ? "Rejected by an authorized reviewer."
                      : "Awaiting authorized approval."
                  : "No attestation record yet."
              }
              blockchainStatus={blockchainProofStatus}
            />
          </section>

          <section aria-label="Human review" className="space-y-6">
            <h2 className="font-serif text-2xl text-stone-900">3. Human review</h2>
            <p className="text-sm text-stone-600">
              Human review is separate from technical verification. Correction and dispute records use their own authorized workflows.
            </p>
            <HumanReview evidenceId={evidenceId} milestoneId={selectedMilestoneId} projectId={projectId} />
          </section>

          <section aria-label="Attestation" className="space-y-6">
            <h2 className="font-serif text-2xl text-stone-900">4. Attestation</h2>
            <p className="text-sm text-stone-600">
              An explicit decision recorded separately from the technical comparison. Available only where the backend role and project policy permit it.
            </p>
            <AttestationForm
              evidenceId={evidenceId}
              milestoneId={selectedMilestoneId}
              onRecorded={() => void attestations.retry()}
            />
          </section>
        </div>
      </details>

      {selected && selectedMilestoneId ? (
        <Card
          title="Complete milestone verification"
        >
          {milestoneStatus === "VERIFIED" ? (
            <div className="space-y-4" role="status">
              <div>
                <p className="text-lg font-semibold text-ms-primary">Milestone Verified ✓</p>
                <p className="mt-1 text-sm text-stone-700">
                  This milestone has been approved and recorded as verified.
                </p>
              </div>
              <dl className="grid gap-2 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-stone-500">Integrity check</dt>
                  <dd className="font-medium text-stone-800">
                    {selected.verificationStatus === "MATCH" ? "MATCH ✓" : selected.verificationStatus}
                  </dd>
                </div>
                <div>
                  <dt className="text-stone-500">Client approval</dt>
                  <dd className="font-medium text-stone-800">Recorded ✓</dd>
                </div>
                <div>
                  <dt className="text-stone-500">Blockchain proof</dt>
                  <dd className="font-medium text-stone-800">{blockchainProofStatus}</dd>
                </div>
              </dl>
              {navigationProjectId ? (
                <Link
                  className="inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-hover"
                  to={`/projects/${encodeURIComponent(navigationProjectId)}`}
                >
                  Continue to project next step
                </Link>
              ) : null}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-stone-700">Client approval</p>
                {attestations.status === "loading" ? (
                  <p className="mt-1 text-sm text-stone-600">Checking recorded approvals...</p>
                ) : attestations.status === "success" ? (
                  <>
                    {requiredApprovalCount === null ? (
                      <p className="mt-1 text-sm text-stone-600">
                        {projectPassport.status === "loading"
                          ? "Approval requirements are loading before this milestone can be verified."
                          : "Approval requirements could not be loaded, so this milestone cannot be verified yet."}
                      </p>
                    ) : requiredApprovalCount === 1 ? (
                      <p className="mt-1 text-sm font-semibold text-stone-800">
                        {approvalsSatisfied ? "Recorded ✓" : "Awaiting approval"}
                      </p>
                    ) : (
                      <>
                        <p className="mt-1 text-sm font-semibold text-stone-800">
                          {Math.min(approvedAttestationCount, requiredApprovalCount)} of {requiredApprovalCount} required approvals recorded
                          {approvalsSatisfied ? " ✓" : ""}
                        </p>
                        {!approvalsSatisfied ? (
                          <p className="mt-1 text-sm text-stone-600">
                            Additional approval required before this milestone can be verified.
                          </p>
                        ) : null}
                      </>
                    )}
                  </>
                ) : (
                  <p className="mt-1 text-sm text-stone-600" role="alert">
                    Approval status could not be loaded, so this milestone cannot be verified yet.
                  </p>
                )}
              </div>
              {canCompleteMilestone ? (
                <div>
                  <p className="mb-3 text-sm text-stone-700">
                    The evidence has been reviewed and approved. This milestone is ready to be marked as verified.
                  </p>
                  <Button
                    type="button"
                    disabled={transition.submitting}
                    onClick={() => void transition.submit({ status: "VERIFIED", evidenceId: selected.id })}
                  >
                    {transition.submitting ? "Recording..." : "Mark Milestone Verified"}
                  </Button>
                </div>
              ) : null}
            </div>
          )}
          {transition.error ? <p role="alert" className="mt-3 text-sm text-red-700">{transition.error}</p> : null}
        </Card>
      ) : null}
    </section>
  );
}
