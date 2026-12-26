import crypto from "crypto";
import { Role } from "@prisma/client";
import { isValidCrbReference } from "../integrations/crb/CrbAdapter";
import { ApiError } from "../http/errors";
import { prisma } from "../repositories/prisma";
import { userRepository } from "../repositories/user.repository";
import { ATTEST_ROLES, PRIVILEGED_ROLES, PUBLIC_REGISTER_ROLES, type PublicUser } from "../types";
import {
  ACCESS_TOKEN_EXPIRES_IN,
  compareRefreshToken,
  generateRefreshToken,
  hashRefreshToken,
  signAccessToken,
  verifyAccessToken,
} from "../utils/jwt";
import { hashPassword, verifyPasswordOrDummy } from "../utils/password";
import {
  clearFailedLoginAttempts,
  recordFailedLoginAttempt,
} from "../middleware/rateLimit";
import { sendNotificationEmail } from "../services/notifications/email.service";
import { emailTemplates } from "../services/notifications/templates";
import type { Request } from "express";

const REFRESH_TOKEN_COOKIE = "refreshToken";
const CSRF_TOKEN_COOKIE = "csrfToken";
const REFRESH_TOKEN_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000; // 30 days
const PASSWORD_RESET_TOKEN_EXPIRY_MS = 60 * 60 * 1000; // 1 hour
const PASSWORD_RESET_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour
const PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS = 3;

const passwordResetRateLimitBuckets = new Map<string, { count: number; resetAt: number }>();

function prunePasswordResetBuckets(now: number): void {
  for (const [key, bucket] of passwordResetRateLimitBuckets) {
    if (bucket.resetAt <= now) passwordResetRateLimitBuckets.delete(key);
  }
}

setInterval(() => {
  const now = Date.now();
  prunePasswordResetBuckets(now);
}, PASSWORD_RESET_RATE_LIMIT_WINDOW_MS).unref();

function checkPasswordResetRateLimit(email: string): void {
  const normalizedEmail = email.trim().toLowerCase();
  const key = `password-reset:${normalizedEmail}`;
  const now = Date.now();
  let bucket = passwordResetRateLimitBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + PASSWORD_RESET_RATE_LIMIT_WINDOW_MS };
    passwordResetRateLimitBuckets.set(key, bucket);
  }
  if (bucket.count >= PASSWORD_RESET_RATE_LIMIT_MAX_ATTEMPTS) {
    const retryAfterSeconds = Math.ceil((bucket.resetAt - now) / 1000);
    throw new ApiError(429, "RATE_LIMITED", "too many password reset requests; try again later");
  }
  bucket.count += 1;
}

function recordPasswordResetRequest(email: string): void {
  checkPasswordResetRateLimit(email);
}

function cookieOptions(nodeEnv: string): Record<string, unknown> {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: nodeEnv === "production",
    path: "/",
    maxAge: REFRESH_TOKEN_MAX_AGE_MS,
  };
}

function csrfCookieOptions(nodeEnv: string): Record<string, unknown> {
  return {
    httpOnly: false,
    sameSite: "strict" as const,
    secure: nodeEnv === "production",
    path: "/",
    maxAge: REFRESH_TOKEN_MAX_AGE_MS,
  };
}

function toPublicUser(user: { id: string; email: string; fullName: string; role: Role }): PublicUser {
  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
  };
}

function isPublicRegisterRole(role: string): role is (typeof PUBLIC_REGISTER_ROLES)[number] {
  return (PUBLIC_REGISTER_ROLES as readonly string[]).includes(role);
}

function isPrivilegedRole(role: string): boolean {
  return (PRIVILEGED_ROLES as readonly string[]).includes(role);
}

function cryptoRandomToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export const authService = {
  async register(input: {
    email: string;
    password: string;
    fullName: string;
    role: string;
    crbRegistrationNumber?: unknown;
  }): Promise<{ token: string; user: PublicUser }> {
    const email = input.email.trim();
    const fullName = input.fullName.trim();
    const role = String(input.role ?? "").trim();

    if (!email || !input.password || !fullName) {
      throw new ApiError(400, "VALIDATION_ERROR", "email, password, and fullName are required");
    }
    if (input.password.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "password must be at least 8 characters");
    }
    if (role === Role.ADMIN || isPrivilegedRole(role) || !isPublicRegisterRole(role)) {
      throw new ApiError(400, "VALIDATION_ERROR", "role is not allowed for public registration");
    }

    const crbRegistrationNumber = typeof input.crbRegistrationNumber === "string"
      ? input.crbRegistrationNumber.trim().toUpperCase()
      : "";
    if (input.crbRegistrationNumber !== undefined &&
      (role !== Role.CONTRACTOR || !isValidCrbReference(crbRegistrationNumber))) {
      throw new ApiError(400, "VALIDATION_ERROR", "CRB registration number is invalid");
    }
    if (crbRegistrationNumber) {
      const existingContractor = await prisma.contractor.findFirst({
        where: { crbRegistrationNumber: { equals: crbRegistrationNumber, mode: "insensitive" } },
        select: { id: true },
      });
      if (existingContractor) {
        throw new ApiError(409, "CONFLICT", "CRB registration number is already registered");
      }
    }

    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new ApiError(409, "CONFLICT", "email is already registered");
    }

    const passwordHash = await hashPassword(input.password);
    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: email.toLowerCase(),
          passwordHash,
          fullName,
          role: role as Role,
          updatedAt: new Date(),
        },
      });
      if (role === Role.CONTRACTOR) {
        await tx.contractor.create({
          data: {
            userId: created.id,
            legalName: fullName,
            crbRegistrationNumber: crbRegistrationNumber || null,
            updatedAt: new Date(),
          },
        });
      }
      return created;
    });

    const publicUser = toPublicUser(user);
    return {
      token: signAccessToken({
        sub: publicUser.id,
        email: publicUser.email,
        role: publicUser.role,
      }),
      user: publicUser,
    };
  },

  async login(input: { email: string; password: string }, req?: Request): Promise<{
    token: string;
    refreshToken: string;
    user: PublicUser;
    csrfToken: string;
  }> {
    const email = input.email.trim();
    const accountIdentifier = email.toLowerCase();

    const user = await userRepository.findByEmail(email);
    const matches = await verifyPasswordOrDummy(user?.passwordHash, input.password);
    if (!user || !matches) {
      if (req) {
        recordFailedLoginAttempt(req, accountIdentifier);
      }
      throw new ApiError(401, "UNAUTHENTICATED", "invalid email or password");
    }

    if (req) {
      clearFailedLoginAttempts(req, accountIdentifier);
    }

    const publicUser = toPublicUser(user);
    const accessToken = signAccessToken({
      sub: publicUser.id,
      email: publicUser.email,
      role: publicUser.role,
    });

    const refreshToken = generateRefreshToken();
    const csrfToken = cryptoRandomToken();
    const familyId = cryptoRandomToken();
    const tokenHash = hashRefreshToken(refreshToken);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_MAX_AGE_MS);

    await prisma.refreshToken.create({
      data: {
        userId: publicUser.id,
        tokenHash,
        familyId,
        expiresAt,
      },
    });

    return {
      token: accessToken,
      refreshToken,
      user: publicUser,
      csrfToken,
    };
  },

  async refresh(refreshTokenValue: string): Promise<{
    token: string;
    refreshToken: string;
    csrfToken: string;
  }> {
    const tokenHash = hashRefreshToken(refreshTokenValue);
    const stored = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (!stored || stored.revokedAt !== null) {
      throw new ApiError(401, "UNAUTHENTICATED", "invalid or revoked refresh token");
    }

    if (stored.expiresAt < new Date()) {
      await prisma.refreshToken.update({
        where: { id: stored.id },
        data: { revokedAt: new Date() },
      });
      throw new ApiError(401, "UNAUTHENTICATED", "refresh token expired");
    }

    // Reuse detection: if the token was already rotated (replacedBy set),
    // revoke the entire family.
    if (stored.replacedBy !== null) {
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId },
        data: { revokedAt: new Date() },
      });
      throw new ApiError(401, "UNAUTHENTICATED", "refresh token family compromised");
    }

    const user = await userRepository.findById(stored.userId);
    if (!user) {
      throw new ApiError(401, "UNAUTHENTICATED", "user not found");
    }

    const publicUser = toPublicUser(user);

    // Rotate: atomically revoke the old token and issue a new one in the SAME family.
    // The updateMany where clause includes replacedBy: null so only the first
    // concurrent writer succeeds; the second gets count=0 and is treated as reuse.
    const newRefreshToken = generateRefreshToken();
    const newCsrfToken = cryptoRandomToken();
    const newTokenHash = hashRefreshToken(newRefreshToken);
    const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_MAX_AGE_MS);

    const updated = await prisma.refreshToken.updateMany({
      where: { id: stored.id, replacedBy: null, revokedAt: null },
      data: { replacedBy: newTokenHash },
    });

    if (updated.count === 0) {
      // Another request already rotated this token. Revoke the family.
      await prisma.refreshToken.updateMany({
        where: { familyId: stored.familyId },
        data: { revokedAt: new Date() },
      });
      throw new ApiError(401, "UNAUTHENTICATED", "refresh token family compromised");
    }

    await prisma.refreshToken.create({
      data: {
        userId: publicUser.id,
        tokenHash: newTokenHash,
        familyId: stored.familyId,
        expiresAt: newExpiresAt,
      },
    });

    const accessToken = signAccessToken({
      sub: publicUser.id,
      email: publicUser.email,
      role: publicUser.role,
    });

    return {
      token: accessToken,
      refreshToken: newRefreshToken,
      csrfToken: newCsrfToken,
    };
  },

  async logout(refreshTokenValue?: string): Promise<void> {
    if (refreshTokenValue) {
      const tokenHash = hashRefreshToken(refreshTokenValue);
      const token = await prisma.refreshToken.findUnique({
        where: { tokenHash },
      });
      if (token) {
        // Revoke the entire family on logout.
        await prisma.refreshToken.updateMany({
          where: { familyId: token.familyId },
          data: { revokedAt: new Date() },
        });
      }
    }
  },

  async me(userId: string): Promise<PublicUser> {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new ApiError(401, "UNAUTHORIZED", "user not found");
    }
    return toPublicUser(user);
  },

  async provisionPrivilegedUser(input: {
    actor: PublicUser;
    email: string;
    password: string;
    fullName: string;
    role: string;
  }): Promise<PublicUser> {
    if (input.actor.role !== Role.ADMIN) {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }
    const email = input.email.trim();
    const fullName = input.fullName.trim();
    const role = String(input.role ?? "").trim() as Role;
    if (!email || !input.password || !fullName) {
      throw new ApiError(400, "VALIDATION_ERROR", "email, password, and fullName are required");
    }
    if (input.password.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "password must be at least 8 characters");
    }
    if (!Object.values(Role).includes(role)) {
      throw new ApiError(400, "VALIDATION_ERROR", "role is invalid");
    }
    if (role === Role.CONTRACTOR || role === Role.CLIENT) {
      throw new ApiError(400, "VALIDATION_ERROR", "use public registration for CONTRACTOR and CLIENT");
    }
    if (!(ATTEST_ROLES as readonly string[]).includes(role) && role !== Role.ADMIN) {
      throw new ApiError(400, "VALIDATION_ERROR", "role is not allowed");
    }

    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new ApiError(409, "CONFLICT", "email is already registered");
    }

    const created = await userRepository.create({
      email,
      passwordHash: await hashPassword(input.password),
      fullName,
      role,
    });
    return toPublicUser(created);
  },

  async forgotPassword(email: string): Promise<void> {
    const normalizedEmail = email.trim().toLowerCase();
    recordPasswordResetRequest(normalizedEmail);

    const user = await userRepository.findByEmail(normalizedEmail);
    if (!user) {
      return;
    }

    const resetToken = cryptoRandomToken();
    const tokenHash = crypto.createHash("sha256").update(resetToken).digest("hex");
    const expiresAt = new Date(Date.now() + PASSWORD_RESET_TOKEN_EXPIRY_MS);

    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt,
      },
    });

    const frontendUrl = process.env.FRONTEND_URL ?? "http://localhost:5173";
    const resetUrl = `${frontendUrl}/reset-password/${encodeURIComponent(resetToken)}`;

    await sendNotificationEmail(
      {
        ...emailTemplates.passwordResetRequest({
          recipientName: user.fullName,
          resetUrl,
          expiresAt: new Date(expiresAt).toLocaleString(),
        }),
        to: normalizedEmail,
      }
    );
  },

  async resetPassword(token: string, newPassword: string): Promise<void> {
    if (!token || newPassword.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "invalid token or password too short");
    }

    const tokenHash = crypto.createHash("sha256").update(token).digest("hex");
    const stored = await prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!stored) {
      throw new ApiError(400, "INVALID_TOKEN", "invalid or expired reset token");
    }

    if (stored.usedAt !== null) {
      throw new ApiError(400, "TOKEN_USED", "reset token has already been used");
    }

    if (stored.expiresAt < new Date()) {
      throw new ApiError(400, "TOKEN_EXPIRED", "reset token has expired");
    }

    const user = await userRepository.findById(stored.userId);
    if (!user) {
      throw new ApiError(404, "NOT_FOUND", "user not found");
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(newPassword), updatedAt: new Date() },
      });
      await tx.passwordResetToken.update({
        where: { id: stored.id },
        data: { usedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });

    await sendNotificationEmail(
      {
        ...emailTemplates.passwordResetConfirmed({
          recipientName: user.fullName,
        }),
        to: user.email,
      }
    );
  },

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    if (newPassword.length < 8) {
      throw new ApiError(400, "VALIDATION_ERROR", "password must be at least 8 characters");
    }

    const user = await userRepository.findById(userId);
    if (!user) {
      throw new ApiError(404, "NOT_FOUND", "user not found");
    }

    const matches = await verifyPasswordOrDummy(user.passwordHash, currentPassword);
    if (!matches) {
      throw new ApiError(401, "UNAUTHENTICATED", "current password is incorrect");
    }

    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: { passwordHash: await hashPassword(newPassword), updatedAt: new Date() },
      });
      await tx.refreshToken.updateMany({
        where: { userId: user.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  },
};
