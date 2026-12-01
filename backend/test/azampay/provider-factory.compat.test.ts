import { afterEach, describe, expect, it } from "vitest";
import { getConfiguredPaymentProviderName, getPaymentProvider } from "../../src/integrations/payment/provider.factory";
import { MockPaymentProviderAdapter } from "../../src/integrations/payment/MockPaymentProviderAdapter";

const original = { ...process.env };

afterEach(() => {
  process.env = { ...original };
  delete process.env.PAYMENT_PROVIDER;
  delete process.env.MOCK_PAYMENT_PROVIDER;
});

describe("payment provider selection compatibility", () => {
  it("defaults to mock when no provider env is set", () => {
    delete process.env.PAYMENT_PROVIDER;
    delete process.env.MOCK_PAYMENT_PROVIDER;
    expect(getConfiguredPaymentProviderName(process.env)).toBe("mock");
    expect(getPaymentProvider(process.env).adapter).toBeInstanceOf(MockPaymentProviderAdapter);
  });

  it("preserves historical MOCK_PAYMENT_PROVIDER=true behavior", () => {
    process.env.MOCK_PAYMENT_PROVIDER = "true";
    process.env.MOCK_PAYMENT_PROVIDER_SECRET = "test-secret"; // required by mock adapter when flag enabled
    expect(getConfiguredPaymentProviderName(process.env)).toBe("mock");
    expect(getPaymentProvider(process.env).name).toBe("mock");
  });

  it("does not allow AzamPay selection for existing contractor payout flow", () => {
    process.env.PAYMENT_PROVIDER = "azampay";
    expect(getConfiguredPaymentProviderName(process.env)).toBe("azampay");
    expect(() => getPaymentProvider(process.env)).toThrow(/not wired to the existing payout\/payment-instruction flow/i);
  });

  it("fails closed for unknown explicitly configured provider (no silent Mock fallback)", () => {
    process.env.PAYMENT_PROVIDER = "nmb-bank";
    expect(() => getConfiguredPaymentProviderName(process.env)).toThrow(/Unsupported PAYMENT_PROVIDER/i);
    expect(() => getPaymentProvider(process.env)).toThrow(/Unsupported PAYMENT_PROVIDER/i);
  });

  it("preserves historical MOCK_PAYMENT_PROVIDER=false compatibility when PAYMENT_PROVIDER is absent", () => {
    delete process.env.PAYMENT_PROVIDER;
    process.env.MOCK_PAYMENT_PROVIDER = "false";
    expect(getConfiguredPaymentProviderName(process.env)).toBe("mock");
  });
});
