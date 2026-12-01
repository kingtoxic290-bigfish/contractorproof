export type ProviderResultStatus =
  | "ACCEPTED"
  | "PENDING"
  | "CONFIRMED"
  | "FAILED"
  | "CANCELLATION_PENDING"
  | "CANCELLED"
  | "REVERSED"
  | "UNKNOWN";

export interface ProviderSubmitResult {
  status: ProviderResultStatus;
  providerRef: string | null;
  message?: string;
}

export interface PaymentProviderAdapter {
  submit(input: { instructionId: string; externalReference: string; amountMinor: number; currency: string; recipientRef: string }): Promise<ProviderSubmitResult>;
  queryStatus(providerRef: string): Promise<ProviderSubmitResult>;
  requestCancellation(providerRef: string): Promise<ProviderSubmitResult>;
  verifyWebhookSignature(rawBody: string, signature: string): boolean;
  parseWebhook(rawBody: string): { providerEventId: string; providerRef: string; status: ProviderResultStatus; amountMinor: number };
}
