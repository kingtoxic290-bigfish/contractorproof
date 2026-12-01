import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject } from "./site-access";

export const siteMaterialsService = {
  async list(actor: PublicUser, projectId: string) {
    await assertCanReadSiteProject(actor, projectId);
    const requests = await (prisma as any).procurementRequest.findMany({
      where: { projectId },
      include: { ProcurementPurchase: true, ProcurementDelivery: { orderBy: { deliveredAt: "desc" } }, ProcurementRequestItem: true },
      orderBy: { createdAt: "desc" },
    });
    return requests.map((r:any)=>({
      requestId: r.id, status: r.status, supplierName: r.supplierName, currency: r.currency,
      purchases: (r.ProcurementPurchase||[]).map((p:any)=>({ id:p.id, amountMinor:p.amountMinor, purchasedAt:p.purchasedAt, reference:p.purchaseReference })),
      deliveries: (r.ProcurementDelivery||[]).map((d:any)=>({ id:d.id, status:d.status, deliveredAt:d.deliveredAt, expectedQuantity:d.expectedQuantity, receivedQuantity:d.receivedQuantity, receivedConfirmed:!!d.receivedConfirmed, shortageNotes:d.shortageNotes, damageNotes:d.damageNotes, notes:d.notes })),
      expected: (r.ProcurementPurchase||[]).length > 0 && !(r.ProcurementDelivery||[]).some((d:any)=>d.receivedConfirmed),
      received: (r.ProcurementDelivery||[]).some((d:any)=>d.receivedConfirmed),
      outstandingIssues: (r.ProcurementDelivery||[]).filter((d:any)=>d.shortageNotes || d.damageNotes || (d.expectedQuantity!=null && d.receivedQuantity!=null && Number(d.receivedQuantity)<Number(d.expectedQuantity))).length,
      items: r.ProcurementRequestItem || [],
    }));
  },
};
