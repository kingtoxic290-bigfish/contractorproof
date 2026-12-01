import { PaymentProviderAdapter, ProviderSubmitResult } from "./PaymentProviderAdapter";
import { env } from "../../config/env";
import crypto from "crypto";

const MOCK_REPLAY_WINDOW_MS = 300000; // 5 minutes

function isMockEnabled(): boolean {
  return process.env.MOCK_PAYMENT_PROVIDER === "true";
}

function getMockSecret(): string {
  return process.env.MOCK_PAYMENT_PROVIDER_SECRET ?? "";
}

// In-memory replay cache for mock provider (development/test only)
const recentEventIds = new Set<string>();
const recentEventTimestamps = new Map<string, number>();

function cleanupReplayCache(): void {
  const now = Date.now();
  for (const [eventId, ts] of recentEventTimestamps.entries()) {
    if (now - ts > MOCK_REPLAY_WINDOW_MS) {
      recentEventIds.delete(eventId);
      recentEventTimestamps.delete(eventId);
    }
  }
}

export class MockPaymentProviderAdapter implements PaymentProviderAdapter {
  constructor() {
    if (env.nodeEnv === "production" && isMockEnabled()) {
      throw new Error(
        "Mock payment provider is disabled in production. Set MOCK_PAYMENT_PROVIDER=false and configure a real bank adapter.",
      );
    }
    if (isMockEnabled() && !getMockSecret()) {
      throw new Error(
        "MOCK_PAYMENT_PROVIDER_SECRET is required when MOCK_PAYMENT_PROVIDER=true",
      );
    }
  }

  async submit(input: { instructionId: string; externalReference: string; amountMinor: number; currency: string; recipientRef: string }): Promise<ProviderSubmitResult> {
    return { status: "ACCEPTED", providerRef: `mock-ref-${crypto.randomBytes(8).toString("hex")}"` };
  }

  async queryStatus(providerRef: string): Promise<ProviderSubmitResult> {
    return { status: "CONFIRMED", providerRef };
  }

  async requestCancellation(): Promise<ProviderSubmitResult> {
    return { status: "CANCELLATION_PENDING", providerRef: `mock-ref-${crypto.randomBytes(8).toString("hex")}"` };
  }

  verifyWebhookSignature(rawBody: string, signature: string): boolean {
    if (!isMockEnabled()) return false;
    const secret = getMockSecret();
    if (!signature || !secret) return false;

    // Expected format: t=timestamp,v1=hmac
    const parts = signature.split(",");
    let timestamp: string | null = null;
    let v1: string | null = null;
    for (const part of parts) {
      const [key, ...valueParts] = part.split("=");
      const value = valueParts.join("=");
      if (key === "t") timestamp = value;
      if (key === "v1") v1 = value;
    }

    if (!timestamp || !v1) return false;

    // Reject stale events (older than replay window)
    const eventTime = Number(timestamp);
    if (isNaN(eventTime) || Date.now() - eventTime > MOCK_REPLAY_WINDOW_MS) {
      return false;
    }

    // Replay protection
    cleanupReplayCache();
    const payload = `${timestamp}.${rawBody}`;
    const expected = crypto
      .createHmac("sha256", secret)
      .update(payload)
      .digest("hex");

    if (!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1))) {
      return false;
    }

    // Check for replay
    if (recentEventIds.has(v1)) return false;
    recentEventIds.add(v1);
    recentEventTimestamps.set(v1, Date.now());

    return true;
  }

  parseWebhook(rawBody: string) {
    const parsed = JSON.parse(rawBody);
    return {
      providerEventId: parsed.eventId ?? parsed.providerEventId ?? "",
      providerRef: parsed.providerRef ?? "",
      status: parsed.status ?? "UNKNOWN",
      amountMinor: Number(parsed.amountMinor ?? 0),
    };
  }
}

export { MOCK_REPLAY_WINDOW_MS as MOCK_ENABLED };
