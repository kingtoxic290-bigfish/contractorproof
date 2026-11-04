import { randomUUID } from "crypto";
import {
  BlockchainEventType,
  MilestoneStatus,
  Role,
  VariationStatus,
  type Prisma,
} from "@prisma/client";
import { ApiError } from "../http/errors";
import { prisma } from "../repositories/prisma";
import { assertCanReadProject, assertCanWriteProject, projectListWhere } from "./access.service";
import { proofService, type ProofView } from "./proof.service";
import type { PublicUser } from "../types";

const variationInclude = {
  Project: { select: { id: true, name: true, description: true, nestTenderReference: true, nestContractReference: true, ocid: true, procuringEntity: true, contractStatus: true, contractStartDate: true, contractEndDate: true } },
  Milestone: { select: { id: true, name: true, description: true, status: true } },
  User_ContractVariation_reviewedByIdToUser: { select: { id: true, role: true } },
  BlockchainEvent_ContractVariation_previousEventIdToBlockchainEvent: { select: { id: true, eventType: true, referenceId: true, txHash: true, blockNumber: true } },
  BlockchainEvent_ContractVariation_variationEventIdToBlockchainEvent: { select: { id: true, eventType: true, referenceId: true, txHash: true, blockNumber: true } },
  VariationResolution: { include: { User: { select: { id: true, role: true } } } },
  Evidence: { select: { id: true, milestoneId: true, currentVersionId: true, sha256: true } },
} satisfies Prisma.ContractVariationInclude;

export type VariationRecord = Prisma.ContractVariationGetPayload<{ include: typeof variationInclude }>;
const resolverRoles: Role[] = [Role.ADMIN, Role.AUDITOR, Role.PROCUREMENT_OFFICER];

