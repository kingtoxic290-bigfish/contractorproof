import { BlockchainEventType } from "@prisma/client";
import type { PublicUser } from "../types";
import { ApiError } from "../http/errors";
import { assertCanReadProject, projectListWhere } from "./access.service";
import { passportRepository } from "../repositories/passport.repository";
import { procurementService } from "./procurement.service";

function iso(value: Date | null): string | null {
  return value?.toISOString() ?? null;
}

function toPassportProof(event: any) {
  const confirmed = Boolean(event.txHash && event.blockNumber != null && event.blockNumber > 0);
  return {
    id: event.id,
    eventType: event.eventType,
    referenceId: event.referenceId,
    evidenceHash: event.evidenceHash,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    confirmationState: confirmed ? "CONFIRMED" : "PENDING",
    confirmed,
    createdAt: event.createdAt?.toISOString?.() ?? event.createdAt,
  };
}

function toRelatedProof(event: any | null) {
  if (!event) return null;
  const confirmed = Boolean(event.txHash && event.blockNumber != null && event.blockNumber > 0);
  return {
    id: event.id,
    eventType: event.eventType,
    referenceId: event.referenceId,
    txHash: event.txHash,
    blockNumber: event.blockNumber,
    confirmationState: confirmed ? "CONFIRMED" : "PENDING",
    confirmed,
    createdAt: event.createdAt?.toISOString?.() ?? event.createdAt,
  };
}

function toArray(value: any): any[] {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  return [value];
}

function procurementObservationView(observation: any) {
  return {
    id: observation.id,
    ocid: observation.ocid,
    releaseId: observation.releaseId,
    releaseDate: iso(observation.releaseDate),
    tenderReference: observation.tenderReference,
    title: observation.title,
    description: observation.description,
    buyerName: observation.buyerName,
    buyerIdentifier: observation.buyerIdentifier,
    procurementCategory: observation.procurementCategory,
    tenderStatus: observation.tenderStatus,
    awardStatus: observation.awardStatus,
    awardDate: iso(observation.awardDate),
    contractReference: observation.contractReference,
    contractStatus: observation.contractStatus,
    contractorName: observation.contractorName,
    contractorIdentifier: observation.contractorIdentifier,
    contractValue: observation.contractValue?.toString() ?? null,
    contractCurrency: observation.contractCurrency,
    contractStartDate: iso(observation.contractStartDate),
    contractEndDate: iso(observation.contractEndDate),
    normalizedData: observation.normalizedData,
    sourceDigest: observation.sourceDigest,
    retrievedAt: observation.retrievedAt?.toISOString?.() ?? observation.retrievedAt,
  };
}

