import crypto from "crypto";
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { fetchAzamPayPublicKeyPem } from "../../src/integrations/azampay/azampay.public-key";
import type { AzamPayConfig } from "../../src/integrations/azampay/azampay.config";

const { publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const validPem = publicKey.export({ type: "spki", format: "pem" }).toString();

const baseConfig: AzamPayConfig = {
  mode: "sandbox",
  appName: "app",
  clientId: "client-id",
  clientSecret: "client-secret-value",
  apiKey: "test-api-key-value",
  authenticatorBaseUrl: "https://authenticator-sandbox.azampay.co.tz",
  checkoutBaseUrl: "https://sandbox.azampay.co.tz",
  disbursementBaseUrl: "https://api-disbursement-sandbox.azampay.co.tz",
  timeoutMs: 5000,
};

function makeRes(ok: boolean, status: number, body: unknown, textOverride?: string) {
  return {
    ok,
    status,
    text: async () => textOverride ?? JSON.stringify(body),
  } as unknown as Response;
}

const fetchMock = vi.fn();
let originalFetch: ((input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) | undefined;

beforeEach(() => {
  originalFetch = globalThis.fetch as any;
  fetchMock.mockReset();
  (globalThis as any).fetch = fetchMock;
});

afterEach(() => {
  (globalThis as any).fetch = originalFetch;
});

describe("fetchAzamPayPublicKeyPem", () => {
  it("calls the public-key endpoint with GET, Bearer token, X-API-KEY and Accept header", async () => {
    const token = "ak-12345";
    fetchMock.mockResolvedValue(makeRes(true, 200, { success: true, format: "Pem", publicKey: validPem }));

    const result = await fetchAzamPayPublicKeyPem(baseConfig.checkoutBaseUrl, token, baseConfig);

    expect(result).toBe(validPem);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${baseConfig.checkoutBaseUrl}/azampay/v1/public-key?format=Pem`);
    expect(init.method).toBe("GET");
    expect(init.headers.Accept).toBe("application/json");
    expect(init.headers.Authorization).toBe(`Bearer ${token}`);
    expect(init.headers["X-API-KEY"]).toBe("test-api-key-value");
  });

  it("rejects when X-API-KEY is missing from config", async () => {
    const configWithoutApiKey: AzamPayConfig = { ...baseConfig, apiKey: undefined };
    await expect(
      fetchAzamPayPublicKeyPem(configWithoutApiKey.checkoutBaseUrl, "token", configWithoutApiKey),
    ).rejects.toThrow(/missing X-API-KEY/i);
  });

  it("rejects when X-API-KEY is empty string", async () => {
    const configWithEmptyApiKey: AzamPayConfig = { ...baseConfig, apiKey: "" };
    await expect(
      fetchAzamPayPublicKeyPem(configWithEmptyApiKey.checkoutBaseUrl, "token", configWithEmptyApiKey),
    ).rejects.toThrow(/missing X-API-KEY/i);
  });

  it("does not make an HTTP request when API key is missing", async () => {
    const configWithoutApiKey: AzamPayConfig = { ...baseConfig, apiKey: undefined };
    await expect(
      fetchAzamPayPublicKeyPem(configWithoutApiKey.checkoutBaseUrl, "token", configWithoutApiKey),
    ).rejects.toThrow(/missing X-API-KEY/i);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("redacts X-API-KEY header value in error messages", async () => {
    const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.raw-token-value";
    let errMsg = "";
    try {
      fetchMock.mockResolvedValue(
        makeRes(true, 200, { success: false, format: "Pem", publicKey: "some-message" }),
      );
      await fetchAzamPayPublicKeyPem(baseConfig.checkoutBaseUrl, token, baseConfig);
    } catch (e) {
      errMsg = e instanceof Error ? e.message : String(e ?? "");
    }
    expect(errMsg).not.toContain("test-api-key-value");
  });

  it("redacts client secret and never leaks the raw token in error messages", async () => {
    const configWithSecret: AzamPayConfig = { ...baseConfig, clientSecret: "s3cr3t-client-secret" };
    const token = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.raw-token-value";
    let errMsg = "";
    try {
      fetchMock.mockResolvedValue(
        makeRes(true, 200, { success: false, format: "Pem", publicKey: "s3cr3t-client-secret-leaked" }),
      );
      await fetchAzamPayPublicKeyPem(baseConfig.checkoutBaseUrl, token, configWithSecret);
    } catch (e) {
      errMsg = e instanceof Error ? e.message : String(e ?? "");
    }
    expect(errMsg).toContain("[REDACTED]");
    expect(errMsg).not.toContain("s3cr3t-client-secret");
    expect(errMsg).not.toContain(token);
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe(`Bearer ${token}`);
    expect(fetchMock.mock.calls[0][1].headers["X-API-KEY"]).toBe("test-api-key-value");
  });
});
