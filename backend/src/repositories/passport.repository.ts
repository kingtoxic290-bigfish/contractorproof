import { BlockchainEventType, type Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const passportInclude = {
  Contractor: {
    select: {
      id: true,
      legalName: true,
      crbRegistrationNumber: true,
      crbCategory: true,
      crbType: true,
      crbClass: true,
      crbStatus: true,
      crbLastVerifiedAt: true,
      crbSource: true,
    },
  },
  User: true,
  Milestone: {
    include: {
      Evidence: {
        include: {
          Attestation: true,
          EvidenceVersion_EvidenceVersion_evidenceIdToEvidence: {
            include: {
              Verification: true,
            },
          },
        },
      },
      Correction: {
        include: {
          User: { select: { role: true } },
          CorrectionResolution: {
            include: {
              User: { select: { role: true } },
              EvidenceVersion: true,
            },
          },
        },
      },
      Dispute: {
        include: {
          User: { select: { role: true } },
          BlockchainEvent_Dispute_originalEventIdToBlockchainEvent: true,
          BlockchainEvent_Dispute_disputeEventIdToBlockchainEvent: true,
          BlockchainEvent_Dispute_resolutionEventIdToBlockchainEvent: true,
          DisputeResolution: {
            include: {
              User: { select: { role: true } },
            },
          },
        },
      },
    },
  },
  ContractVariation: true,
  BlockchainEvent: true,
} as any;

export type PassportProjectRow = Prisma.ProjectGetPayload<{ include: typeof passportInclude }>;
type MilestoneHistoryRow = Prisma.MilestoneStatusHistoryGetPayload<Record<string, never>>;
export type PassportProjectWithHistory = Omit<PassportProjectRow, "Milestone" | "ContractVariation" | "ProjectStatusHistory"> & {
  lifecycleHistory: Prisma.ProjectStatusHistoryGetPayload<Record<string, never>>[];
  milestones: any[];
};

async function withProjectLifecycleHistory(rows: PassportProjectRow[]): Promise<PassportProjectWithHistory[]> {
  if (rows.length === 0) return [];
  const projectIds = rows.map((row) => row.id);
  const lifecycleHistory = await prisma.projectStatusHistory.findMany({
    where: { projectId: { in: projectIds } },
    orderBy: [{ projectId: "asc" }, { sequence: "asc" }, { id: "asc" }],
  });
  const historyByProject = new Map<string, typeof lifecycleHistory>();
  for (const entry of lifecycleHistory) {
    const list = historyByProject.get(entry.projectId) ?? [];
    list.push(entry);
    historyByProject.set(entry.projectId, list);
  }
  const milestoneIds = (rows as any).flatMap((row: any) => ((row.Milestone ?? row.milestones ?? []) as any[]).map((m) => m.id));
  const milestoneHistory = await prisma.milestoneStatusHistory.findMany({
    where: { milestoneId: { in: milestoneIds } },
    orderBy: [{ milestoneId: "asc" }, { sequence: "asc" }, { id: "asc" }],
  });
  const historyByMilestone = new Map<string, typeof milestoneHistory>();
  for (const entry of milestoneHistory) {
    const list = historyByMilestone.get(entry.milestoneId) ?? [];
    list.push(entry);
    historyByMilestone.set(entry.milestoneId, list);
  }
  return rows.map((row: any) => {
    const milestones = (row.Milestone ?? row.milestones ?? []).map((milestone: any) => {
      const mappedMilestone = {
        ...milestone,
        evidence: (milestone.Evidence ?? milestone.evidence ?? []).map((ev: any) => ({
          ...ev,
          attestations: ev.Attestation ?? ev.attestations ?? [],
          versions: (ev.EvidenceVersion_EvidenceVersion_evidenceIdToEvidence ?? ev.versions ?? ev.EvidenceVersion ?? []).map((ver: any) => ({
            ...ver,
            verifications: ver.Verification ?? ver.verifications ?? [],
          })),
        })),
        corrections: milestone.Correction ?? milestone.corrections ?? [],
        disputes: (milestone.Dispute ?? milestone.disputes ?? []).map((dispute: any) => ({
          ...dispute,
          originalEvent: dispute.BlockchainEvent_Dispute_originalEventIdToBlockchainEvent ?? null,
          disputeEvent: dispute.BlockchainEvent_Dispute_disputeEventIdToBlockchainEvent ?? null,
          resolutionEvent: dispute.BlockchainEvent_Dispute_resolutionEventIdToBlockchainEvent ?? null,
          resolutions: Array.isArray(dispute.DisputeResolution)
            ? dispute.DisputeResolution
            : dispute.DisputeResolution ? [dispute.DisputeResolution] : [],
        })),
        statusHistory: historyByMilestone.get(milestone.id) ?? [],
      };
      return mappedMilestone;
    });
    const { Milestone, milestones: _m, ContractVariation, variations: _v, BlockchainEvent, blockchainEvents, ...rest } = row as any;
    return {
      ...rest,
      lifecycleHistory: historyByProject.get(row.id) ?? [],
      milestones,
      variations: ContractVariation ?? row.variations ?? [],
      blockchainEvents: BlockchainEvent ?? blockchainEvents ?? [],
    } as PassportProjectWithHistory;
  });
}

export const contractorPassportRepository = {
  findByContractorId(contractorId: string) {
    return prisma.contractor.findUnique({
      where: { id: contractorId },
      include: {
        User: true,
        CrbVerification: {
          orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
        },
        Project: {
          include: passportInclude,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      } as any,
    });
  },
  findByUserId(userId: string) {
    return prisma.contractor.findUnique({
      where: { userId },
      include: {
        User: true,
        CrbVerification: {
          orderBy: [{ checkedAt: "desc" }, { id: "desc" }],
        },
        Project: {
          include: passportInclude,
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        },
      } as any,
    });
  },
  listProjectStatusHistory(projectIds: string[]) {
    return prisma.projectStatusHistory.findMany({
      where: { projectId: { in: projectIds } },
      orderBy: [{ sequence: "asc" }],
    });
  },
  listMilestoneStatusHistory(milestoneIds: string[]) {
    return prisma.milestoneStatusHistory.findMany({
      where: { milestoneId: { in: milestoneIds } },
      orderBy: [{ sequence: "asc" }],
    });
  },
};

export const passportRepository = {
  async findAccessible(where: Prisma.ProjectWhereInput): Promise<PassportProjectWithHistory[]> {
    const rows = await prisma.project.findMany({
      where,
      include: passportInclude,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
    return withProjectLifecycleHistory(rows);
  },
  async findById(projectId: string): Promise<PassportProjectWithHistory | null> {
    const row = await prisma.project.findUnique({
      where: { id: projectId },
      include: passportInclude,
    });
    if (!row) return null;
    const [withHistory] = await withProjectLifecycleHistory([row]);
    return withHistory;
  },
};
