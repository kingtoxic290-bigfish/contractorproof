import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../http/errors";

const WINDOW_MS = Number(process.env.PUBLIC_VERIFY_RATE_LIMIT_WINDOW_MS ?? 60_000);
const MAX_REQUESTS = Number(process.env.PUBLIC_VERIFY_RATE_LIMIT_MAX ?? 10);

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();

setInterval(() => {
  const now = Date.now();
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}, WINDOW_MS).unref();

export function publicVerifyRateLimit(req: Request, _res: Response, next: NextFunction): void {
  const key = req.ip || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(key, bucket);
  }
  if (bucket.count >= MAX_REQUESTS) {
    next(new ApiError(429, "RATE_LIMITED", "too many verification requests; try again later"));
    return;
  }
  bucket.count += 1;
  next();
}

export function resetPublicVerifyRateLimit(): void { buckets.clear(); }
