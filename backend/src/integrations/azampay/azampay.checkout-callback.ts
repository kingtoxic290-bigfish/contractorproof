import crypto from "crypto";
import type { AzamPayCollectionCallback } from "./azampay.types";

export function parseAzamPayCheckoutCallback(rawBody: string): AzamPayCollectionCallback {
  const parsed = JSON.parse(rawBody) as Partial<AzamPayCollectionCallback>;
  // Required fields per official docs.
  const required: Array<keyof AzamPayCollectionCallback> = [
    "message","user","password","clientId","transactionstatus","operator","reference","externalreference","utilityref","amount","transid","msisdn","mnoreference",
  ];
  for (const key of required) {
    if (parsed[key] === undefined || parsed[key] === null || String(parsed[key]) === "") {
      throw new Error(`AzamPay checkout callback missing required field: ${String(key)}`);
    }
  }
  return parsed as AzamPayCollectionCallback;
}

/**
 * Official docs: signature is RSA SHA-256 PKCS#1 v1.5 over concatenated string
 * `{utilityref}{externalreference}{transactionstatus}{operator}`.
 */
export function buildAzamPayCheckoutSignaturePayload(cb: Pick<AzamPayCollectionCallback, "utilityref" | "externalreference" | "transactionstatus" | "operator">): string {
  return `${cb.utilityref}${cb.externalreference}${cb.transactionstatus}${cb.operator}`;
}

export function verifyAzamPayCheckoutSignature(
  cb: Pick<AzamPayCollectionCallback, "utilityref" | "externalreference" | "transactionstatus" | "operator">,
  signatureBase64: string,
  publicKeyPem: string,
): boolean {
  if (!signatureBase64 || !publicKeyPem) return false;
  const payload = buildAzamPayCheckoutSignaturePayload(cb);
  const verifier = crypto.createVerify("SHA256");
  verifier.update(payload, "utf8");
  verifier.end();
  try {
    return verifier.verify(publicKeyPem, signatureBase64, "base64");
  } catch {
    return false;
  }
}
