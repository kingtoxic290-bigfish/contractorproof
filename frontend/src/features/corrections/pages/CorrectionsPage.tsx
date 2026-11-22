import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Field } from "../../../components/ui/Field";
import { PageHeader } from "../../../components/ui/PageHeader";
import { useAuth } from "../../../hooks/useAuth";
import { isUuid } from "../../verification/validation";
import { QueryPanel } from "../../shared/QueryPanel";
import { WorkflowStatusBadge } from "../../shared/WorkflowStatusBadge";
import { useAsyncResource } from "../../shared/useAsyncResource";
import { useEvidence } from "../../evidence/hooks/useEvidence";
import { listVerificationHistory, type VerificationHistoryEntry } from "../../verification/api/verificationHistoryApi";
import {
  createCorrection,
  listCorrections,
  markCorrectionUnderReview,
  resolveCorrection,
} from "../api/correctionsApi";
import type { PublicCorrection } from "../types";

function optionalUuid(value: string | null): string | undefined {
  const trimmed = value?.trim();
  return trimmed && isUuid(trimmed) ? trimmed : undefined;
}

/** Mirrors the backend CORRECTION_CREATE permission. */
const CREATE_ROLES = ["CONTRACTOR", "CLIENT", "CONSULTANT_ENGINEER", "ADMIN"] as const;
/** Mirrors the backend CORRECTION_RESOLVE permission. */
const RESOLVE_ROLES = ["ADMIN", "AUDITOR", "PROCUREMENT_OFFICER"] as const;

function ProofSummary({ label, proof }: { label: string; proof: PublicCorrection["originalProof"] }) {
  return (
    <Field label={label}>
      {proof ? (
        <span>
          {proof.eventType} · {proof.confirmationState}
          {proof.blockNumber !== null ? ` · block ${proof.blockNumber}` : ""}
          {proof.txHash ? (
            <span className="mt-1 block break-all font-mono text-xs text-stone-700">
              {proof.txHash}
            </span>
          ) : (
            <span className="mt-1 block text-xs text-stone-600">
              No transaction hash recorded.
            </span>
          )}
        </span>
      ) : (
        <span className="text-stone-600">No blockchain proof recorded.</span>
      )}
    </Field>
  );
}

