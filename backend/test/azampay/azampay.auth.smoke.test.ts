import { describe, expect, it, vi, beforeAll, beforeEach, afterEach } from "vitest";
import dotenv from "dotenv";
import path from "path";
import { AzamPayAuthClient } from "../../src/integrations/azampay/AzamPayAuthClient";
import { azampayConfigFromEnv, redactAzamPaySecrets } from "../../src/integrations/azampay/azampay.config";

const OPT_IN = process.env.AZAMPAY_AUTH_SMOKE_TEST === "1";

// Read-only load of local backend/.env so azampayConfigFromEnv() can resolve credentials.
// The .env file itself is never modified.
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const originalFetch = globalThis.fetch as typeof fetch;
let fetchCalls: Array<{ url: string; method?: string; body?: string }> = [];

function countingFetch(url: string | URL, init?: RequestInit) {
  fetchCalls.push({
    url: String(url),
    method: init?.method,
    body: typeof init?.body === "string" ? init.body : undefined,
  });
  return originalFetch(url as any, init as any);
}

const smoke = OPT_IN ? describe : describe.skip;

smoke("AzamPay sandbox authentication smoke test", () => {
  beforeEach(() => {
    fetchCalls = [];
    globalThis.fetch = countingFetch as any;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    fetchCalls = [];
  });

  it("loads sandbox configuration from environment", () => {
    const config = azampayConfigFromEnv();
    expect(config).not.toBeNull();
    expect(config!.mode).toBe("sandbox");
    expect(config!.authenticatorBaseUrl).toBe("https://authenticator-sandbox.azampay.co.tz");
  });

  it("obtains a non-empty bearer token with exactly one authentication request", async () => {
    const config = azampayConfigFromEnv();
    expect(config).not.toBeNull();

    const client = new AzamPayAuthClient(config!);
    let token: string | null = null;
    let status: number | undefined;
    try {
      token = await client.getAccessToken();
    } catch (e: any) {
      status = e?.status;
    }

    // HTTP success/failure status surfaced here (visible when credentials are rejected or request fails).
    expect(status).toBeUndefined();

    expect(typeof token).toBe("string");
    expect(token!.length).toBeGreaterThan(0);

    // Exactly one external authentication request.
    expect(fetchCalls.length).toBe(1);
    const call = fetchCalls[0];
    expect(call.url).toContain("/AppRegistration/GenerateToken");
    expect(call.method).toBe("POST");

    // Token caching initialized: second call reuses cache, no additional request.
    const cached = await client.getAccessToken();
    expect(cached).toBe(token);
    expect(fetchCalls.length).toBe(1);
  }, 30000);

  it("redacts token and secrets when present in a string", () => {
    const config = azampayConfigFromEnv();
    expect(config).not.toBeNull();
    const secret = config!.clientSecret;
    expect(secret.length).toBeGreaterThan(0);
    const sample = `accessToken=token-123 clientSecret=${secret}`;
    const redacted = redactAzamPaySecrets(sample, config!);
    expect(redacted).toContain("[REDACTED]");
    expect(redacted).not.toContain(secret);
  });
});
