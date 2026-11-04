import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const contractVersionInclude = {
  User: {
    select: { id: true, fullName: true },
  },
  Contract_ContractVersion_contractIdToContract: {
    select: { id: true, reference: true, clientId: true, contractorId: true, projectId: true },
  },
} satisfies Prisma.ContractVersionInclude;

export type ContractVersionWithRelations = Prisma.ContractVersionGetPayload<{
  include: typeof contractVersionInclude;
}>;

export const contractVersionRepository = {
  create(input: {
    contractId: string;
    versionNumber: number;
    content: string;
    contentHash: string;
    createdById?: string | null;
  }): Promise<ContractVersionWithRelations> {
    return prisma.contractVersion.create({
      data: input,
      include: contractVersionInclude,
    });
  },

  findByContract(contractId: string): Promise<ContractVersionWithRelations[]> {
    return prisma.contractVersion.findMany({
      where: { contractId },
      include: contractVersionInclude,
      orderBy: [{ versionNumber: "asc" }, { createdAt: "asc" }],
    });
  },

  getById(id: string): Promise<ContractVersionWithRelations | null> {
    return prisma.contractVersion.findUnique({
      where: { id },
      include: contractVersionInclude,
    });
  },

  findByContractAndNumber(contractId: string, versionNumber: number): Promise<ContractVersionWithRelations | null> {
    return prisma.contractVersion.findUnique({
      where: { contractId_versionNumber: { contractId, versionNumber } },
      include: contractVersionInclude,
    });
  },

  findLatestByContract(contractId: string): Promise<ContractVersionWithRelations | null> {
    return prisma.contractVersion.findFirst({
      where: { contractId },
      orderBy: [{ versionNumber: "desc" }, { createdAt: "desc" }, { id: "asc" }],
      include: contractVersionInclude,
    });
  },
};
