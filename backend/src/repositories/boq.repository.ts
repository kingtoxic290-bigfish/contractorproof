import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

const boqInclude = {
  BoqItem: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }] },
  BoqSection: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }] },
  BoqAdjustment: { orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }] },
  BoqRevision: { orderBy: [{ revisionNo: "desc" as const }] },
  BoqApproval: true,
  BoqVariation: true,
  BoqTemplate: true,
  User: { select: { id: true, fullName: true, email: true } },
} satisfies Prisma.BoqInclude;

export const boqRepository = {
  async findByProjectId(projectId: string) {
    return prisma.boq.findMany({
      where: { projectId },
      include: boqInclude,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
    });
  },

  async findById(id: string) {
    return prisma.boq.findUnique({
      where: { id },
      include: boqInclude,
    });
  },

  async create(data: Prisma.BoqUncheckedCreateInput) {
    return prisma.boq.create({ data });
  },

  async update(id: string, data: Prisma.BoqUncheckedUpdateInput) {
    return prisma.boq.update({ where: { id }, data, include: boqInclude });
  },

  async createItem(data: Prisma.BoqItemUncheckedCreateInput) {
    return prisma.boqItem.create({ data });
  },

  async createItems(items: Prisma.BoqItemUncheckedCreateInput[]) {
    if (items.length === 0) return [];
    return prisma.boqItem.createMany({ data: items as any });
  },

  async createAdjustments(items: any[]) {
    if (items.length === 0) return [];
    if (!(prisma as any).boqAdjustment) return [];
    return (prisma as any).boqAdjustment.createMany({ data: items as any });
  },

  async deleteItems(boqId: string) {
    return prisma.boqItem.deleteMany({ where: { boqId } });
  },

  async createRevision(data: Prisma.BoqRevisionUncheckedCreateInput) {
    return prisma.boqRevision.create({ data });
  },

  async findTemplateById(id: string) {
    return prisma.boqTemplate.findUnique({ where: { id }, include: { BoqTemplateItem: { orderBy: { sortOrder: "asc" } } } });
  },

  async listTemplates() {
    return prisma.boqTemplate.findMany({ orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
  },

  async createApproval(data: Prisma.BoqApprovalUncheckedCreateInput) {
    return prisma.boqApproval.create({ data });
  },

  async findApproval(boqId: string, approverId: string) {
    return prisma.boqApproval.findUnique({ where: { boqId_approverId: { boqId, approverId } } as any });
  },

  async updateApproval(id: string, data: Prisma.BoqApprovalUncheckedUpdateInput) {
    return prisma.boqApproval.update({ where: { id }, data });
  },

  async createVariation(data: Prisma.BoqVariationUncheckedCreateInput) {
    return prisma.boqVariation.create({ data });
  },

  async createSection(data: any) {
    if (!(prisma as any).boqSection) return null;
    return (prisma as any).boqSection.create({ data });
  },
  async findSectionById(id: string) {
    if (!(prisma as any).boqSection) return null;
    return (prisma as any).boqSection.findUnique({ where: { id } });
  },
  async updateSection(id: string, data: any) {
    if (!(prisma as any).boqSection) return null;
    return (prisma as any).boqSection.update({ where: { id }, data });
  },
  async deleteSection(id: string) {
    if (!(prisma as any).boqSection) return null;
    return (prisma as any).boqSection.delete({ where: { id } });
  },
  async findItemById(id: string) {
    return prisma.boqItem.findUnique({ where: { id } });
  },
  async updateItem(id: string, data: any) {
    return prisma.boqItem.update({ where: { id }, data });
  },
  async deleteItem(id: string) {
    return prisma.boqItem.delete({ where: { id } });
  },
  async deleteAdjustments(boqId: string) {
    if (!(prisma as any).boqAdjustment) return null;
    return (prisma as any).boqAdjustment.deleteMany({ where: { boqId } });
  },
};
