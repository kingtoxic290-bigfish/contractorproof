import { randomUUID } from "node:crypto";
import { Prisma, Role, type Prisma as PrismaTypes } from "@prisma/client";
import { ApiError } from "../http/errors";
import { contractRepository, type ContractWithRelations } from "../repositories/contract.repository";
import { contractVersionRepository, type ContractVersionWithRelations } from "../repositories/contractVersion.repository";
import { contractorRepository } from "../repositories/contractor.repository";
import { prisma } from "../repositories/prisma";
import { projectRepository } from "../repositories/project.repository";
import { canonicalizeContractContent, hashContractContent } from "../repositories/sha256";
import type { PublicUser } from "../types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function requiredUuid(value: unknown, field: string): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new ApiError(400, "VALIDATION_ERROR", `${field} must be a valid UUID`);
  }
  return value;
}

function toPublicContract(row: ContractWithRelations) {
  return {
    id: row.id,
    reference: row.reference,
    clientName: row.client.fullName,
    contractorId: row.contractorId,
    contractorName: row.contractor.legalName,
    projectId: row.projectId,
    projectName: row.project.name,
    status: row.status,
    executedVersionId: row.executedVersionId ?? null,
    executedVersionHash: row.executedVersionHash ?? null,
    executedAt: row.executedAt ? row.executedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toPublicContractVersion(row: ContractVersionWithRelations) {
  return {
    id: row.id,
    contractId: row.contractId,
    versionNumber: row.versionNumber,
    content: row.content,
    contentHash: row.contentHash,
    createdAt: row.createdAt.toISOString(),
    createdByName: row.createdBy?.fullName ?? null,
  };
}

function toPublicContractDecision(row: {
  id: string;
  contractId: string;
  contractVersionId: string;
  actorId: string;
  actorRole: Role;
  decision: "APPROVED" | "REJECTED";
  versionHash: string;
  decidedAt: Date;
  actor: { fullName: string } | null;
}) {
  return {
    id: row.id,
    contractId: row.contractId,
    contractVersionId: row.contractVersionId,
    actorId: row.actorId,
    actorName: row.actor?.fullName ?? null,
    actorRole: row.actorRole,
    decision: row.decision,
    versionHash: row.versionHash,
    decidedAt: row.decidedAt.toISOString(),
  };
}

export function contractListWhere(actor: PublicUser): PrismaTypes.ContractWhereInput {
  if (actor.role === Role.ADMIN) return {};
  if (actor.role === Role.CLIENT) return { clientId: actor.id };
  if (actor.role === Role.CONTRACTOR) return { contractor: { userId: actor.id } };
  return { id: { in: [] } };
}

export const contractService = {
  async create(actor: PublicUser, input: { projectId?: unknown; contractorId?: unknown }) {
    if (actor.role !== Role.CLIENT && actor.role !== Role.ADMIN) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }
    const projectId = requiredUuid(input.projectId, "projectId");
    const contractorId = requiredUuid(input.contractorId, "contractorId");
    const project = await projectRepository.getProjectById(projectId);
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    if (actor.role === Role.CLIENT && project.clientId !== actor.id) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }
    if (!project.clientId) {
      throw new ApiError(409, "CONTRACT_CLIENT_REQUIRED", "project must have an owning client");
    }
    const contractor = await contractorRepository.getContractorById(contractorId);
    if (!contractor || contractor.user.role !== Role.CONTRACTOR) {
      throw new ApiError(404, "CONTRACTOR_NOT_FOUND", "contractor not found");
    }
    if (contractorId !== project.contractorId) {
      throw new ApiError(400, "CONTRACTOR_PROJECT_MISMATCH", "contractor must be assigned to the project");
    }
    const row = await contractRepository.create({
      reference: `CP-${randomUUID().toUpperCase()}`,
      clientId: project.clientId,
      contractorId: project.contractorId,
      projectId: project.id,
    });
    return toPublicContract(row);
  },

  async list(actor: PublicUser) {
    const rows = await contractRepository.findAccessible(contractListWhere(actor));
    return rows.map(toPublicContract);
  },

  async getById(actor: PublicUser, value: unknown) {
    const id = requiredUuid(value, "contractId");
    const row = await contractRepository.getById(id);
    if (!row || !matchesContractScope(actor, row)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }
    return toPublicContract(row);
  },

  async createVersion(actor: PublicUser, contractIdValue: unknown, input: Record<string, unknown> = {}) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }
    if (actor.role !== Role.CLIENT && actor.role !== Role.ADMIN) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }

    const content = canonicalizeContractContent(input.content ?? input.contractContent);
    const contentHash = hashContractContent(content);

    for (let attempt = 0; attempt < 5; attempt += 1) {
      try {
        const record = await prisma.$transaction(
          async (tx) => {
            const current = await tx.contractVersion.findFirst({
              where: { contractId },
              orderBy: { versionNumber: "desc" },
              select: { versionNumber: true },
            });
            const versionNumber = (current?.versionNumber ?? 0) + 1;
            return tx.contractVersion.create({
              data: {
                contractId,
                versionNumber,
                content,
                contentHash,
                createdById: actor.id,
              },
              include: {
                createdBy: { select: { id: true, fullName: true } },
                contract: { select: { id: true, reference: true, clientId: true, contractorId: true, projectId: true } },
              },
            });
          },
          { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
        );
        return toPublicContractVersion(record);
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
          continue;
        }
        throw error;
      }
    }

    throw new ApiError(409, "VERSION_CONFLICT", "unable to allocate a contract version number");
  },

  async listVersions(actor: PublicUser, contractIdValue: unknown) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }

    const rows = await contractVersionRepository.findByContract(contractId);
    return rows.map(toPublicContractVersion);
  },

  async getVersionByNumber(actor: PublicUser, contractIdValue: unknown, versionValue: unknown) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }

    const versionNumber = Number(versionValue);
    if (!Number.isInteger(versionNumber) || versionNumber < 1) {
      throw new ApiError(400, "INVALID_VERSION", "versionNumber must be a positive integer");
    }

    const row = await contractVersionRepository.findByContractAndNumber(contractId, versionNumber);
    if (!row) {
      throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract version not found");
    }
    return toPublicContractVersion(row);
  },

  async listDecisions(actor: PublicUser, contractIdValue: unknown, versionValue: unknown) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }

    const versionNumber = Number(versionValue);
    if (!Number.isInteger(versionNumber) || versionNumber < 1) {
      throw new ApiError(400, "INVALID_VERSION", "versionNumber must be a positive integer");
    }

    const version = await contractVersionRepository.findByContractAndNumber(contractId, versionNumber);
    if (!version) {
      throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract version not found");
    }

    const rows = await prisma.contractDecision.findMany({
      where: { contractId, contractVersionId: version.id },
      include: { actor: { select: { id: true, fullName: true } } },
      orderBy: [{ decidedAt: "asc" }, { id: "asc" }],
    });

    return rows.map((row) => toPublicContractDecision({
      id: row.id,
      contractId: row.contractId,
      contractVersionId: row.contractVersionId,
      actorId: row.actorId,
      actorRole: row.actorRole,
      decision: row.decision,
      versionHash: row.versionHash,
      decidedAt: row.decidedAt,
      actor: row.actor,
    }));
  },

  async decide(actor: PublicUser, contractIdValue: unknown, versionValue: unknown, input: Record<string, unknown> = {}) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }

    const versionNumber = Number(versionValue);
    if (!Number.isInteger(versionNumber) || versionNumber < 1) {
      throw new ApiError(400, "INVALID_VERSION", "versionNumber must be a positive integer");
    }

    const version = await contractVersionRepository.findByContractAndNumber(contractId, versionNumber);
    if (!version) {
      throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract version not found");
    }

    if (!isDecisionValue(input.decision)) {
      throw new ApiError(400, "INVALID_DECISION", "decision must be APPROVED or REJECTED");
    }

    if (actor.role !== Role.CLIENT && actor.role !== Role.CONTRACTOR) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }

    const actorRole = contractRow.clientId === actor.id ? Role.CLIENT : contractRow.contractor.userId === actor.id ? Role.CONTRACTOR : null;
    if (!actorRole) {
      throw new ApiError(403, "FORBIDDEN", "you are not a designated party on this contract");
    }

    const existing = await prisma.contractDecision.findUnique({
      where: { contractId_contractVersionId_actorId: { contractId, contractVersionId: version.id, actorId: actor.id } },
      include: { actor: { select: { id: true, fullName: true } } },
    });
    if (existing) {
      if (existing.decision === input.decision) {
        return toPublicContractDecision({
          id: existing.id,
          contractId: existing.contractId,
          contractVersionId: existing.contractVersionId,
          actorId: existing.actorId,
          actorRole: existing.actorRole,
          decision: existing.decision,
          versionHash: existing.versionHash,
          decidedAt: existing.decidedAt,
          actor: existing.actor,
        });
      }
      throw new ApiError(409, "DECISION_CONFLICT", "a different decision for this version is already recorded");
    }

    const decision = await prisma.$transaction(async (tx) => {
      const result = await tx.contractDecision.create({
        data: {
          contractId,
          contractVersionId: version.id,
          actorId: actor.id,
          actorRole,
          decision: input.decision as "APPROVED" | "REJECTED",
          versionHash: version.contentHash,
        },
        include: { actor: { select: { id: true, fullName: true } } },
      });

      return {
        ...result,
        actor: result.actor,
      } as typeof result & {
        actor: { id: string; fullName: string } | null;
      };
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    return toPublicContractDecision({
      id: decision.id,
      contractId: decision.contractId,
      contractVersionId: decision.contractVersionId,
      actorId: decision.actorId,
      actorRole: decision.actorRole,
      decision: decision.decision,
      versionHash: decision.versionHash,
      decidedAt: decision.decidedAt,
      actor: decision.actor,
    });
  },

  async execute(actor: PublicUser, contractIdValue: unknown, input: Record<string, unknown> = {}) {
    const contractId = requiredUuid(contractIdValue, "contractId");
    const contractRow = await contractRepository.getById(contractId);
    if (!contractRow || !matchesContractScope(actor, contractRow)) {
      throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
    }

    if (actor.role !== Role.CLIENT && actor.role !== Role.CONTRACTOR && actor.role !== Role.ADMIN) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }

    const requestedVersionId = typeof input.versionId === "string" && input.versionId.trim() ? requiredUuid(input.versionId, "versionId") : null;
    const requestedVersionNumber = typeof input.versionNumber === "number" && Number.isInteger(input.versionNumber)
      ? input.versionNumber
      : typeof input.versionNumber === "string" && input.versionNumber.trim()
        ? Number(input.versionNumber)
        : null;

    let version: ContractVersionWithRelations | null = null;
    if (requestedVersionId) {
      version = await contractVersionRepository.getById(requestedVersionId);
      if (!version || version.contractId !== contractId) {
        throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract version not found");
      }
    } else if (requestedVersionNumber !== null && Number.isInteger(requestedVersionNumber) && requestedVersionNumber > 0) {
      version = await contractVersionRepository.findByContractAndNumber(contractId, requestedVersionNumber);
      if (!version) {
        throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract version not found");
      }
    } else {
      version = await contractVersionRepository.findLatestByContract(contractId);
      if (!version) {
        throw new ApiError(404, "CONTRACT_VERSION_NOT_FOUND", "contract has no versions");
      }
    }

    const clientDecision = await prisma.contractDecision.findFirst({
      where: { contractId, contractVersionId: version.id, actorId: contractRow.clientId },
    });
    const contractorDecision = await prisma.contractDecision.findFirst({
      where: { contractId, contractVersionId: version.id, actorId: contractRow.contractor.userId },
    });
    if (!clientDecision || !contractorDecision) {
      throw new ApiError(409, "EXECUTION_BLOCKED", "both parties must approve the same version before execution");
    }
    if (clientDecision.decision !== "APPROVED" || contractorDecision.decision !== "APPROVED") {
      throw new ApiError(409, "EXECUTION_BLOCKED", "rejected or incomplete approvals prevent execution");
    }
    if (clientDecision.versionHash !== version.contentHash || contractorDecision.versionHash !== version.contentHash) {
      throw new ApiError(409, "EXECUTION_BLOCKED", "both approvals must reference the exact stored version hash");
    }

    return prisma.$transaction(async (tx) => {
      const row = await tx.contract.findUnique({ where: { id: contractId } });
      if (!row) {
        throw new ApiError(404, "CONTRACT_NOT_FOUND", "contract not found");
      }
      if (row.executedVersionId === version.id) {
        return toPublicContract({
          ...row,
          client: contractRow.client,
          contractor: contractRow.contractor,
          project: contractRow.project,
        });
      }
      if (row.status === "EXECUTED" && row.executedVersionId && row.executedVersionId !== version.id) {
        throw new ApiError(409, "EXECUTION_CONFLICT", "contract has already been executed against a different version");
      }
      if (row.status === "EXECUTED" && row.executedVersionId === version.id) {
        return toPublicContract({
          ...row,
          client: contractRow.client,
          contractor: contractRow.contractor,
          project: contractRow.project,
        });
      }
      const updated = await tx.contract.update({
        where: { id: contractId },
        data: {
          status: "EXECUTED",
          executedVersionId: version.id,
          executedVersionHash: version.contentHash,
          executedAt: new Date(),
        },
      });
      return toPublicContract({
        ...updated,
        client: contractRow.client,
        contractor: contractRow.contractor,
        project: contractRow.project,
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  },
};

function isDecisionValue(value: unknown): value is "APPROVED" | "REJECTED" {
  return value === "APPROVED" || value === "REJECTED";
}

function matchesContractScope(actor: PublicUser, row: ContractWithRelations): boolean {
  if (actor.role === Role.ADMIN) return true;
  if (actor.role === Role.CLIENT) return row.clientId === actor.id;
  if (actor.role === Role.CONTRACTOR) return row.contractor.userId === actor.id;
  return false;
}
