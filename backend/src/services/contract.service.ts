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
};

function matchesContractScope(actor: PublicUser, row: ContractWithRelations): boolean {
  if (actor.role === Role.ADMIN) return true;
  if (actor.role === Role.CLIENT) return row.clientId === actor.id;
  if (actor.role === Role.CONTRACTOR) return row.contractor.userId === actor.id;
  return false;
}