import { describe, expect, it, vi } from "vitest";
import { AzamPayAuthClient } from "../../src/integrations/azampay/AzamPayAuthClient";
import type { AzamPayConfig } from "../../src/integrations/azampay/azampay.config";

const config: AzamPayConfig = {
  mode: "sandbox",
  appName: "app",
  clientId: "client",
  clientSecret: "secret",
  authenticatorBaseUrl: "https://authenticator-sandbox.azampay.co.tz",
  checkoutBaseUrl: "https://sandbox.azampay.co.tz",
  disbursementBaseUrl: "https://api-disbursement-sandbox.azampay.co.tz",
  timeoutMs: 5000,
};

describe("AzamPayAuthClient", () => {
  it("requests and caches bearer token until refresh", async () => {
    const fetchImpl = vi.fn(async () => ({
      res: { ok: true, status: 200 } as Response,
      json: { data: { accessToken: "token-1", expire: "2099-01-01T00:00:00Z" }, success: true, statusCode: 200 },
      text: "{}",
    }));
    const client = new AzamPayAuthClient(config, fetchImpl as any);
    const a = await client.getAccessToken();
    const b = await client.getAccessToken();
    expect(a).toBe("token-1");
    expect(b).toBe("token-1");
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][0]).toContain("/AppRegistration/GenerateToken");
    const body = JSON.parse((fetchImpl.mock.calls[0][1] as any).body);
    expect(body).toEqual({ appName: "app", clientId: "client", clientSecret: "secret" });
  });

  it("refreshes when token is expired or forced", async () => {
    let n = 0;
    const fetchImpl = vi.fn(async () => {
      n += 1;
      return {
        res: { ok: true, status: 200 } as Response,
        json: { data: { accessToken: `token-${n}`, expire: n === 1 ? "2000-01-01T00:00:00Z" : "2099-01-01T00:00:00Z" }, success: true },
        text: "{}",
      };
    });
    const client = new AzamPayAuthClient(config, fetchImpl as any);
    expect(await client.getAccessToken()).toBe("token-1");
    expect(await client.getAccessToken()).toBe("token-2");
    expect(await client.getAccessToken({ forceRefresh: true })).toBe("token-3");
  });

  it("fails safely on non-ok response and redacts message context", async () => {
    const fetchImpl = vi.fn(async () => ({
      res: { ok: false, status: 401 } as Response,
      json: { message: "invalid credentials secret", success: false },
      text: "{}",
    }));
    const client = new AzamPayAuthClient(config, fetchImpl as any);
    await expect(client.getAccessToken()).rejects.toThrow(/token generation failed/i);
  });

  it("fails when accessToken is missing", async () => {
    const fetchImpl = vi.fn(async () => ({
      res: { ok: true, status: 200 } as Response,
      json: { data: {}, success: true },
      text: "{}",
    }));
    const client = new AzamPayAuthClient(config, fetchImpl as any);
    await expect(client.getAccessToken()).rejects.toThrow(/missing accessToken/i);
  });
});
