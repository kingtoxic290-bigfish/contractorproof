import type { PaymentProviderAdapter } from "./PaymentProviderAdapter";
import { MockPaymentProviderAdapter } from "./MockPaymentProviderAdapter";

export type PaymentProviderName = "mock" | "azampay";
export type CollectionWebhookProviderName = "mock" | "azampay";

export interface PaymentProviderResolution {
  name: PaymentProviderName;
  adapter: PaymentProviderAdapter;
}

function isExplicitProviderSet(explicit: string | undefined): explicit is string {
  return typeof explicit === "string" && explicit.length > 0;
}

/**
 * Resolves configured payout provider. Fails closed for unknown explicitly configured providers.
 * Historical MOCK_PAYMENT_PROVIDER compatibility is preserved only when PAYMENT_PROVIDER is not explicitly set.
 */
export function getConfiguredPaymentProviderName(env: NodeJS.ProcessEnv = process.env): PaymentProviderName {
  const explicit = env.PAYMENT_PROVIDER?.trim().toLowerCase();
  if (isExplicitProviderSet(explicit)) {
    if (explicit === "azampay") return "azampay";
    if (explicit === "mock") return "mock";
    throw new Error(`Unsupported PAYMENT_PROVIDER "${env.PAYMENT_PROVIDER}". Supported: mock, azampay (azampay is not wired to payout flow).`);
  }
  // Backward compatibility with existing mock env flag/tests.
  if (env.MOCK_PAYMENT_PROVIDER === "true") return "mock";
  if (env.MOCK_PAYMENT_PROVIDER === "false") return "mock"; // preserves historical env key semantics; selection still uses mock adapter unless explicit provider added.
  return "mock";
}

/**
 * Returns the adapter for the existing payout/payment-instruction flow.
 *
 * IMPORTANT: AzamPay MNO checkout is a collection operation in official docs. It must NOT be
 * implicitly wired into the existing payout submission path until a separate collection-domain
 * flow is implemented and amount/unit/reference semantics are verified.
 */
export function getPaymentProvider(env: NodeJS.ProcessEnv = process.env): PaymentProviderResolution {
  const name = getConfiguredPaymentProviderName(env);
  if (name === "azampay") {
    throw new Error(
      "PAYMENT_PROVIDER=azampay is not wired to the existing payout/payment-instruction flow. AzamPay collection and disbursement integrations are isolated and require verified collection-domain/disbursement wiring.",
    );
  }
  return { name: "mock", adapter: new MockPaymentProviderAdapter() };
}

/**
 * Resolves the inbound collection webhook provider independently of PAYMENT_PROVIDER.
 * This allows AzamPay inbound callbacks (COLLECTION_WEBHOOK_PROVIDER=azampay) while
 * keeping the existing payout flow on Mock (PAYMENT_PROVIDER=mock). Fails closed for
 * unknown explicitly configured providers.
 */
export function getConfiguredCollectionWebhookProviderName(
  env: NodeJS.ProcessEnv = process.env,
): CollectionWebhookProviderName {
  const explicit = env.COLLECTION_WEBHOOK_PROVIDER?.trim().toLowerCase();
  if (explicit === "azampay") return "azampay";
  if (explicit === "mock") return "mock";
  if (explicit && explicit.length > 0) {
    throw new Error(
      `Unsupported COLLECTION_WEBHOOK_PROVIDER "${env.COLLECTION_WEBHOOK_PROVIDER}". Supported: mock, azampay.`,
    );
  }
  return "mock";
}
