import { createHash } from "node:crypto";
import { RepositoryError } from "./errors";

const SHA256_HEX = /^[0-9a-f]{64}$/;

export function normalizeSha256(value: string): string {
  const hex = value.trim().toLowerCase();
  if (!SHA256_HEX.test(hex)) {
    throw new RepositoryError("sha256 must be a 64-character hex SHA-256 digest");
  }
  return hex;
}

export function canonicalizeContractContent(value: unknown): string {
  if (typeof value !== "string") {
    throw new RepositoryError("contract content must be a string");
  }

  const normalized = value.replace(/\r\n?/g, "\n");
  if (!normalized.trim()) {
    throw new RepositoryError("contract content must not be blank");
  }
  return normalized;
}

export function hashContractContent(value: unknown): string {
  const canonical = canonicalizeContractContent(value);
  return createHash("sha256").update(Buffer.from(canonical, "utf8")).digest("hex");
}