export function CorrectionsPage() {
  const [searchParams] = useSearchParams();
  const projectId = optionalUuid(searchParams.get("projectId"));
  const milestoneId = optionalUuid(searchParams.get("milestoneId"));
  const evidenceContextId = optionalUuid(searchParams.get("evidenceId"));
  const eventContextId = optionalUuid(searchParams.get("originalEventId"));
  const { hasRole } = useAuth();
  const canCreate = hasRole(...CREATE_ROLES);
  const canResolve = hasRole(...RESOLVE_ROLES);

  const loader = useCallback(
    () => listCorrections({ projectId, milestoneId }),
    [projectId, milestoneId],
  );
  const query = useAsyncResource(loader);
  const records = query.data ?? [];
  const status = query.status === "success" && records.length === 0 ? "empty" : query.status;

  const [milestoneInput, setMilestoneInput] = useState(milestoneId ?? "");
  const validMilestoneId = optionalUuid(milestoneInput);
  const [selectedEventId, setSelectedEventId] = useState("");
  const [reasonInput, setReasonInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setMilestoneInput(milestoneId ?? "");
    setSelectedEventId("");
  }, [milestoneId]);

  const loadVerificationHistory = useCallback(() => listVerificationHistory(), []);
  const verificationHistory = useAsyncResource(loadVerificationHistory, Boolean(validMilestoneId));
  const evidence = useEvidence(validMilestoneId, undefined, Boolean(validMilestoneId));
  const eligibleRecords = useMemo(() => {
    if (!validMilestoneId || verificationHistory.status !== "success") return [];
    const evidenceById = new Map(evidence.records.map((record) => [record.id, record]));
    const byEvent = new Map<string, VerificationHistoryEntry>();
    for (const entry of verificationHistory.data ?? []) {
      const proof = entry.proof;
      if (
        entry.milestoneId !== validMilestoneId ||
        !proof ||
        proof.eventType !== "VERIFICATION" ||
        proof.referenceId !== entry.evidenceVersionId
      ) continue;
      const current = byEvent.get(proof.id);
      if (!current || Date.parse(entry.verification.createdAt) > Date.parse(current.verification.createdAt)) {
        byEvent.set(proof.id, entry);
      }
    }
    return [...byEvent.values()].map((entry) => ({
      ...entry,
      fileName: evidenceById.get(entry.evidenceId)?.fileName ?? `Evidence version ${entry.versionNumber}`,
    }));
  }, [evidence.records, validMilestoneId, verificationHistory.data, verificationHistory.status]);

  useEffect(() => {
    const contextualRecord = eligibleRecords.find(
      (entry) => entry.proof?.id === eventContextId,
    ) ?? eligibleRecords
      .filter((entry) => entry.evidenceId === evidenceContextId)
      .sort((left, right) => Date.parse(right.verification.createdAt) - Date.parse(left.verification.createdAt))[0];
    if (eligibleRecords.some((entry) => entry.proof?.id === selectedEventId)) {
      return;
    }
    if (contextualRecord?.proof) {
      setSelectedEventId(contextualRecord.proof.id);
    } else if (eligibleRecords.length === 1) {
      setSelectedEventId(eligibleRecords[0].proof!.id);
    } else if (!eligibleRecords.some((entry) => entry.proof?.id === selectedEventId)) {
      setSelectedEventId("");
    }
  }, [eligibleRecords, eventContextId, evidenceContextId, selectedEventId]);

  async function submitCorrection(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!optionalUuid(milestoneInput)) {
      setFormError("A valid milestone identifier is required.");
      return;
    }
    const selectedRecord = eligibleRecords.find((entry) => entry.proof?.id === selectedEventId);
    if (eligibleRecords.length === 0) return;
    if (!selectedRecord?.proof) {
      setFormError("Select a verification record before requesting a correction.");
      return;
    }
    if (!reasonInput.trim()) {
      setFormError("A reason is required.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createCorrection({
        milestoneId: milestoneInput.trim(),
        originalEventId: selectedRecord.proof.id,
        evidenceId: selectedRecord.evidenceId,
        reason: reasonInput.trim(),
      });
      setNotice(`Correction requested. Status: ${created.status}.`);
      setReasonInput("");
      await query.retry();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "The correction could not be requested.");
    } finally {
      setSubmitting(false);
    }
  }

  async function act(correctionId: string, action: "review" | "resolve", statusValue?: "APPROVED" | "REJECTED") {
    setNotice(null);
    try {
      if (action === "review") {
        await markCorrectionUnderReview(correctionId);
        setNotice("Correction moved to UNDER_REVIEW.");
      } else {
        const resolution = window.prompt(
          statusValue === "APPROVED"
            ? "Record the approval reason for this correction:"
            : "Record the rejection reason for this correction:",
        );
        if (resolution === null) return;
        if (!resolution.trim()) {
          setNotice("A resolution reason is required.");
          return;
        }
        await resolveCorrection({
          correctionId,
          status: statusValue ?? "APPROVED",
          resolution: resolution.trim(),
        });
        setNotice(`Correction ${statusValue}.`);
      }
      await query.retry();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The action could not be completed.");
    }
  }

  return (
    <section className="space-y-6">
      <PageHeader
        title="Corrections"
        description="A correction appends a new event and leaves the original verification event unchanged. Corrections never alter technical verification history."
      />

      {projectId || milestoneId ? (
        <p className="text-sm text-stone-600">
          {milestoneId
            ? "Showing correction records for the selected milestone. Only records you are authorized to read are returned."
            : "Showing correction records for the selected project. Only records you are authorized to read are returned."}
        </p>
      ) : null}

      {canCreate ? (
        <Card
          title="Request a correction"
          description="Corrections create a new record while preserving the original verification history."
        >
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={submitCorrection}>
            {milestoneId ? (
              <p className="text-sm text-stone-600 sm:col-span-2">
                For milestone {eligibleRecords[0]?.milestoneName ?? "under review"}.
              </p>
            ) : (
              <label className="block text-sm">
                <span className="mb-1 block font-medium text-stone-800">Milestone identifier</span>
                <input
                  className="w-full rounded-md border border-stone-300 px-3 py-2"
                  value={milestoneInput}
                  onChange={(event) => {
                    setMilestoneInput(event.target.value);
                    setSelectedEventId("");
                  }}
                  autoComplete="off"
                />
              </label>
            )}
            <fieldset className="sm:col-span-2" aria-describedby="correction-record-help">
              <legend className="mb-2 text-sm font-medium text-stone-800">Verification record</legend>
              <p id="correction-record-help" className="mb-3 text-sm text-stone-600">
                1. Select the verification record that needs correction. Its original history will remain unchanged.
              </p>
              {!validMilestoneId ? (
                <p className="text-sm text-stone-600">Enter a milestone identifier to load its verification records.</p>
              ) : verificationHistory.status === "loading" || evidence.status === "loading" ? (
                <p className="text-sm text-stone-600">Loading verification records...</p>
              ) : verificationHistory.status === "error" || evidence.status === "error" || evidence.status === "forbidden" ? (
                <p className="text-sm text-red-700">Verification records could not be loaded. Check milestone access and try again.</p>
              ) : eligibleRecords.length === 0 ? (
                <p className="text-sm text-stone-700">No verified record is available for correction for this milestone.</p>
              ) : (
                <div className="grid gap-3">
                  {eligibleRecords.map((entry) => {
                    const proof = entry.proof!;
                    const isSelected = selectedEventId === proof.id;
                    return (
                      <label key={proof.id} className={`block cursor-pointer rounded-md border p-3 ${isSelected ? "border-ms-primary bg-ms-primary-soft" : "border-stone-200 bg-white"}`}>
                        <span className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="verification-record"
                            value={proof.id}
                            checked={isSelected}
                            onChange={() => setSelectedEventId(proof.id)}
                            className="mt-1"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-semibold text-stone-900">{entry.fileName}</span>
                            <span className="mt-1 block text-sm text-stone-700">Result: {entry.verification.status}</span>
                            <span className="block text-sm text-stone-700">Verification status: {entry.verification.status}</span>
                            <span className="block text-sm text-stone-700">Blockchain proof: {proof.confirmed ? "Confirmed" : "Pending"}</span>
                            <span className="mt-1 block text-sm font-medium text-ms-primary">{isSelected ? "Selected" : "Select this record"}</span>
                            <details className="mt-2 text-xs text-stone-600" onClick={(event) => event.stopPropagation()}>
                              <summary className="cursor-pointer">Technical details</summary>
                              <p className="mt-1 break-all font-mono">Blockchain event ID: {proof.id}</p>
                              <p className="break-all font-mono">Verification ID: {entry.verification.id}</p>
                            </details>
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </fieldset>
            <div className="sm:col-span-2">
              <p className="mb-1 text-sm font-medium text-stone-800">2. Explain what needs correction</p>
            </div>
            <label className="block text-sm sm:col-span-2">
              <span className="mb-1 block font-medium text-stone-800">Reason</span>
              <textarea
                className="w-full rounded-md border border-stone-300 px-3 py-2"
                rows={2}
                value={reasonInput}
                onChange={(event) => setReasonInput(event.target.value)}
              />
            </label>
            <div className="sm:col-span-2">
              <p className="mb-2 text-sm text-stone-600">3. Request correction. The original record remains unchanged.</p>
              <Button type="submit" disabled={submitting}>
                {submitting ? "Requesting..." : "Request correction"}
              </Button>
            </div>
            {formError ? <p className="text-sm text-[#991b1b]">{formError}</p> : null}
            {notice ? <p className="text-sm text-stone-700">{notice}</p> : null}
          </form>
        </Card>
      ) : null}

      <QueryPanel
        status={status}
        error={query.error}
        onRetry={() => void query.retry()}
        loadingMessage="Loading corrections..."
        emptyTitle="No corrections are visible to you."
        emptyDescription="Corrections raised on projects you can access will appear here."
      >
        <ul className="grid gap-4">
          {records.map((record) => (
            <li key={record.id}>
              <Card
                title="Correction request"
                description={`Raised ${record.createdAt}`}
              >
                <div className="space-y-3">
                  <WorkflowStatusBadge status={record.status} />
                  <Field label="Reason">
                    <span className="block">{record.reason}</span>
                  </Field>
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <Field label="Milestone" mono>
                      {record.milestoneId}
                    </Field>
                    <details className="text-sm">
                      <summary className="cursor-pointer font-medium text-stone-700">Technical details</summary>
                      <Field label="Original blockchain event" mono>{record.originalEventId}</Field>
                    </details>
                    <Field label="Evidence" mono>
                      {record.evidenceId ?? "Not linked to a specific evidence record"}
                    </Field>
                    <Field label="Raised by" mono>
                      {record.actorId}
                    </Field>
                    <ProofSummary label="Original event proof" proof={record.originalProof} />
                    <ProofSummary label="Correction event proof" proof={record.blockchainProof} />
                  </dl>

                  {record.resolutions.length > 0 ? (
                    <div className="rounded-lg border border-stone-200 bg-stone-50 p-3">
                      <p className="text-sm font-medium text-stone-900">Review history</p>
                      <ul className="mt-2 space-y-2">
                        {record.resolutions.map((resolution) => (
                          <li key={resolution.id} className="text-sm text-stone-700">
                            <WorkflowStatusBadge status={resolution.status} className="mr-2" />
                            {resolution.resolution}
                            <span className="block text-xs text-stone-500">
                              {resolution.resolvedByRole} · {resolution.createdAt}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : null}

                  {canResolve ? (
                    <div className="flex flex-wrap gap-2">
                      {record.status === "OPEN" ? (
                        <Button onClick={() => void act(record.id, "review")}>Start review</Button>
                      ) : null}
                      {record.status === "OPEN" || record.status === "UNDER_REVIEW" ? (
                        <>
                          <Button onClick={() => void act(record.id, "resolve", "APPROVED")}>
                            Approve
                          </Button>
                          <Button onClick={() => void act(record.id, "resolve", "REJECTED")}>
                            Reject
                          </Button>
                        </>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </Card>
            </li>
          ))}
        </ul>
      </QueryPanel>
    </section>
  );
}