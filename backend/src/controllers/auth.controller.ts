import type { Request, Response, NextFunction } from "express";
import { authService } from "../services/auth.service";
import { HttpError } from "../middleware/errorHandler";
import { auditService } from "../services/audit.service";
import { env } from "../config/env";

const REFRESH_TOKEN_COOKIE = "refreshToken";
const CSRF_TOKEN_COOKIE = "csrfToken";

function getCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  const match = header.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? match[1] : undefined;
}

function setSessionCookies(res: Response, refreshToken: string, csrfToken: string): void {
  res.cookie(REFRESH_TOKEN_COOKIE, refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.nodeEnv === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
  res.cookie(CSRF_TOKEN_COOKIE, csrfToken, {
    httpOnly: false,
    sameSite: "strict",
    secure: env.nodeEnv === "production",
    path: "/",
    maxAge: 30 * 24 * 60 * 60 * 1000,
  });
}

function clearSessionCookies(res: Response): void {
  res.clearCookie(REFRESH_TOKEN_COOKIE, { path: "/" });
  res.clearCookie(CSRF_TOKEN_COOKIE, { path: "/" });
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await authService.register(req.body ?? {});
    await auditService.record({
      userId: result.user.id,
      action: "USER_REGISTERED",
      entityType: "User",
      entityId: result.user.id,
      metadata: { role: result.user.role },
    });
    res.status(201).json(result);
  } catch (error) {
    next(error);
  }
}

export async function login(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await authService.login(req.body ?? {}, req);
    await auditService.record({
      userId: result.user.id,
      action: "USER_LOGIN",
      entityType: "User",
      entityId: result.user.id,
    });
    setSessionCookies(res, result.refreshToken, result.csrfToken);
    res.json({ token: result.token, user: result.user, csrfToken: result.csrfToken });
  } catch (error) {
    next(error);
  }
}

export async function refresh(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const refreshToken = getCookie(req, REFRESH_TOKEN_COOKIE);
    if (!refreshToken) {
      throw new HttpError(401, "missing refresh token");
    }

    const csrfToken = req.headers["x-csrf-token"];
    if (!csrfToken || typeof csrfToken !== "string") {
      throw new HttpError(403, "missing CSRF token");
    }

    const result = await authService.refresh(refreshToken);
    setSessionCookies(res, result.refreshToken, result.csrfToken);
    res.json({ token: result.token, csrfToken: result.csrfToken });
  } catch (error) {
    next(error);
  }
}

export async function logout(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const refreshToken = getCookie(req, REFRESH_TOKEN_COOKIE);
    await authService.logout(refreshToken);
    clearSessionCookies(res);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function me(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new HttpError(401, "unauthenticated");
    }
    const user = await authService.me(req.user.id);
    res.json({ user });
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { email } = req.body ?? {};
    if (!email || typeof email !== "string") {
      throw new HttpError(400, "email is required");
    }
    await authService.forgotPassword(email);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const { token, password } = req.body ?? {};
    if (!token || typeof token !== "string" || !password || typeof password !== "string") {
      throw new HttpError(400, "token and password are required");
    }
    await authService.resetPassword(token, password);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}

export async function changePassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.user) {
      throw new HttpError(401, "unauthenticated");
    }
    const { currentPassword, newPassword } = req.body ?? {};
    if (!currentPassword || typeof currentPassword !== "string" || !newPassword || typeof newPassword !== "string") {
      throw new HttpError(400, "currentPassword and newPassword are required");
    }
    await authService.changePassword(req.user.id, currentPassword, newPassword);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
}
