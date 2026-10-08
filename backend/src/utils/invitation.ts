import { randomBytes, createHash } from "node:crypto";

export const INVITATION_EXPIRY_DAYS = 7;

export function generateInvitationToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashInvitationToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function isInvitationExpired(expiresAt: Date): boolean {
  return new Date() >= expiresAt;
}

export function calculateInvitationExpiry(days: number = INVITATION_EXPIRY_DAYS): Date {
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + days);
  expiry.setHours(23, 59, 59, 999);
  return expiry;
}
