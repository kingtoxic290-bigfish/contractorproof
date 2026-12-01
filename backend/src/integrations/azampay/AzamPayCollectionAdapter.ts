import type { PaymentProviderAdapter, ProviderResultStatus, ProviderSubmitResult } from "../payment/PaymentProviderAdapter";
import { AzamPayConfig } from "./azampay.config";
import { AzamPayAuthClient } from "./AzamPayAuthClient";
import { azampayFetchJson } from "./azampay.http";
import { parseAzamPayCheckoutCallback, verifyAzamPayCheckoutSignature } from "./azampay.checkout-callback";
import type { AzamPayMnoCheckoutRequest, AzamPayMnoCheckoutResponse } from "./azampay.types";

export interface AzamPayCollectionAdapterOptions {
  config: AzamPayConfig;
  authClient?: AzamPayAuthClient;
  fetchImpl?: typeof azampayFetchJson;
  getPublicKeyPem?: (authToken: string) => Promise<string>;
  getCachedPublicKeyPem?: () => string | null;
  setCachedPublicKeyPem?: (pem: string) => void;
}

export function normalizeCheckoutCallbackStatus(status: string | undefined): ProviderResultStatus {
  const s = String(status ?? "").trim().toLowerCase();
  if (s === "success" || s === "successful" || s === "completed") return "CONFIRMED";
  if (s === "failed" || s === "failure" || s === "rejected" || s === "cancelled" || s === "canceled") return "FAILED";
  if (!s) return "UNKNOWN";
  return "UNKNOWN";
}

/**
 * Experimental collection adapter for AzamPay MNO checkout.
 *
 * IMPORTANT boundaries:
 * - Existing ContractorProof "payment instruction" flow models payouts/submissions.
 * - MNO checkout is a client collection/checkout operation; do not treat acceptance as confirmed settlement.
 * - This adapter is isolated and should not be wired as a default payout provider without explicit collection-domain integration.
 * - Status query endpoint for checkout is not established in reviewed official docs; queryStatus returns UNKNOWN.
 */
export class AzamPayCollectionAdapter implements PaymentProviderAdapter {
  private readonly auth: AzamPayAuthClient;
  private readonly fetchImpl: typeof azampayFetchJson;

  constructor(private readonly opts: AzamPayCollectionAdapterOptions) {
    this.auth = opts.authClient ?? new AzamPayAuthClient(opts.config);
    this.fetchImpl = opts.fetchImpl ?? azampayFetchJson;
  }

