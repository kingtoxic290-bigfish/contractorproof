import { describe, expect, it } from "vitest";
import { getConfiguredPaymentProviderName, getConfiguredCollectionWebhookProviderName, getPaymentProvider } from "../../src/integrations/payment/provider.factory";

describe("payment provider factory", () => {
  it("defaults to mock when missing", () => {
    expect(getConfiguredPaymentProviderName({} as NodeJS.ProcessEnv)).toBe("mock");
    expect(getPaymentProvider({} as NodeJS.ProcessEnv).name).toBe("mock");
  });

  it("accepts explicit mock", () => {
    expect(getConfiguredPaymentProviderName({ PAYMENT_PROVIDER: "mock" } as NodeJS.ProcessEnv)).toBe("mock");
  });

  it("refuses to wire AzamPay into existing payout flow", () => {
    expect(getConfiguredPaymentProviderName({ PAYMENT_PROVIDER: "azampay" } as NodeJS.ProcessEnv)).toBe("azampay");
    expect(() => getPaymentProvider({ PAYMENT_PROVIDER: "azampay" } as NodeJS.ProcessEnv)).toThrow(/not wired to the existing payout/i);
  });

  it("fails closed for unknown explicitly configured provider", () => {
    expect(() => getConfiguredPaymentProviderName({ PAYMENT_PROVIDER: "unknown" } as NodeJS.ProcessEnv)).toThrow(/Unsupported PAYMENT_PROVIDER/i);
  });

  it("preserves historical MOCK_PAYMENT_PROVIDER compatibility when PAYMENT_PROVIDER absent", () => {
    expect(getConfiguredPaymentProviderName({ MOCK_PAYMENT_PROVIDER: "true" } as NodeJS.ProcessEnv)).toBe("mock");
    expect(getConfiguredPaymentProviderName({ MOCK_PAYMENT_PROVIDER: "false" } as NodeJS.ProcessEnv)).toBe("mock");
  });
});

describe("collection webhook provider factory", () => {
  it("defaults to mock when COLLECTION_WEBHOOK_PROVIDER is missing", () => {
    expect(getConfiguredCollectionWebhookProviderName({} as NodeJS.ProcessEnv)).toBe("mock");
  });

  it("accepts explicit mock for collection webhook", () => {
    expect(getConfiguredCollectionWebhookProviderName({ COLLECTION_WEBHOOK_PROVIDER: "mock" } as NodeJS.ProcessEnv)).toBe("mock");
  });

  it("returns azampay when COLLECTION_WEBHOOK_PROVIDER=azampay", () => {
    expect(getConfiguredCollectionWebhookProviderName({ COLLECTION_WEBHOOK_PROVIDER: "azampay" } as NodeJS.ProcessEnv)).toBe("azampay");
  });

  it("fails closed for unknown explicitly configured collection webhook provider", () => {
    expect(() => getConfiguredCollectionWebhookProviderName({ COLLECTION_WEBHOOK_PROVIDER: "unknown" } as NodeJS.ProcessEnv)).toThrow(/Unsupported COLLECTION_WEBHOOK_PROVIDER/i);
  });

  it("is independent of PAYMENT_PROVIDER", () => {
    expect(getConfiguredCollectionWebhookProviderName({ PAYMENT_PROVIDER: "mock", COLLECTION_WEBHOOK_PROVIDER: "azampay" } as NodeJS.ProcessEnv)).toBe("azampay");
    expect(getConfiguredCollectionWebhookProviderName({ PAYMENT_PROVIDER: "azampay", COLLECTION_WEBHOOK_PROVIDER: "mock" } as NodeJS.ProcessEnv)).toBe("mock");
    expect(getConfiguredCollectionWebhookProviderName({ PAYMENT_PROVIDER: "azampay", COLLECTION_WEBHOOK_PROVIDER: "azampay" } as NodeJS.ProcessEnv)).toBe("azampay");
  });
});
