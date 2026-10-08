import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const contractInclude = {
  client: { select: { id: true, fullName: true } },
  contractor: { select: { id: true, legalName: true, userId: true } },
  project: { select: { id: true, name: true } },
} satisfies Prisma.ContractInclude;

export type ContractWithRelations = Prisma.ContractGetPayload<{
  include: typeof contractInclude;
}>;

export const contractRepository = {
  create(input: {
    reference: string;
    clientId: string;
    contractorId: string;
    projectId: string;
  }): Promise<ContractWithRelations> {
    return prisma.contract.create({ data: input, include: contractInclude });
  },

  findAccessible(where: Prisma.ContractWhereInput): Promise<ContractWithRelations[]> {
    return prisma.contract.findMany({
      where,
      include: contractInclude,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  },

  getById(id: string): Promise<ContractWithRelations | null> {
    return prisma.contract.findUnique({ where: { id }, include: contractInclude });
  },
};