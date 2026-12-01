import type { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

const isHttps = (req: Request): boolean =>
  req.secure === true ||
  req.headers["x-forwarded-proto"] === "https" ||
  req.headers["x-forwarded-protocol"] === "https";

function cspHeader(nodeEnv: string, req: Request): string {
  const apiOrigin = env.frontendUrl;
  const isDev = nodeEnv !== "production";

  const directives: string[] = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' https://fonts.googleapis.com",
    "img-src 'self' data:",
    "font-src 'self' https://fonts.gstatic.com",
    "connect-src 'self'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ];

  if (isDev) {
    directives.push("connect-src 'self' ws: http://localhost:5173 http://localhost:4000");
    directives.push("script-src 'self' 'unsafe-eval'");
  }

  return directives.join("; ");
}

function permissionsPolicy(): string {
  return [
    "accelerometer=()",
    "camera=()",
    "geolocation=()",
    "gyroscope=()",
    "microphone=()",
    "payment=()",
    "usb=()",
  ].join(", ");
}

export function securityHeaders(req: Request, res: Response, next: NextFunction): void {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.set("X-Frame-Options", "DENY");
  res.set("Content-Security-Policy", cspHeader(env.nodeEnv, req));
  res.set("Permissions-Policy", permissionsPolicy());

  if (env.nodeEnv === "production" && isHttps(req)) {
    res.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }

  next();
}

export function isSecureContext(req: Request): boolean {
  return env.nodeEnv === "production" && isHttps(req);
}
