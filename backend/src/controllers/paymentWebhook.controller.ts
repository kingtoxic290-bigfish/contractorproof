import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import { MockPaymentProviderAdapter } from "../integrations/payment/MockPaymentProviderAdapter";
import { prisma } from "../repositories/prisma";
import { reconcileByProviderEvent } from "../services/paymentReconciliation.service";

export async function paymentWebhook(req: Request, res: Response, next: NextFunction) {
  try {
    const signature = String(req.headers["x-mock-signature"] ?? "");
    const adapter = new MockPaymentProviderAdapter();
    const raw = JSON.stringify(req.body ?? {});
    if (!adapter.verifyWebhookSignature(raw, signature)) {
      throw new ApiError(401, "INVALID_SIGNATURE", "invalid webhook signature");
    }
    const event = adapter.parseWebhook(raw);
    const result = await reconcileByProviderEvent(adapter, {
      provider: "mock",
      providerEventId: event.providerEventId,
      providerRef: event.providerRef,
      status: event.status,
      amountMinor: event.amountMinor,
    });
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}
