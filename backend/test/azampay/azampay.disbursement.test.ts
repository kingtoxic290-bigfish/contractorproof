import crypto from "crypto";
import { describe, expect, it, vi } from "vitest";
import { AzamPayDisbursementClient } from "../../src/integrations/azampay/AzamPayDisbursementClient";
import { buildAzamPayDisbursementChecksum } from "../../src/integrations/azampay/azampay.checksum";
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

function keys() {
  return crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
}

describe("AzamPay disbursement", () => {
  it("builds checksum primitive as Base64(RSA(SHA512(string))) with PKCS1 padding", () => {
    const { privateKey, publicKey } = keys();
    const checksum = buildAzamPayDisbursementChecksum(["a", "b", "c"], privateKey.export({ type: "pkcs8", format: "pem" }).toString());
    expect(typeof checksum).toBe("string");
    expect(checksum.length).toBeGreaterThan(20);
    // Verify by decrypting with public key and comparing SHA512 hash (implementation detail sanity check)
    const decrypted = crypto.publicDecrypt({ key: publicKey, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(checksum, "base64"));
    const hash = crypto.createHash("sha512").update("abc", "utf8").digest();
    expect(Buffer.compare(decrypted, hash)).toBe(0);
  });

  it("refuses checksum construction without key material", () => {
    expect(() => buildAzamPayDisbursementChecksum(["a"], "not-a-key")).toThrow(/private key/i);
  });

  it("blocks disbursement requests when checksum/field construction is unresolved", async () => {
    const client = new AzamPayDisbursementClient({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: vi.fn() as any });
    await expect(client.disburse({
      source: { countryCode: "TZ", fullName: "S", bankName: "Airtel", accountNumber: "1", currency: "TZS" },
      destination: { countryCode: "TZ", fullName: "D", bankName: "Airtel", accountNumber: "2", currency: "TZS" },
      transferDetails: { type: "SWIFT", amount: 1000, dateInEpoch: 1 },
      externalReferenceId: "ref-1",
    } as any)).rejects.toThrow(/checksum/i);
  });

  it("calls documented disbursement endpoint when checksum is explicitly provided", async () => {
    const fetchImpl = vi.fn(async (url: string) => ({
      res: { ok: true, status: 200 } as Response,
      json: { success: true, statusCode: 200, pgReferenceId: "pg-1", message: "Your transaction is in process" },
      text: "{}",
      url,
    }));
    const client = new AzamPayDisbursementClient({ config, authClient: { getAccessToken: async () => "token" } as any, fetchImpl: fetchImpl as any });
    const res = await client.disburse({
      source: { countryCode: "TZ", fullName: "Source", bankName: "tigo", accountNumber: "255700000001", currency: "TZS" },
      destination: { countryCode: "TZ", fullName: "Dest", bankName: "tigo", accountNumber: "255700000002", currency: "TZS" },
      transferDetails: { type: "SWIFT", amount: 1000, dateInEpoch: 1700000000 },
      externalReferenceId: "ext-1",
      checksum: "precomputed",
    });
    expect(res.pgReferenceId).toBe("pg-1");
    expect(res.message).toMatch(/in process/i);
    expect(fetchImpl.mock.calls[0][0]).toBe("https://api-disbursement-sandbox.azampay.co.tz/api/v1/azampay/disburse");
  });

  it("calls name lookup endpoint with checksum", async () => {
    const fetchImpl = vi.fn(async () => ({ res: { ok: true, status: 200 } as Response, json: { status: true, name: "Jane Doe" }, text: "{}" }));
    const client = new AzamPayDisbursementClient({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: fetchImpl as any });
    const res = await client.nameLookup({ bankName: "tigo", accountNumber: "255700000002", checksum: "x" });
    expect(res.name).toBe("Jane Doe");
    expect(fetchImpl.mock.calls[0][0]).toContain("/api/v1/azampay/namelookup");
  });

  it("calls transaction status endpoint with pgReferenceId and bankName", async () => {
    const fetchImpl = vi.fn(async () => ({ res: { ok: true, status: 200 } as Response, json: { success: true, statusCode: 200, message: "ok" }, text: "{}" }));
    const client = new AzamPayDisbursementClient({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: fetchImpl as any });
    await client.getTransactionStatus({ pgReferenceId: "pg-1", bankName: "tigo" });
    expect(fetchImpl.mock.calls[0][0]).toContain("/api/v1/azampay/transactionstatus?pgReferenceId=pg-1&bankName=tigo");
  });

  it("parses disbursement callback payload shape", () => {
    const client = new AzamPayDisbursementClient({ config, authClient: { getAccessToken: async () => "t" } as any, fetchImpl: vi.fn() as any });
    const cb = client.parseCallback(JSON.stringify({ pgReferenceId: "pg-1", initiatorReferenceId: "ext-1", status: "success", operator: "Airtel", amount: "1000" }));
    expect(cb.pgReferenceId).toBe("pg-1");
    expect(cb.status).toBe("success");
  });
});
