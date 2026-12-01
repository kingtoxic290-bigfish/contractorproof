import crypto from "crypto";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { AzamPayCollectionAdapter } from "../../src/integrations/azampay/AzamPayCollectionAdapter";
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

const baseCallback = {
  message: "ok",
  user: "u",
  password: "p",
  clientId: "c",
  transactionstatus: "success",
  operator: "Airtel",
  reference: "AZ-REF",
  externalreference: "EXT-REF",
  utilityref: "UTIL-1",
  amount: "1000",
  transid: "TX-1",
  msisdn: "255700000000",
  mnoreference: "MNO-1",
};

function makeKeyPair() {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
}

function signPayload(keyPair: crypto.KeyPair<crypto.RSAKeyPairKeyObject>, payload: string): string {
  const signer = crypto.createSign("SHA256");
  signer.update(payload, "utf8");
  signer.end();
  return signer.sign(keyPair.privateKey).toString("base64");
}

function signedCallback(keyPair: crypto.KeyPair<crypto.RSAKeyPairKeyObject>, overrides: Record<string, unknown> = {}) {
  const cb = { ...baseCallback, ...overrides };
  const signature = signPayload(keyPair, `${cb.utilityref}${cb.externalreference}${cb.transactionstatus}${cb.operator}`);
  return { raw: JSON.stringify(cb), signature, cb };
}