function projectPassport(row: any, procurementRecords: any[] = []) {
  const contractorRow = row.Contractor ?? row.contractor;
  const milestones = row.Milestone ?? row.milestones ?? [];
  const variations = row.ContractVariation ?? row.variations ?? [];
  const lifecycleHistory = row.ProjectStatusHistory ?? row.projectStatusHistory ?? [];
  const blockchainProofs = (row.blockchainEvents ?? [])
    .filter((event: any) => event.eventType !== BlockchainEventType.RESOLUTION)
    .map(toPassportProof);
  const proofFor = (eventType: BlockchainEventType, referenceId: string) =>
    blockchainProofs.find((proof: any) => proof.eventType === eventType && proof.referenceId === referenceId) ?? null;

  return {
    contractor: {
      id: contractorRow?.id,
      legalName: contractorRow?.legalName,
      crbRegistrationNumber: contractorRow?.crbRegistrationNumber,
      crbCategory: contractorRow?.crbCategory,
      crbType: contractorRow?.crbType,
      crbClass: contractorRow?.crbClass,
      crbStatus: contractorRow?.crbStatus,
      crbLastVerifiedAt: iso(contractorRow?.crbLastVerifiedAt),
      crbSource: contractorRow?.crbSource,
      procurementRecords,
    },
    project: {
      id: row.id,
      lifecycleStatus: row.lifecycleStatus,
      contractorId: row.contractorId ?? contractorRow?.id,
      name: row.name,
      description: row.description,
      nestTenderReference: row.nestTenderReference,
      nestContractReference: row.nestContractReference,
      ocid: row.ocid,
      procuringEntity: row.procuringEntity,
      contractStatus: row.contractStatus,
      contractStartDate: iso(row.contractStartDate),
      contractEndDate: iso(row.contractEndDate),
      createdAt: row.createdAt?.toISOString?.() ?? row.createdAt,
      updatedAt: row.updatedAt?.toISOString?.() ?? row.updatedAt,
    },
    lifecycleHistory: lifecycleHistory.map((entry: any) => ({
      id: entry.id,
      sequence: entry.sequence,
      previousStatus: entry.previousStatus,
      newStatus: entry.newStatus,
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      isBaseline: entry.isBaseline,
      reason: entry.reason,
      createdAt: entry.createdAt?.toISOString?.() ?? entry.createdAt,
    })),
    milestones: milestones.map((milestone: any) => {
      const policy = milestone.VerificationPolicy ?? milestone.policy;
      const evidence = milestone.evidence ?? milestone.Evidence ?? [];
      const corrections = milestone.corrections ?? milestone.Correction ?? [];
      const disputes = milestone.disputes ?? milestone.Dispute ?? [];
      return {
        id: milestone.id,
        name: milestone.name,
        description: milestone.description,
        status: milestone.status,
        statusHistory: [],
        policy: policy
          ? {
              id: policy.id,
              name: policy.name,
              requiredApprovals: policy.requiredApprovals,
              allowedRoles: policy.allowedRoles,
            }
          : null,
        createdAt: milestone.createdAt?.toISOString?.() ?? milestone.createdAt,
        updatedAt: milestone.updatedAt?.toISOString?.() ?? milestone.updatedAt,
        evidence: evidence.map((ev: any) => {
          const versions = (ev.EvidenceVersion_EvidenceVersion_evidenceIdToEvidence ?? ev.versions ?? [])
            .slice()
            .sort((a: any, b: any) => Number(a.versionNumber ?? 0) - Number(b.versionNumber ?? 0));
          const attestations = ev.Attestation ?? ev.attestations ?? [];
          return {
            id: ev.id,
            milestoneId: ev.milestoneId,
            status: ev.status,
            currentVersionId: ev.currentVersionId,
            createdAt: ev.createdAt?.toISOString?.() ?? ev.createdAt,
            versions: versions.map((version: any) => {
              const verifications = version.Verification ?? version.verifications ?? [];
              return {
                id: version.id,
                versionNumber: version.versionNumber,
                sha256: version.sha256,
                createdAt: version.createdAt?.toISOString?.() ?? version.createdAt,
                verificationStatus: verifications[verifications.length - 1]?.status ?? null,
                verifications: verifications.map((verification: any) => ({
                  id: verification.id,
                  status: verification.status,
                  source: verification.source,
                  createdAt: verification.createdAt?.toISOString?.() ?? verification.createdAt,
                })),
                blockchainProof: proofFor(BlockchainEventType.VERIFICATION, version.id),
              };
            }),
            attestations: attestations.map((attestation: any) => ({
              id: attestation.id,
              evidenceId: ev.id,
              milestoneId: attestation.milestoneId,
              policyId: policy?.id ?? null,
              decision: attestation.decision,
              verifierRole: attestation.verifierRole,
              createdAt: attestation.createdAt?.toISOString?.() ?? attestation.createdAt,
              blockchainProof: proofFor(BlockchainEventType.ATTESTATION, attestation.id),
            })),
          };
        }),
        corrections: corrections.map((correction: any) => ({
          id: correction.id,
          status: correction.status,
          reason: correction.reason,
          createdAt: correction.createdAt?.toISOString?.() ?? correction.createdAt,
          originalRecord: { eventId: correction.originalEventId ?? null, eventType: BlockchainEventType.CORRECTION, referenceId: correction.id },
          resolutions: (correction.CorrectionResolution ?? correction.resolutions ?? []).map((resolution: any) => ({
            id: resolution.id,
            status: resolution.status,
            resolution: resolution.resolution,
            resolvedByRole: resolution.User?.role ?? resolution.resolvedBy?.role ?? null,
            correctedEvidenceVersion: resolution.EvidenceVersion
              ? {
                  id: resolution.EvidenceVersion.id,
                  evidenceId: resolution.EvidenceVersion.evidenceId,
                  versionNumber: resolution.EvidenceVersion.versionNumber,
                  sha256: resolution.EvidenceVersion.sha256,
                  createdAt: resolution.EvidenceVersion.createdAt?.toISOString?.() ?? resolution.EvidenceVersion.createdAt,
                }
              : null,
            createdAt: resolution.createdAt?.toISOString?.() ?? resolution.createdAt,
          })),
        })),
        disputes: disputes.map((dispute: any) => ({
          id: dispute.id,
          evidenceId: dispute.evidenceId,
          status: dispute.status,
          reason: dispute.reason,
          raisedByRole: dispute.User?.role ?? dispute.raisedBy?.role ?? null,
          originalProof: toRelatedProof(dispute.originalEvent),
          disputeProof: toRelatedProof(dispute.disputeEvent),
          resolutionProof: toRelatedProof(dispute.resolutionEvent),
          resolutions: toArray(dispute.DisputeResolution ?? dispute.resolutions ?? []).map((resolution: any) => ({
            id: resolution.id,
            status: resolution.status,
            resolution: resolution.resolution,
            resolvedByRole: resolution.User?.role ?? resolution.resolvedBy?.role ?? null,
            createdAt: resolution.createdAt?.toISOString?.() ?? resolution.createdAt,
          })),
          createdAt: dispute.createdAt?.toISOString?.() ?? dispute.createdAt,
          updatedAt: dispute.updatedAt?.toISOString?.() ?? dispute.updatedAt,
        })),
      };
    }),
    variations: variations.map((variation: any) => ({
      id: variation.id,
      variationReference: variation.variationReference,
      reason: variation.reason,
      status: variation.status,
      createdAt: variation.createdAt?.toISOString?.() ?? variation.createdAt,
      review: variation.reviewedAt ? { reviewedByRole: variation.User_ContractVariation_reviewedByIdToUser?.role ?? null, reviewedAt: variation.reviewedAt?.toISOString?.() ?? variation.reviewedAt } : null,
      originalState: variation.originalState,
      proposedState: variation.proposedState,
      milestone: variation.milestone,
      evidence: variation.evidence,
      previousProof: toRelatedProof(variation.previousEvent),
      variationProof: toRelatedProof(variation.variationEvent),
      resolutions: (variation.VariationResolution ?? variation.resolutions ?? []).map((resolution: any) => ({
        id: resolution.id,
        status: resolution.status,
        decision: resolution.decision,
        note: resolution.note,
        resolvedByRole: resolution.User?.role ?? resolution.resolvedBy?.role ?? null,
        createdAt: resolution.createdAt?.toISOString?.() ?? resolution.createdAt,
      })),
    })),
    blockchainProofs,
  };
}

export const passportService = {
  async list(actor: PublicUser) {
    const rows = await passportRepository.findAccessible(projectListWhere(actor));
    return rows.map((row) => projectPassport(row, []));
  },
  async getByProjectId(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    const row = await passportRepository.findById(projectId);
    if (!row) {
      throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    }
    const contractorRow = (row as any).Contractor ?? (row as any).contractor;
    let procurementRecords: any[] = [];
    if (contractorRow?.id) {
      try {
        const links = await procurementService.listForContractor(contractorRow.id);
        procurementRecords = links.map((l: any) => l.record ?? l);
      } catch {
        procurementRecords = [];
      }
    }
    return projectPassport(row, procurementRecords);
  },
};
