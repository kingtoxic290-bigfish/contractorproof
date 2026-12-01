import { describe, expect, it, beforeEach, afterEach } from "vitest";
import dotenv from "dotenv";
import path from "path";
import { AzamPayAuthClient } from "../../src/integrations/azampay/AzamPayAuthClient";
import { fetchAzamPayPublicKeyPem } from "../../src/integrations/azampay/azampay.public-key";
import { azampayConfigFromEnv } from "../../src/integrations/azampay/azampay.config";

const OPT_IN = process.env.AZAMPAY_PUBLIC_KEY_SMOKE_TEST === "1";

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const originalFetch = globalThis.fetch as typeof fetch;
let fetchCalls: Array<{ url: string; method?: string; status?: number }> = [];

function trackingFetch(url: string | URL, init?: RequestInit) {
  const u = String(url);
  return originalFetch(url as any, init as any).then((res) => {
    fetchCalls.push({ url: u, method: init?.method, status: res.status });
    return res.clone();
  }) as any;
}

const smoke = OPT_IN ? describe : describe.skip;

smoke("AzamPay sandbox public-key retrieval smoke test", () => {
  beforeEach(() => {
    fetchCalls = [];
    globalThis.fetch = trackingFetch as any;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    fetchCalls = [];
  });

  it("obtains a fresh access token and retrieves a valid PEM public key", async () => {
    const config = azampayConfigFromEnv();
    expect(config).not.toBeNull();

    // New client instance: no in-process cached token, so fresh authentication is required.
    const client = new AzamPayAuthClient(config!);
    const token = await client.getAccessToken();
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(0);

    const publicKey = await fetchAzamPayPublicKeyPem(config!.checkoutBaseUrl, token, config!);

    // Validate PEM structure without printing or exposing the key value.
    const trimmed = publicKey.trim();
    expect(trimmed.startsWith("-----BEGIN PUBLIC KEY-----")).toBe(true);
    expect(trimmed.endsWith("-----END PUBLIC KEY-----")).toBe(true);
    expect(trimmed.length).toBeGreaterThan(50);

    // Exactly one authentication POST and exactly one public-key GET.
    const authCalls = fetchCalls.filter((c) => c.url.includes("/AppRegistration/GenerateToken"));
    const pkCalls = fetchCalls.filter((c) => c.url.includes("/azampay/v1/public-key"));

    expect(authCalls.length).toBe(1);
    expect(authCalls[0]?.method).toBe("POST");
    expect(authCalls[0]?.status).toBeDefined();

    expect(pkCalls.length).toBe(1);
    expect(pkCalls[0]?.method).toBe("GET");
    expect(pkCalls[0]?.status).toBe(200);
  }, 60000);
});