describe("AzamPayCollectionAdapter", () => {
  beforeEach(() => {
    process.env.AZAMPAY_AMOUNT_UNIT = "minor";
    process.env.AZAMPAY_COLLECTION_PROVIDER = "Mpesa";
  });

  it("submits MNO checkout with documented payload shape and returns ACCEPTED (not confirmed)", async () => {
    const fetchImpl = vi.fn(async (_url: string, init: any) => ({
      res: { ok: true, status: 200 } as Response,
      json: { success: true, transactionId: "tx-123", message: "accepted" },
      text: "{}",
      _body: init.body,
    }));
    const authClient = { getAccessToken: vi.fn(async () => "token") } as any;
    const adapter = new AzamPayCollectionAdapter({ config, authClient, fetchImpl: fetchImpl as any });
    const res = await adapter.submit({ instructionId: "instr-1", externalReference: "COLL-abc-123", amountMinor: 1000, currency: "TZS", recipientRef: "255700000000" });
    expect(res.status).toBe("ACCEPTED");
    expect(res.providerRef).toBe("tx-123");
    const submitCall = fetchImpl.mock.calls[0];
    expect(submitCall[0]).toBe("https://sandbox.azampay.co.tz/azampay/mno/checkout");
    expect(submitCall[1].headers.Authorization).toBe("Bearer token");
    const body = JSON.parse(submitCall[1].body);
    expect(body.accountNumber).toBe("255700000000");
    expect(body.amount).toBe(1000);
    expect(body.currency).toBe("TZS");
    expect(body.externalId).toBe("COLL-abc-123");
    expect(body.provider).toBe("Mpesa");
  });

  it("refuses to submit when amount unit conversion is not explicitly configured", async () => {
    delete process.env.AZAMPAY_AMOUNT_UNIT;
    const adapter = new AzamPayCollectionAdapter({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: vi.fn() as any });
    await expect(adapter.submit({ instructionId: "i", externalReference: "COLL-test", amountMinor: 1, currency: "TZS", recipientRef: "255700000000" })).rejects.toThrow(/AZAMPAY_AMOUNT_UNIT/);
  });

  it("maps checkout initiation failure to FAILED", async () => {
    const fetchImpl = vi.fn(async () => ({ res: { ok: true, status: 200 } as Response, json: { success: false, message: "bad" }, text: "{}" }));
    const adapter = new AzamPayCollectionAdapter({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: fetchImpl as any });
    const res = await adapter.submit({ instructionId: "i", externalReference: "COLL-test", amountMinor: 1, currency: "TZS", recipientRef: "255700000000" });
    expect(res.status).toBe("FAILED");
  });

  it("rejects submit when externalReference is missing or empty", async () => {
    const fetchImpl = vi.fn();
    const authClient = { getAccessToken: vi.fn(async () => "token") } as any;
    const adapter = new AzamPayCollectionAdapter({ config, authClient, fetchImpl: fetchImpl as any });
    await expect(adapter.submit({ instructionId: "i", externalReference: "", amountMinor: 1, currency: "TZS", recipientRef: "255700000000" })).rejects.toThrow(/externalReference is required/);
    await expect(adapter.submit({ instructionId: "i", externalReference: "   ", amountMinor: 1, currency: "TZS", recipientRef: "255700000000" })).rejects.toThrow(/externalReference is required/);
    // Note: TypeScript will catch missing externalReference at compile time, but we test the runtime guard.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("parses and normalizes checkout callback status", () => {
    const adapter = new AzamPayCollectionAdapter({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: vi.fn() as any });
    const event = adapter.parseWebhook(JSON.stringify(baseCallback));
    expect(event.providerRef).toBe("EXT-REF");
    expect(event.providerEventId).toBe("TX-1");
    expect(event.status).toBe("CONFIRMED");
    expect(event.amountMinor).toBe(1000);
    expect(adapter.parseWebhook(JSON.stringify({ ...baseCallback, transactionstatus: "failure", transid: "TX-2" })).status).toBe("FAILED");
  });

  it("verifies callback signature when public key is available", async () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const payload = `${baseCallback.utilityref}${baseCallback.externalreference}${baseCallback.transactionstatus}${baseCallback.operator}`;
    const signer = crypto.createSign("SHA256");
    signer.update(payload, "utf8");
    signer.end();
    const signature = signer.sign(privateKey).toString("base64");
    const pem = publicKey.export({ type: "spki", format: "pem" }).toString();
    const adapter = new AzamPayCollectionAdapter({
      config,
      authClient: { getAccessToken: async () => "t" } as any,
      fetchImpl: vi.fn() as any,
      getCachedPublicKeyPem: () => pem,
    });
    await expect(adapter.verifyWebhookSignatureAsync(JSON.stringify({ ...baseCallback, signature }), signature)).resolves.toBe(true);
    // amount is unsigned; tamper a signed field
    await expect(adapter.verifyWebhookSignatureAsync(JSON.stringify({ ...baseCallback, transactionstatus: "failure" }), signature)).resolves.toBe(false);
  });

  it("queryStatus is unknown because official checkout status endpoint is unverified", async () => {
    const adapter = new AzamPayCollectionAdapter({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: vi.fn() as any });
    await expect(adapter.queryStatus("ref")).resolves.toMatchObject({ status: "UNKNOWN" });
  });

  describe("dynamic public-key retrieval", () => {
    function makeAdapter(opts: {
      getPublicKeyPem?: (token: string) => Promise<string>;
      getCachedPublicKeyPem?: () => string | null;
      setCachedPublicKeyPem?: (pem: string) => void;
      authClient?: any;
    }) {
      return new AzamPayCollectionAdapter({
        config,
        authClient: opts.authClient ?? ({ getAccessToken: async () => "token" } as any),
        fetchImpl: vi.fn() as any,
        getPublicKeyPem: opts.getPublicKeyPem,
        getCachedPublicKeyPem: opts.getCachedPublicKeyPem,
        setCachedPublicKeyPem: opts.setCachedPublicKeyPem,
      });
    }

    it("calls getPublicKeyPem when no cached key exists", async () => {
      const keyPair = makeKeyPair();
      const { raw, signature } = signedCallback(keyPair);
      const pem = keyPair.publicKey.export({ type: "spki", format: "pem" }).toString();
      const getPublicKeyPem = vi.fn(async () => pem);
      const adapter = makeAdapter({ getCachedPublicKeyPem: () => null, setCachedPublicKeyPem: vi.fn(), getPublicKeyPem });
      await expect(adapter.verifyWebhookSignatureAsync(raw, signature)).resolves.toBe(true);
      expect(getPublicKeyPem).toHaveBeenCalledTimes(1);
      expect(getPublicKeyPem).toHaveBeenCalledWith("token");
    });

    it("caches the retrieved key via setCachedPublicKeyPem", async () => {
      const keyPair = makeKeyPair();
      const { raw, signature } = signedCallback(keyPair);
      const pem = keyPair.publicKey.export({ type: "spki", format: "pem" }).toString();
      const setCached = vi.fn();
      const getPublicKeyPem = vi.fn(async () => pem);
      const adapter = makeAdapter({ getCachedPublicKeyPem: () => null, setCachedPublicKeyPem: setCached, getPublicKeyPem });
      await expect(adapter.verifyWebhookSignatureAsync(raw, signature)).resolves.toBe(true);
      expect(setCached).toHaveBeenCalledWith(pem);
    });

    it("reuses the cached key without calling getPublicKeyPem", async () => {
      const keyPair = makeKeyPair();
      const { raw, signature } = signedCallback(keyPair);
      const pem = keyPair.publicKey.export({ type: "spki", format: "pem" }).toString();
      const getPublicKeyPem = vi.fn(async () => pem);
      const adapter = makeAdapter({ getCachedPublicKeyPem: () => pem, setCachedPublicKeyPem: vi.fn(), getPublicKeyPem });
      await expect(adapter.verifyWebhookSignatureAsync(raw, signature)).resolves.toBe(true);
      expect(getPublicKeyPem).not.toHaveBeenCalled();
    });

    it("refreshes the key (re-calls getPublicKeyPem) when the initial signature verification fails", async () => {
      const wrongPair = makeKeyPair();
      const rightPair = makeKeyPair();
      const { raw, signature } = signedCallback(rightPair);
      const rightPem = rightPair.publicKey.export({ type: "spki", format: "pem" }).toString();
      const wrongPem = wrongPair.publicKey.export({ type: "spki", format: "pem" }).toString();
      let calls = 0;
      const getPublicKeyPem = vi.fn(async () => {
        calls += 1;
        return calls === 1 ? wrongPem : rightPem;
      });
      const clearCache = vi.fn();
      const authClient = { getAccessToken: async () => "token", clearCache } as any;
      const adapter = makeAdapter({
        getCachedPublicKeyPem: () => null,
        setCachedPublicKeyPem: vi.fn(),
        getPublicKeyPem,
        authClient,
      });
      await expect(adapter.verifyWebhookSignatureAsync(raw, signature)).resolves.toBe(true);
      expect(getPublicKeyPem).toHaveBeenCalledTimes(2);
      expect(clearCache).toHaveBeenCalled();
    });

    it("rejects the callback when public-key retrieval fails", async () => {
      const keyPair = makeKeyPair();
      const { raw, signature } = signedCallback(keyPair);
      const getPublicKeyPem = vi.fn(async () => {
        throw new Error("public-key retrieval failed");
      });
      const adapter = makeAdapter({ getCachedPublicKeyPem: () => null, setCachedPublicKeyPem: vi.fn(), getPublicKeyPem });
      await expect(adapter.verifyWebhookSignatureAsync(raw, signature)).rejects.toThrow(/public-key retrieval failed/);
    });

    it("returns false when no key is available and getPublicKeyPem is absent", async () => {
      const adapter = makeAdapter({ getCachedPublicKeyPem: () => null });
      await expect(adapter.verifyWebhookSignatureAsync(JSON.stringify(baseCallback), "sig")).resolves.toBe(false);
    });
  });
});
