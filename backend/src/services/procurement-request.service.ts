import { ApiError } from "../http/errors";
import { procurementRequestRepository } from "../repositories/procurement-request.repository";
import { assertCanManageProject, assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";

export const procurementRequestService = {
  async create(actor: PublicUser, projectId: string, input: any) {
    await assertCanManageProject(actor, projectId);
    const req = await procurementRequestRepository.create({
      projectId,
      boqId: input.boqId || null,
      requestedById: actor.id,
      supplierName: input.supplierName?.trim() || null,
      supplierContact: input.supplierContact?.trim() || null,
      status: "DRAFT",
      notes: input.notes?.trim() || null,
      currency: input.currency || "TZS",
    } as any);
    if (Array.isArray(input.items)) {
      for (let i = 0; i < input.items.length; i++) {
        const it = input.items[i];
        await procurementRequestRepository.addItem({
          procurementRequestId: req.id,
          boqItemId: it.boqItemId || null,
          description: it.description?.trim() || "",
          unit: it.unit?.trim() || "",
          quantity: Number(it.quantity ?? 0),
          estimatedRateMinor: it.estimatedRateMinor ? Number(it.estimatedRateMinor) : null,
          notes: it.notes?.trim() || null,
          sortOrder: i,
        } as any);
      }
    }
    return procurementRequestRepository.findById(req.id);
  },

  async listByProject(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    return procurementRequestRepository.listByProject(projectId);
  },

  async getById(actor: PublicUser, requestId: string) {
    const req = await procurementRequestRepository.findById(requestId);
    if (!req) throw new ApiError(404, "PROCUREMENT_REQUEST_NOT_FOUND", "procurement request not found");
    await assertCanReadProject(actor, req.projectId);
    return req;
  },

  async addQuotation(actor: PublicUser, requestId: string, input: any) {
    const req = await procurementRequestRepository.findById(requestId);
    if (!req) throw new ApiError(404, "PROCUREMENT_REQUEST_NOT_FOUND", "procurement request not found");
    await assertCanManageProject(actor, req.projectId);
    return procurementRequestRepository.addQuotation({
      procurementRequestId: requestId,
      supplierName: input.supplierName?.trim() || "",
      supplierContact: input.supplierContact?.trim() || null,
      quoteReference: input.quoteReference?.trim() || null,
      quotedAmountMinor: Number(input.quotedAmountMinor || 0),
      currency: input.currency || req.currency || "TZS",
      validUntil: input.validUntil ? new Date(input.validUntil) : null,
      notes: input.notes?.trim() || null,
      receivedById: actor.id,
    } as any);
  },

  async selectQuotation(actor: PublicUser, requestId: string, quotationId: string) {
    const req = await procurementRequestRepository.findById(requestId);
    if (!req) throw new ApiError(404, "PROCUREMENT_REQUEST_NOT_FOUND", "procurement request not found");
    await assertCanManageProject(actor, req.projectId);
    return procurementRequestRepository.selectQuotation(requestId, quotationId);
  },

  async createPurchase(actor: PublicUser, requestId: string, input: any) {
    const req = await procurementRequestRepository.findById(requestId);
    if (!req) throw new ApiError(404, "PROCUREMENT_REQUEST_NOT_FOUND", "procurement request not found");
    await assertCanManageProject(actor, req.projectId);
    const purchase = await procurementRequestRepository.createPurchase({
      procurementRequestId: requestId,
      quotationId: input.quotationId || null,
      purchaseReference: input.purchaseReference?.trim() || null,
      amountMinor: Number(input.amountMinor || 0),
      currency: input.currency || req.currency || "TZS",
      purchasedById: actor.id,
      notes: input.notes?.trim() || null,
    } as any);
    await procurementRequestRepository.updateStatus(requestId, "ORDERED");
    return purchase;
  },

  async createDelivery(actor: PublicUser, requestId: string, input: any) {
    const req = await procurementRequestRepository.findById(requestId);
    if (!req) throw new ApiError(404, "PROCUREMENT_REQUEST_NOT_FOUND", "procurement request not found");
    await assertCanManageProject(actor, req.projectId);
    const delivery = await procurementRequestRepository.createDelivery({
      procurementRequestId: requestId,
      deliveryReference: input.deliveryReference?.trim() || null,
      receivedById: actor.id,
      notes: input.notes?.trim() || null,
      status: input.status || "DELIVERED",
    } as any);
    await procurementRequestRepository.updateStatus(requestId, "DELIVERED");
    return delivery;
  },
};