  async submit(input: { instructionId: string; externalReference: string; amountMinor: number; currency: string; recipientRef: string }): Promise<ProviderSubmitResult> {
    // Fail closed: reject missing/empty externalReference before any outbound HTTP request.
    // This prevents undefined externalId from reaching AzamPay and breaking the correlation chain.
    if (!input.externalReference || input.externalReference.trim() === "") {
      throw new Error("externalReference is required and must not be empty for AzamPay collection checkout");
    }
    // recipientRef is used as MSISDN/account number for collection checkout in this isolated adapter.
    // Caller must supply provider/accountNumber/currency/amount mapping appropriate for a collection flow.
    const req = this.toCheckoutRequest(input);
    const token = await this.auth.getAccessToken();
    const url = `${this.opts.config.checkoutBaseUrl}/azampay/mno/checkout`;
    const { res, json } = await this.fetchImpl(
      url,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(req),
      },
      this.opts.config,
      this.opts.config.timeoutMs,
    );
    const body = json as AzamPayMnoCheckoutResponse | null;
    if (!res.ok) {
      return { status: "FAILED", providerRef: body?.transactionId ?? null, message: body?.message ?? `HTTP ${res.status}` };
    }
    if (body?.success === false) {
      return { status: "FAILED", providerRef: body.transactionId ?? null, message: body.message ?? "checkout initiation failed" };
    }
    return {
      status: "ACCEPTED",
      providerRef: body?.transactionId ?? null,
      message: body?.message ?? "checkout accepted; confirmation requires callback/status verification",
    };
  }

  toCheckoutRequest(input: { instructionId: string; externalReference: string; amountMinor: number; currency: string; recipientRef: string }): AzamPayMnoCheckoutRequest {
    // IMPORTANT: AzamPay checkout docs state amount is numeric 0..5,000,000. ContractorProof stores minor units.
    // Conversion is NOT assumed here; callers must provide amountMinor in the unit expected by this adapter or
    // use a verified conversion layer. For safety this adapter passes amountMinor as the numeric amount only when
    // AZAMPAY_AMOUNT_UNIT=minor is explicitly configured for sandbox experiments.
    const amountUnit = process.env.AZAMPAY_AMOUNT_UNIT;
    if (amountUnit !== "minor" && amountUnit !== "major") {
      throw new Error("AZAMPAY_AMOUNT_UNIT must be explicitly set to 'minor' or 'major' after contract verification before submitting checkout requests");
    }
    const amount = amountUnit === "major" ? input.amountMinor / 100 : input.amountMinor;
    const provider = (process.env.AZAMPAY_COLLECTION_PROVIDER as AzamPayMnoCheckoutRequest["provider"]) || "Mpesa";
    // Use externalReference (COLL-{uuid}) as the checkout externalId so the callback's externalreference
    // echoes this exact value, enabling direct lookup by CollectionInstruction.externalReference.
    return {
      accountNumber: input.recipientRef,
      amount,
      currency: input.currency,
      externalId: input.externalReference,
      provider,
      additionalProperties: { contractorProofInstructionId: input.instructionId, amountMinor: input.amountMinor },
    };
  }

  async queryStatus(_providerRef: string): Promise<ProviderSubmitResult> {
    // Checkout status query contract was not established in reviewed official docs.
    return { status: "UNKNOWN", providerRef: _providerRef, message: "checkout status query not implemented: official checkout status endpoint unverified" };
  }

  async requestCancellation(_providerRef: string): Promise<ProviderSubmitResult> {
    return { status: "UNKNOWN", providerRef: _providerRef, message: "cancellation not implemented for AzamPay collection" };
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    // Verification requires the official AzamPay public key and callback fields.
    // Use parse + async verifyPublicKey in webhook controller for full verification.
    // This sync method supports precomputed verification hooks via opts in future; currently returns false unless a cached PEM is present and signature verifies.
    try {
      const cb = parseAzamPayCheckoutCallback(rawBody);
      const pem = this.opts.getCachedPublicKeyPem?.();
      if (!pem) return false;
      return verifyAzamPayCheckoutSignature(cb, signature || cb.signature || "", pem);
    } catch {
      return false;
    }
  }

  async verifyWebhookSignatureAsync(rawBody: string, signatureHeaderOrBody?: string): Promise<boolean> {
    const cb = parseAzamPayCheckoutCallback(rawBody);
    const sig = signatureHeaderOrBody || cb.signature || "";
    if (!sig) return false;
    let pem = this.opts.getCachedPublicKeyPem?.() ?? null;
    if (!pem && this.opts.getPublicKeyPem) {
      const token = await this.auth.getAccessToken();
      pem = await this.opts.getPublicKeyPem(token);
      if (pem) this.opts.setCachedPublicKeyPem?.(pem);
    }
    if (!pem) return false;
    const ok = verifyAzamPayCheckoutSignature(cb, sig, pem);
    if (!ok && this.opts.getPublicKeyPem) {
      this.auth.clearCache();
      const token = await this.auth.getAccessToken();
      const refreshed = await this.opts.getPublicKeyPem(token);
      if (refreshed) {
        this.opts.setCachedPublicKeyPem?.(refreshed);
        return verifyAzamPayCheckoutSignature(cb, sig, refreshed);
      }
    }
    return ok;
  }

  parseWebhook(rawBody: string): { providerEventId: string; providerRef: string; status: ProviderResultStatus; amountMinor: number } {
    const cb = parseAzamPayCheckoutCallback(rawBody);
    // Official docs: utilityref belongs to calling application; externalreference is AzamPay reference.
    const providerRef = cb.externalreference || cb.reference || cb.transid;
    const providerEventId = cb.transid || cb.mnoreference || cb.reference || `${providerRef}:${cb.transactionstatus}`;
    const amountMinor = Number(String(cb.amount ?? "").replace(/[^0-9.-]/g, ""));
    if (!providerRef) throw new Error("AzamPay checkout callback missing provider reference");
    if (!providerEventId) throw new Error("AzamPay checkout callback missing event/reference id");
    if (!Number.isFinite(amountMinor)) throw new Error("AzamPay checkout callback amount is not numeric");
    return {
      providerEventId,
      providerRef,
      status: normalizeCheckoutCallbackStatus(cb.transactionstatus),
      amountMinor,
    };
  }
}
