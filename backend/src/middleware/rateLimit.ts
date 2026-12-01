import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../http/errors";

const LOGIN_WINDOW_MS = Number(process.env.LOGIN_RATE_LIMIT_WINDOW_MS ?? 15 * 60_000);
const LOGIN_MAX_ATTEMPTS = Number(process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS ?? 5);

type Bucket = { count: number; resetAt: number };
const loginIpBuckets = new Map<string, Bucket>();
const loginAccountBuckets = new Map<string, Bucket>();

function prune(buckets: Map<string, Bucket>, now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

setInterval(() => {
  const now = Date.now();
  prune(loginIpBuckets, now);
  prune(loginAccountBuckets, now);
}, LOGIN_WINDOW_MS).unref();

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function normalizeAccountIdentifier(input: unknown): string {
  if (typeof input !== "string") return "unknown";
  return input.trim().toLowerCase() || "unknown";
}

/**
 * Checks both per-IP and per-account buckets. A request is blocked if EITHER
 * bucket is at capacity. This prevents an attacker from bypassing limits by
 * rotating IP addresses (account bucket still applies) or by using different
 * email addresses (IP bucket still applies).
 */
export function loginRateLimit(req: Request, res: Response, next: NextFunction): void {
  const accountIdentifier = normalizeAccountIdentifier(req.body?.email);
  const ipKey = `login:ip:${clientIp(req)}`;
  const accountKey = `login:acct:${accountIdentifier}`;
  const now = Date.now();

  const ipBucket = getOrCreateBucket(loginIpBuckets, ipKey, now);
  const accountBucket = getOrCreateBucket(loginAccountBuckets, accountKey, now);

  if (ipBucket.count >= LOGIN_MAX_ATTEMPTS || accountBucket.count >= LOGIN_MAX_ATTEMPTS) {
    const resetAt = Math.min(ipBucket.resetAt, accountBucket.resetAt);
    const retryAfterSeconds = Math.ceil((resetAt - now) / 1000);
    res.set("Retry-After", String(Math.max(retryAfterSeconds, 1)));
    next(new ApiError(429, "RATE_LIMITED", "too many login attempts; try again later"));
    return;
  }
  next();
}

export function recordFailedLoginAttempt(req: Request, accountIdentifier: string): void {
  const now = Date.now();
  const ipKey = `login:ip:${clientIp(req)}`;
  const accountKey = `login:acct:${accountIdentifier}`;
  getOrCreateBucket(loginIpBuckets, ipKey, now).count += 1;
  getOrCreateBucket(loginAccountBuckets, accountKey, now).count += 1;
}

export function clearFailedLoginAttempts(req: Request, accountIdentifier: string): void {
  loginIpBuckets.delete(`login:ip:${clientIp(req)}`);
  loginAccountBuckets.delete(`login:acct:${accountIdentifier}`);
}

export function resetLoginRateLimit(): void {
  loginIpBuckets.clear();
  loginAccountBuckets.clear();
}

function getOrCreateBucket(
  buckets: Map<string, Bucket>,
  key: string,
  now: number,
): Bucket {
  let bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + LOGIN_WINDOW_MS };
    buckets.set(key, bucket);
  }
  return bucket;
}