function requiredText(value: string, field: string): string {
  const normalized = value.trim();
  if (!normalized) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required`);
  return normalized;
}

function validateChanges(input: unknown): { project: Record<string, unknown>; milestone: Record<string, unknown> } {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ApiError(400, "VALIDATION_ERROR", "changes must be an object");
  }
  const raw = input as Record<string, unknown>;
  if (Object.keys(raw).some((key) => key !== "project" && key !== "milestone")) {
    throw new ApiError(400, "VALIDATION_ERROR", "changes accepts only project and milestone objects");
  }
  const projectKeys = ["name", "description", "nestTenderReference", "nestContractReference", "ocid", "procuringEntity", "contractStatus", "contractStartDate", "contractEndDate"];
  const milestoneKeys = ["name", "description"];
  const project: Record<string, unknown> = {};
  const milestone: Record<string, unknown> = {};
  const readChanges = (source: unknown, allowed: string[], target: Record<string, unknown>, label: string) => {
    if (source === undefined) return;
    if (!source || typeof source !== "object" || Array.isArray(source)) {
      throw new ApiError(400, "VALIDATION_ERROR", `${label} changes must be an object`);
    }
    for (const [key, value] of Object.entries(source as Record<string, unknown>)) {
      if (!allowed.includes(key)) throw new ApiError(400, "VALIDATION_ERROR", `unsupported ${label} field: ${key}`);
      if (value !== null && typeof value !== "string") throw new ApiError(400, "VALIDATION_ERROR", `${label}.${key} must be a string or null`);
      if (typeof value === "string" && !value.trim()) throw new ApiError(400, "VALIDATION_ERROR", `${label}.${key} cannot be empty`);
      if ((key === "contractStartDate" || key === "contractEndDate") && value !== null && Number.isNaN(Date.parse(value as string))) {
        throw new ApiError(400, "VALIDATION_ERROR", `${label}.${key} must be a valid date`);
      }
      target[key] = key.endsWith("Date") && typeof value === "string" ? new Date(value) : value;
    }
  };
  readChanges(raw.project, projectKeys, project, "project");
  readChanges(raw.milestone, milestoneKeys, milestone, "milestone");
  if (!Object.keys(project).length && !Object.keys(milestone).length) {
    throw new ApiError(400, "VALIDATION_ERROR", "at least one project or milestone change is required");
  }
  return { project, milestone };
}

function jsonSafe(value: unknown): Prisma.InputJsonValue {
  return JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
}

/**
 * Current milestone status, read inside the resolution transaction so the
 * appended history row records the status that was actually replaced.
 */
async function currentMilestoneStatus(
  tx: Prisma.TransactionClient,
  milestoneId: string,
): Promise<MilestoneStatus> {
  const milestone = await tx.milestone.findUnique({
    where: { id: milestoneId },
    select: { status: true },
  });
  return milestone?.status ?? MilestoneStatus.PENDING;
}

async function load(id: string): Promise<VariationRecord> {
  const row = await prisma.contractVariation.findUnique({ where: { id }, include: variationInclude });
  if (!row) throw new ApiError(404, "VARIATION_NOT_FOUND", "variation not found");
  return row;
}

async function proof(row: VariationRecord): Promise<ProofView | null> {
  if (!row.variationEventId) return null;
  const event = await prisma.blockchainEvent.findUnique({ where: { id: row.variationEventId } });
  return event ? proofService.toProofView(event) : null;
}

export const variationService = {
  async create(input: { actor: PublicUser; projectId: string; milestoneId?: string; previousEventId: string; variationReference: string; reason: string; changes: unknown; evidenceId?: string }): Promise<VariationRecord> {
    const reason = requiredText(input.reason, "reason");
    const variationReference = requiredText(input.variationReference, "variationReference");
    const changes = validateChanges(input.changes);
    if (Object.keys(changes.milestone).length && !input.milestoneId) {
      throw new ApiError(400, "VALIDATION_ERROR", "milestoneId is required for milestone changes");
    }
    await assertCanWriteProject(input.actor, input.projectId);
    const project = await prisma.project.findUnique({ where: { id: input.projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    let milestone = null;
    if (Object.keys(changes.milestone).length || input.milestoneId) {
      if (!input.milestoneId) throw new ApiError(400, "VALIDATION_ERROR", "milestoneId is required");
      milestone = await prisma.milestone.findUnique({ where: { id: input.milestoneId } });
      if (!milestone) throw new ApiError(404, "MILESTONE_NOT_FOUND", "milestone not found");
      if (milestone.projectId !== project.id) throw new ApiError(400, "VALIDATION_ERROR", "milestone does not belong to project");
    }
    const previous = await prisma.blockchainEvent.findUnique({ where: { id: input.previousEventId } });
    if (!previous) throw new ApiError(404, "BLOCKCHAIN_EVENT_NOT_FOUND", "previous blockchain event not found");
    if (previous.projectId !== project.id) throw new ApiError(400, "VALIDATION_ERROR", "previous event does not belong to project");
    let evidence = null;
    if (input.evidenceId) {
      evidence = await prisma.evidence.findUnique({ where: { id: input.evidenceId }, include: { Milestone: { select: { projectId: true, id: true } } } });
      if (!evidence) throw new ApiError(404, "EVIDENCE_NOT_FOUND", "evidence not found");
      if ((evidence as any).Milestone?.projectId !== project.id || ((milestone && (evidence as any).milestoneId !== milestone.id))) {
        throw new ApiError(400, "VALIDATION_ERROR", "evidence does not belong to variation project/milestone");
      }
    }
    const originalState = {
      project: { name: project.name, description: project.description, nestTenderReference: project.nestTenderReference, nestContractReference: project.nestContractReference, ocid: project.ocid, procuringEntity: project.procuringEntity, contractStatus: project.contractStatus, contractStartDate: project.contractStartDate, contractEndDate: project.contractEndDate },
      milestone: milestone ? { id: milestone.id, name: milestone.name, description: milestone.description, status: milestone.status } : null,
    };
    const proposedState = {
      project: { ...changes.project },
      milestone: Object.keys(changes.milestone).length ? { id: milestone!.id, ...changes.milestone } : null,
    };
    const evidenceIdToStore = evidence && (evidence as any).id ? (evidence as any).id : undefined;
    try {
      return await prisma.contractVariation.create({
        data: {
          id: randomUUID(),
          updatedAt: new Date(),
          projectId: project.id, previousEventId: previous.id, variationReference, reason,
          milestoneId: milestone?.id ?? undefined, evidenceId: evidenceIdToStore, actorId: input.actor.id,
          originalState: jsonSafe(originalState) as any, proposedState: jsonSafe(proposedState) as any,
        }, include: variationInclude,
      }) as any;
    } catch (error) {
      if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002") {
        throw new ApiError(409, "CONFLICT", "variationReference already exists for project");
      }
      throw error;
    }
  },

  async list(actor: PublicUser, projectId?: string): Promise<VariationRecord[]> {
    if (projectId) await assertCanReadProject(actor, projectId);
    const where: Prisma.ContractVariationWhereInput = {
      ...(projectListWhere(actor) ? { project: projectListWhere(actor) } : {}),
      ...(projectId ? { projectId } : {}),
    } as any;
    return prisma.contractVariation.findMany({ where, include: variationInclude, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  },

  async get(actor: PublicUser, id: string): Promise<{ variation: VariationRecord; blockchainProof: ProofView | null }> {
    const variation = await load(id);
    await assertCanReadProject(actor, variation.projectId);
    return { variation, blockchainProof: await proof(variation) };
  },

  async review(actor: PublicUser, id: string): Promise<VariationRecord> {
    if (!resolverRoles.includes(actor.role)) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    const row = await load(id);
    await assertCanReadProject(actor, row.projectId);
    if (row.status === VariationStatus.UNDER_REVIEW) return row;
    if (row.status !== VariationStatus.OPEN) throw new ApiError(409, "CONFLICT", "only an open variation can enter review");
    const changed = await prisma.contractVariation.updateMany({
      where: { id, status: VariationStatus.OPEN },
      data: { status: VariationStatus.UNDER_REVIEW, reviewedById: actor.id, reviewedAt: new Date() },
    });
    if (changed.count === 0) {
      const current = await load(id);
      if (current.status === VariationStatus.UNDER_REVIEW) return current;
      throw new ApiError(409, "CONFLICT", "only an open variation can enter review");
    }
    return load(id);
  },

  async resolve(input: { actor: PublicUser; id: string; status: VariationStatus; decision: string; note: string }): Promise<{ variation: VariationRecord; resolution: any; blockchainProof: ProofView | null }> {
    if (!resolverRoles.includes(input.actor.role)) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    const decision = requiredText(input.decision, "decision");
    const note = requiredText(input.note, "note");
    let row = await load(input.id);
    await assertCanReadProject(input.actor, row.projectId);
    let resolution: any = (row as any).VariationResolution?.[0] ?? (row as any).resolutions?.[0];
    if (resolution) {
      resolution = { ...resolution, resolvedBy: (resolution as any).User ?? (resolution as any).resolvedBy } as any;
      if ((resolution.status !== input.status || resolution.decision !== decision || resolution.note !== note)) {
        throw new ApiError(409, "CONFLICT", "variation already has a different resolution");
      }
      if (row.status !== VariationStatus.OPEN && row.status !== VariationStatus.UNDER_REVIEW) throw new ApiError(409, "CONFLICT", "variation is already closed");
      const proposed = row.proposedState as { project?: Record<string, unknown>; milestone?: Record<string, unknown> | null };
      try {
        resolution = await prisma.$transaction(async (tx) => {
          const current = await tx.contractVariation.findUnique({ where: { id: input.id } });
          if (!current || (current.status !== VariationStatus.OPEN && current.status !== VariationStatus.UNDER_REVIEW)) throw new ApiError(409, "CONFLICT", "variation is already closed");
          if (input.status === VariationStatus.APPROVED) {
            const projectChanges = proposed.project ?? {};
            const projectData: any = { ...projectChanges };
            for (const dateField of ["contractStartDate", "contractEndDate"]) {
              if (typeof projectData[dateField] === "string") projectData[dateField] = new Date(projectData[dateField] as string);
            }
            if (Object.keys(projectData).length) await tx.project.update({ where: { id: current.projectId }, data: projectData as Prisma.ProjectUpdateInput });
            const milestoneChanges = proposed.milestone;
            if (milestoneChanges && current.milestoneId) {
              const { id: _milestoneId, ...data } = milestoneChanges as any;
              const previousStatus = await currentMilestoneStatus(tx, current.milestoneId);
              const changesStatus = typeof data.status === "string" && data.status !== previousStatus;
              const updated = await tx.milestone.update({
                where: { id: current.milestoneId },
                data: data as Prisma.MilestoneUpdateInput,
              });
              if (changesStatus) {
                const latest = await tx.milestoneStatusHistory.findFirst({
                  where: { milestoneId: updated.id },
                  orderBy: { sequence: "desc" },
                  select: { sequence: true },
                });
                await tx.milestoneStatusHistory.create({
                  data: {
                    id: randomUUID(),
                    milestoneId: updated.id,
                    sequence: (latest?.sequence ?? -1) + 1,
                    previousStatus,
                    newStatus: updated.status,
                    actorName: input.actor.fullName,
                    actorRole: input.actor.role,
                    reason: `Approved contract variation ${current.variationReference}: ${decision}`,
                  } as any,
                });
              }
            }
          }
          const created = await tx.variationResolution.create({ data: { id: randomUUID(), variationId: current.id, status: input.status, decision, note, resolvedById: input.actor.id } as any, include: { User: { select: { id: true, role: true } } } });
          const resolution = { ...(created as any), resolvedBy: (created as any).User ?? (created as any).resolvedBy } as any;
          await tx.contractVariation.update({ where: { id: current.id }, data: { status: input.status } });
          return resolution;
        });
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && (error as { code?: string }).code === "P2002") {
          const existing = await prisma.variationResolution.findUnique({ where: { variationId: input.id }, include: { User: { select: { id: true, role: true } } } });
          if (existing && (existing as any).status === input.status && (existing as any).decision === decision && (existing as any).note === note) resolution = { ...(existing as any), resolvedBy: (existing as any).User ?? (existing as any).resolvedBy };
          else throw new ApiError(409, "CONFLICT", "variation already has a different resolution");
        } else throw error;
      }
    }
    row = await load(input.id);
    let blockchainProof: ProofView | null = await proof(row);
    const previous = (row as any).BlockchainEvent_ContractVariation_previousEventIdToBlockchainEvent;
    const previousConfirmed = Boolean(previous?.txHash && previous.blockNumber != null && previous.blockNumber > 0);
    if (input.status === VariationStatus.APPROVED && previousConfirmed) {
      blockchainProof = await proofService.anchorVariation({ variationId: row.id, projectId: row.projectId, previousEventId: row.previousEventId, variationReference: row.variationReference, actorId: input.actor.id });
      if (blockchainProof) {
        await prisma.contractVariation.update({ where: { id: row.id }, data: { variationEventId: blockchainProof.id } });
        row = await load(row.id);
      }
    }
    return { variation: row, resolution: resolution!, blockchainProof };
  },
};
