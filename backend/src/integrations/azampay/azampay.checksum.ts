import crypto from "crypto";

/**
 * Official disbursement docs state:
 * - Calculate checksum using Base64(RSA(SHA512(string))).
 * - For RSA encryption, use PKCS1 padding.
 * - Contact AzamPay team to obtain necessary public key for encryption and the fields used to calculate checksum.
 *
 * IMPORTANT: This helper implements only the documented cryptographic primitive.
 * It DOES NOT guess field ordering or which fields must be included. Callers must supply
 * `fieldsInVerifiedOrder` after contract verification with AzamPay.
 */
export function buildAzamPayDisbursementChecksum(fieldsInVerifiedOrder: string[], privateKeyPem: string): string {
  if (!privateKeyPem?.includes("PRIVATE KEY")) {
    throw new Error("AzamPay disbursement checksum requires verified private key material; do not guess key source");
  }
  const payload = fieldsInVerifiedOrder.join("");
  const hash = crypto.createHash("sha512").update(payload, "utf8").digest();
  // Node supports RSA_PKCS1_PADDING with privateEncrypt for RSA signing/encryption primitive.
  const encrypted = crypto.privateEncrypt({ key: privateKeyPem, padding: crypto.constants.RSA_PKCS1_PADDING }, hash);
  return encrypted.toString("base64");
}

export function isAzamPayDisbursementChecksumReady(input: { checksum?: string; fieldsInVerifiedOrder?: string[]; privateKeyPem?: string }): boolean {
  if (input.checksum && input.checksum.length > 0) return true;
  return !!(input.fieldsInVerifiedOrder?.length && input.privateKeyPem?.includes("PRIVATE KEY"));
}
