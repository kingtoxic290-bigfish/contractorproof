import { ArrowLeft, ContactRound } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { QueryPanel } from "../../shared/QueryPanel";
import { StateLabel } from "../../shared/StateLabel";
import { milestoneReadiness } from "../../projects/components/ProjectLifecyclePanel";
import { ProjectJourney, projectJourneySteps } from "../../projects/components/ProjectJourney";
import { useProject } from "../../projects/hooks/useProject";
import { projectLifecycleLabel } from "../../projects/types";
import { PassportTimeline } from "../components/PassportTimeline";
import { ProjectHistoryCard } from "../components/ProjectHistoryCard";
import { useOfficialProjectPassport } from "../hooks/useOfficialProjectPassport";
import { useAuth } from "../../../hooks/useAuth";

export function PassportDetailPage() {
  const { projectId } = useParams();
  const passport = useOfficialProjectPassport(projectId);
  const project = useProject(projectId);
  const { user, hasRole } = useAuth();
  const canManageLifecycle = hasRole("ADMIN") ||
    (hasRole("CLIENT") && (!project.data?.clientId || !user?.id || user.id === project.data.clientId));
  const readiness = passport.data
    ? milestoneReadiness(passport.data.milestones.map((milestone) => ({ status: milestone.status })))
    : null;
  const currentMilestone = passport.data?.milestones.find((milestone) => milestone.status !== "VERIFIED");
  const currentEvidence = currentMilestone?.evidence.find((evidence) => evidence.status === "PENDING_VERIFICATION") ??
    currentMilestone?.evidence[0];
  const currentVersion = currentEvidence?.versions.find((version) => version.id === currentEvidence.currentVersionId);
  const awaitingEvidenceReview = currentEvidence?.status === "PENDING_VERIFICATION";
  const requiredApprovals = currentMilestone?.policy?.requiredApprovals ?? 1;
  const approvedEvidence = currentMilestone?.status === "PENDING_VERIFICATION"
    ? currentMilestone.evidence.find((evidence) =>
        evidence.attestations.filter((attestation) => attestation.decision === "APPROVED").length >= requiredApprovals &&
        evidence.versions.some((version) =>
          version.id === evidence.currentVersionId &&
          version.verificationStatus === "MATCH" &&
          version.blockchainProof?.confirmed === true,
        ),
      )
    : undefined;
  const approvedVersion = approvedEvidence?.versions.find((version) => version.id === approvedEvidence.currentVersionId);
  const currentDecision = currentEvidence?.attestations.some((attestation) => attestation.decision === "APPROVED")
    ? "Approved"
    : currentEvidence?.attestations.some((attestation) => attestation.decision === "REJECTED")
      ? "Rejected"
      : currentEvidence
        ? "Awaiting decision"
        : "Not started";
  const currentProof = currentVersion?.blockchainProof;
  const currentProofStatus = currentProof?.confirmed
    ? "CONFIRMED"
    : currentProof
      ? "PENDING"
      : "UNAVAILABLE";
  const currentPosition = project.data?.lifecycleStatus === "COMPLETED"
    ? "Project Completed. This project is now part of the contractor's completed history."
    : currentEvidence
      ? `Evidence has been submitted for ${currentMilestone?.name}. Integrity checking, blockchain proof, and the client decision are separate records.`
      : currentMilestone
        ? `${currentMilestone.name} is the current milestone. Its recorded status is ${currentMilestone.status.toLowerCase().replace(/_/g, " ")}.`
        : readiness?.allVerified
          ? "All recorded milestones are verified. Project lifecycle completion is a separate client decision."
          : "No current milestone has been returned in the Passport records.";
  const nextAction = project.data?.lifecycleStatus === "COMPLETED"
    ? "Project Completed"
    : approvedEvidence && approvedVersion && canManageLifecycle
      ? "Complete milestone verification"
      : approvedEvidence && !canManageLifecycle
        ? "Awaiting client milestone verification"
        : awaitingEvidenceReview
          ? canManageLifecycle
            ? currentVersion?.verificationStatus === "MATCH" && currentProof?.confirmed
              ? "Review the integrity result and make your decision"
              : "Review submitted evidence and its integrity result"
            : "Awaiting client review"
          : currentMilestone?.status === "IN_PROGRESS"
            ? hasRole("CONTRACTOR")
              ? "Submit evidence for the current milestone"
              : "Waiting for contractor evidence"
            : currentMilestone?.status === "PENDING"
              ? hasRole("CONTRACTOR")
                ? "Start the current milestone"
                : "The contractor needs to start the current milestone"
              : project.data?.lifecycleStatus === "UNDER_FINAL_REVIEW" && canManageLifecycle
                ? "Complete project"
                : project.data?.lifecycleStatus === "UNDER_FINAL_REVIEW"
                  ? "Awaiting the client's completion decision"
                  : project.data?.lifecycleStatus === "EXECUTION_COMPLETE" && canManageLifecycle
                    ? "Submit for final review"
                    : project.data?.lifecycleStatus === "EXECUTION_COMPLETE"
                      ? "Awaiting the client's final review decision"
                      : readiness?.total === 0
                        ? canManageLifecycle
                          ? "Create the first milestone"
                          : "Waiting for the client to create the first milestone"
                        : readiness?.allVerified
                          ? canManageLifecycle && project.data?.lifecycleStatus === "IN_PROGRESS"
                            ? "Finish execution or add another milestone"
                            : canManageLifecycle
                              ? "Continue the project lifecycle from Project Detail"
                              : "All milestones are verified; the client records the next project lifecycle decision"
                          : currentMilestone
                            ? "Continue the current milestone from Project Detail"
                            : "Open Project Detail to see the next valid action";
  const nextActionHref = project.data?.lifecycleStatus === "COMPLETED"
    ? `/contractors/${encodeURIComponent(passport.data?.contractor.id ?? "")}/passport`
    : approvedEvidence && approvedVersion && currentMilestone && canManageLifecycle
      ? `/verification?evidenceId=${encodeURIComponent(approvedEvidence.id)}&evidenceVersionId=${encodeURIComponent(approvedVersion.id)}&milestoneId=${encodeURIComponent(currentMilestone.id)}&projectId=${encodeURIComponent(project.data?.id ?? "")}`
      : awaitingEvidenceReview && currentMilestone && canManageLifecycle
        ? `/milestones/${encodeURIComponent(currentMilestone.id)}/review`
        : awaitingEvidenceReview && projectId
          ? `/projects/${encodeURIComponent(projectId)}`
          : currentMilestone?.status === "IN_PROGRESS" && hasRole("CONTRACTOR") && projectId
            ? `/evidence?projectId=${encodeURIComponent(projectId)}&milestoneId=${encodeURIComponent(currentMilestone.id)}`
            : readiness?.total === 0 && canManageLifecycle && projectId
              ? `/projects/${encodeURIComponent(projectId)}/milestones/new`
              : readiness?.allVerified && project.data?.lifecycleStatus === "IN_PROGRESS" && projectId
                ? `/projects/${encodeURIComponent(projectId)}`
        : currentMilestone
          ? `/milestones/${encodeURIComponent(currentMilestone.id)}`
          : projectId
            ? `/projects/${encodeURIComponent(projectId)}#project-lifecycle`
            : "/projects";

  return (
    <section className="space-y-6">
      <PageHeader
        title="Project Passport"
        description="A record of one project: contractor identity, milestones, evidence, verification outcomes, attestations, and blockchain proof events."
        icon={ContactRound}
      />
      <Link
        to="/passports"
        className="inline-flex items-center gap-2 text-sm font-semibold text-ms-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to passports
      </Link>

      <QueryPanel
        status={passport.status}
        error={passport.error}
        onRetry={() => void passport.retry()}
        loadingMessage="Loading project passport..."
      >
        {passport.data ? (
          <div className="space-y-6">
            <section aria-label="Project story" className="space-y-4 border-b border-stone-200 pb-5">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-stone-900">{passport.data.project.name}</h2>
                <p className="mt-1 text-sm text-stone-700">
                  Contractor: <span className="font-semibold">{passport.data.contractor.legalName}</span>
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-2" aria-label="Project status">
                  <span className="text-sm font-medium text-stone-600">Project status</span>
                  {project.data?.lifecycleStatus ? (
                    <StateLabel value={projectLifecycleLabel(project.data.lifecycleStatus)} />
                  ) : (
                    <span className="text-sm text-stone-700">Status unavailable</span>
                  )}
                </div>
                {readiness ? (
                  <p className="mt-2 text-sm text-stone-700">
                    {readiness.verified} of {readiness.total} recorded milestones verified
                  </p>
                ) : null}
              </div>

              {project.data?.lifecycleStatus && readiness ? (
                <ProjectJourney steps={projectJourneySteps(project.data.lifecycleStatus, readiness)} />
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Current position</h3>
                  <p className="mt-1 text-sm leading-6 text-stone-800">{currentPosition}</p>
                  {currentEvidence ? (
                    <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
                      <div><dt className="text-stone-500">Evidence</dt><dd className="font-medium text-stone-900">Evidence submitted</dd></div>
                      <div><dt className="text-stone-500">Integrity check</dt><dd className="font-medium text-stone-900">{currentVersion?.verificationStatus ?? "Not checked"}</dd></div>
                      <div><dt className="text-stone-500">Blockchain proof</dt><dd className="font-medium text-stone-900">{currentProofStatus}</dd></div>
                      <div><dt className="text-stone-500">Client decision</dt><dd className="font-medium text-stone-900">{currentDecision}</dd></div>
                    </dl>
                  ) : null}
                </div>
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-stone-500">Next step</h3>
                  <p className="mt-1 text-sm font-semibold text-stone-900">{nextAction}</p>
                  {project.data?.lifecycleStatus === "COMPLETED" || canManageLifecycle || hasRole("CONTRACTOR", "AUDITOR", "PROCUREMENT_OFFICER") ? (
                    <Link
                      className="mt-2 inline-flex text-sm font-semibold text-ms-primary underline underline-offset-2"
                      to={nextActionHref}
                    >
                      {project.data?.lifecycleStatus === "COMPLETED"
                        ? "View Contractor Passport"
                        : awaitingEvidenceReview && canManageLifecycle
                          ? approvedEvidence && approvedVersion
                            ? "Complete milestone verification"
                            : "Review Evidence"
                          : awaitingEvidenceReview
                            ? "Open Project Detail"
                          : currentMilestone?.status === "IN_PROGRESS" && hasRole("CONTRACTOR")
                            ? "Submit Evidence"
                          : currentMilestone?.status === "PENDING" && hasRole("CONTRACTOR")
                            ? "Start Milestone"
                          : canManageLifecycle
                            ? "Continue project workflow"
                            : "Open Project Detail"}
                    </Link>
                  ) : null}
                </div>
              </div>
            </section>

            <details className="border-t border-stone-200 pt-4">
              <summary className="cursor-pointer font-semibold text-stone-800">Technical &amp; Audit Details</summary>
              <div className="mt-5 space-y-6">
            <Card title="REGULATORY · CRB" description="Registration information returned from the CRB source. This is separate from procurement history." icon={ContactRound}>
              <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="min-w-0">
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Legal name</dt>
                  <dd className="mt-1 break-words text-sm font-semibold text-stone-900">{passport.data.contractor.legalName}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs uppercase tracking-wide text-stone-500">Contractor ID</dt>
                  <dd className="mt-1 break-all font-mono text-xs text-stone-900">{passport.data.contractor.id}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-xs uppercase tracking-wide text-stone-500">CRB registration</dt>
                  <dd className="mt-1 break-words text-sm text-stone-900">{passport.data.contractor.crbRegistrationNumber ?? "Not provided"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">CRB category / type / class</dt>
                  <dd className="mt-1 text-sm text-stone-900">
                    {[passport.data.contractor.crbCategory, passport.data.contractor.crbType, passport.data.contractor.crbClass]
                      .filter((value): value is string => value !== null).join(" / ") || "Not provided"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">CRB status</dt>
                  <dd className="mt-1 text-sm text-stone-900">{passport.data.contractor.crbStatus ?? "Not provided"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">CRB last verified</dt>
                  <dd className="mt-1 text-sm text-stone-900">{passport.data.contractor.crbLastVerifiedAt ?? "Not provided"}</dd>
                </div>
                <div>
                  <dt className="text-xs uppercase tracking-wide text-stone-500">CRB source</dt>
                  <dd className="mt-1 text-sm text-stone-900">{passport.data.contractor.crbSource ?? "Not provided"}</dd>
                </div>
              </dl>
            </Card>

            <section aria-label="NeST procurement records" className="space-y-3">
              <div>
                <h2 className="font-serif text-xl text-stone-900">PROCUREMENT · NeST</h2>
                <p className="mt-1 text-sm text-stone-600">Procurement information sourced from NeST. A tender, award, or contract is not a contractor verification or performance assessment.</p>
              </div>
              {passport.data.contractor.procurementRecords.length === 0 ? (
                <Card><p className="text-sm text-stone-600">No procurement records have been explicitly linked to this contractor.</p></Card>
              ) : passport.data.contractor.procurementRecords.map((record) => (
                <Card key={`${record.sourceSystem}:${record.externalReference}`}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{record.sourceSystem === "SANDBOX_DEMO" ? "DEMO / SANDBOX" : "NeST / PPRA · Public OCDS"}</p>
                  <p className="mt-1 break-all font-mono text-xs text-stone-600">OCID {record.externalReference}</p>
                  {record.sourceRecordId ? <p className="mt-1 text-xs text-stone-600">Source record: {record.sourceRecordId}</p> : null}
                  <p className="mt-1 break-all text-xs text-stone-600">Source: {record.sourceReference}</p>
                  <p className="mt-1 text-xs text-stone-600">Linked {record.linkedAt}</p>
                  <ol className="mt-3 space-y-3 border-t border-stone-200 pt-3">
                    {record.observations.map((observation) => (
                      <li key={observation.id} className="border-b border-stone-100 pb-3 last:border-0 last:pb-0">
                        <p className="font-medium text-stone-900">{observation.title ?? observation.tenderReference ?? "Procurement release"}</p>
                        <p className="mt-1 text-xs text-stone-600">Release {observation.releaseId} · Retrieved {observation.retrievedAt}</p>
                        <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
                          <div><dt className="text-xs uppercase text-stone-500">Buyer</dt><dd className="text-stone-800">{observation.buyerName ?? "Not published"}</dd></div>
                          <div><dt className="text-xs uppercase text-stone-500">Tender stage</dt><dd className="text-stone-800">{observation.tenderStatus ?? "Unknown"}</dd></div>
                          <div><dt className="text-xs uppercase text-stone-500">Award</dt><dd className="text-stone-800">{observation.awardStatus ?? "Not published"}</dd></div>
                          <div><dt className="text-xs uppercase text-stone-500">Contract</dt><dd className="text-stone-800">{observation.contractReference ?? "Not published"}{observation.contractStatus ? ` · ${observation.contractStatus}` : ""}</dd></div>
                          <div><dt className="text-xs uppercase text-stone-500">Published contractor name</dt><dd className="text-stone-800">{observation.contractorName ?? "Not published"}</dd></div>
                          <div><dt className="text-xs uppercase text-stone-500">Contract value</dt><dd className="text-stone-800">{observation.contractValue ? `${observation.contractValue} ${observation.contractCurrency ?? ""}`.trim() : "Not published"}</dd></div>
                        </dl>
                        <p className="mt-2 break-all font-mono text-[0.7rem] text-stone-500">Source digest · {observation.sourceDigest}</p>
                      </li>
                    ))}
                  </ol>
                </Card>
              ))}
            </section>

                <ProjectHistoryCard passport={passport.data} />
                <PassportTimeline passport={passport.data} />
              </div>
            </details>
          </div>
        ) : null}
      </QueryPanel>
    </section>
  );
}