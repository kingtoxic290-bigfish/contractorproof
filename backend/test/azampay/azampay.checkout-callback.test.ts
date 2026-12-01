import crypto from "crypto";
import { describe, expect, it } from "vitest";
import {
  buildAzamPayCheckoutSignaturePayload,
  parseAzamPayCheckoutCallback,
  verifyAzamPayCheckoutSignature,
} from "../../src/integrations/azampay/azampay.checkout-callback";

const base = {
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

describe("AzamPay checkout callback", () => {
  it("parses documented required fields", () => {
    const cb = parseAzamPayCheckoutCallback(JSON.stringify(base));
    expect(cb.utilityref).toBe("UTIL-1");
    expect(cb.transactionstatus).toBe("success");
  });

  it("rejects missing required fields", () => {
    const bad = { ...base } as any;
    delete bad.transid;
    expect(() => parseAzamPayCheckoutCallback(JSON.stringify(bad))).toThrow(/missing required field/i);
  });

  it("builds signature payload in documented order", () => {
    expect(buildAzamPayCheckoutSignaturePayload(base as any)).toBe("UTIL-1EXT-REFsuccessAirtel");
  });

  it("verifies RSA SHA256 PKCS1v1.5 signature over documented payload", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const payload = buildAzamPayCheckoutSignaturePayload(base as any);
    const signer = crypto.createSign("SHA256");
    signer.update(payload, "utf8");
    signer.end();
    const sig = signer.sign(privateKey).toString("base64");
    expect(verifyAzamPayCheckoutSignature(base as any, sig, publicKey.export({ type: "spki", format: "pem" }).toString())).toBe(true);
    expect(verifyAzamPayCheckoutSignature(base as any, sig, "-----BEGIN PUBLIC KEY-----\nMIIB\n-----END PUBLIC KEY-----")).toBe(false);
  });

  it("rejects tampered callback data", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
    const payload = buildAzamPayCheckoutSignaturePayload(base as any);
    const signer = crypto.createSign("SHA256");
    signer.update(payload, "utf8");
    signer.end();
    const sig = signer.sign(privateKey).toString("base64");
    // amount is NOT in the signed payload; tamper a signed field instead
    expect(verifyAzamPayCheckoutSignature({ ...(base as any), transactionstatus: "failure" }, sig, publicKey.export({ type: "spki", format: "pem" }).toString())).toBe(false);
  });
});
