import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export const procurementRequestRepository = {
  async create(data: Prisma.ProcurementRequestUncheckedCreateInput) {
    return prisma.procurementRequest.create({ data });
  },

  async findById(id: string) {
    return prisma.procurementRequest.findUnique({
      where: { id },
      include: {
        Project: true,
        Boq: true,
        User: true,
        ProcurementRequestItem: { include: { BoqItem: true }, orderBy: [{ sortOrder: "asc" }, { id: "asc" }] },
        ProcurementQuotation: { orderBy: [{ receivedAt: "desc" }, { id: "desc" }] },
        ProcurementPurchase: true,
        ProcurementDelivery: true,
      },
    });
  },

  async listByProject(projectId: string) {
    return prisma.procurementRequest.findMany({
      where: { projectId },
      include: {
        ProcurementRequestItem: true,
        ProcurementQuotation: true,
        ProcurementPurchase: true,
        ProcurementDelivery: true,
      },
      orderBy: { createdAt: "desc" },
    });
  },

  async addItem(data: Prisma.ProcurementRequestItemUncheckedCreateInput) {
    return prisma.procurementRequestItem.create({ data });
  },

  async addQuotation(data: Prisma.ProcurementQuotationUncheckedCreateInput) {
    return prisma.procurementQuotation.create({ data });
  },

  async selectQuotation(requestId: string, quotationId: string) {
    return prisma.$transaction(async (tx) => {
      await tx.procurementQuotation.updateMany({ where: { procurementRequestId: requestId }, data: { isSelected: false } });
      await tx.procurementQuotation.update({ where: { id: quotationId }, data: { isSelected: true } });
      return tx.procurementRequest.update({ where: { id: requestId }, data: { status: "QUOTED" } });
    });
  },

  async createPurchase(data: Prisma.ProcurementPurchaseUncheckedCreateInput) {
    return prisma.procurementPurchase.create({ data });
  },

  async createDelivery(data: Prisma.ProcurementDeliveryUncheckedCreateInput) {
    return prisma.procurementDelivery.create({ data });
  },

  async updateStatus(id: string, status: any) {
    return prisma.procurementRequest.update({ where: { id }, data: { status } });
  },
};
