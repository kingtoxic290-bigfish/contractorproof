import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";
import {
  loginRateLimit,
  recordFailedLoginAttempt,
  clearFailedLoginAttempts,
  resetLoginRateLimit,
} from "../src/middleware/rateLimit";
import type { Request, Response, NextFunction } from "express";

const createdUserIds: string[] = [];

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

async function cleanup(): Promise<void> {
  const ids = [...createdUserIds];
  createdUserIds.length = 0;
  if (ids.length === 0) return;
  await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
  await prisma.contractor.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
}

function makeMockReq(ip: string, email?: string): Request {
  return {
    ip,
    socket: { remoteAddress: ip },
    body: email ? { email } : {},
  } as unknown as Request;
}

function makeMockRes(): Response {
  const headers: Record<string, string> = {};
  return {
    set(name: string, value: string) {
      headers[name] = value;
      return this as unknown as Response;
    },
    get(name: string) {
      return headers[name];
    },
  } as unknown as Response;
}

function expectRateLimited(next: NextFunction, res: Response): void {
  expect(next).toHaveBeenCalledTimes(1);
  const error = next.mock.calls[0][0];
  expect(error.statusCode).toBe(429);
  expect(error.code).toBe("RATE_LIMITED");
  expect(res.get("Retry-After")).toBeDefined();
  const retryAfter = parseInt(res.get("Retry-After") ?? "0");
  expect(retryAfter).toBeGreaterThan(0);
}

function expectNotRateLimited(next: NextFunction, res: Response): void {
  expect(next).toHaveBeenCalledTimes(1);
  const error = next.mock.calls[0][0];
  expect(error).toBeUndefined();
  expect(res.get("Retry-After")).toBeUndefined();
}

describe("D-01: login rate limiting", () => {
  beforeEach(async () => {
    resetLoginRateLimit();
  });

  afterEach(cleanup);

  it("allows a normal login attempt without rate limiting", async () => {
    const req = makeMockReq("10.0.0.1", "user@example.com");
    const res = makeMockRes();
    const next = vi.fn();

    loginRateLimit(req, res, next);
    expectNotRateLimited(next, res);
  });

  it("returns 429 after 5 failed attempts for the same IP+account", async () => {
    const email = uniqueEmail("rate-limit");
    const req = makeMockReq("10.0.0.2", email);
    const res = makeMockRes();
    const next = vi.fn();

    for (let i = 0; i < 4; i++) {
      recordFailedLoginAttempt(req, email.toLowerCase());
      const iterNext = vi.fn();
      const iterRes = makeMockRes();
      loginRateLimit(req, iterRes, iterNext);
      expectNotRateLimited(iterNext, iterRes);
    }

    recordFailedLoginAttempt(req, email.toLowerCase());
    loginRateLimit(req, res, next);
    expectRateLimited(next, res);
  });

  it("blocks same account from different IP (account bucket prevents bypass)", async () => {
    const email = uniqueEmail("rate-acct-block");
    const reqA = makeMockReq("10.0.0.3", email);
    const reqB = makeMockReq("10.0.0.4", email);
    const resA = makeMockRes();
    const resB = makeMockRes();
    const nextA = vi.fn();
    const nextB = vi.fn();

    for (let i = 0; i < 5; i++) {
      recordFailedLoginAttempt(reqA, email.toLowerCase());
    }

    loginRateLimit(reqA, resA, nextA);
    expect(nextA.mock.calls[0][0].statusCode).toBe(429);

    // Different IP, same account - still blocked by account bucket
    loginRateLimit(reqB, resB, nextB);
    expect(nextB.mock.calls[0][0].statusCode).toBe(429);
  });

  it("blocks same IP from different account (IP bucket prevents bypass)", async () => {
    const emailA = uniqueEmail("rate-ip-a");
    const emailB = uniqueEmail("rate-ip-b");
    const reqA = makeMockReq("10.0.0.5", emailA);
    const reqB = makeMockReq("10.0.0.5", emailB);
    const resA = makeMockRes();
    const resB = makeMockRes();
    const nextA = vi.fn();
    const nextB = vi.fn();

    for (let i = 0; i < 5; i++) {
      recordFailedLoginAttempt(reqA, emailA.toLowerCase());
    }

    loginRateLimit(reqA, resA, nextA);
    expect(nextA.mock.calls[0][0].statusCode).toBe(429);

    // Same IP, different account - still blocked by IP bucket
    loginRateLimit(reqB, resB, nextB);
    expect(nextB.mock.calls[0][0].statusCode).toBe(429);
  });

  it("clears failed attempts on successful login", async () => {
    const email = uniqueEmail("rate-clear");
    const req = makeMockReq("10.0.0.6", email);
    const res = makeMockRes();
    const next = vi.fn();

    for (let i = 0; i < 5; i++) {
      recordFailedLoginAttempt(req, email.toLowerCase());
    }

    loginRateLimit(req, res, next);
    expectRateLimited(next, res);

    clearFailedLoginAttempts(req, email.toLowerCase());
    const next2 = vi.fn();
    const res2 = makeMockRes();
    loginRateLimit(req, res2, next2);
    expectNotRateLimited(next2, res2);
  });

  it("returns the same error for unknown and known accounts (enumeration resistance)", async () => {
    const email = uniqueEmail("rate-enum");
    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword("password123"),
        fullName: "Enum User",
        role: "CLIENT",
        updatedAt: new Date(),
      },
    });

    const unknownRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: uniqueEmail("missing"), password: "password123" });
    const wrongRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "wrong-password" });

    expect(unknownRes.status).toBe(401);
    expect(wrongRes.status).toBe(401);
    expect(unknownRes.body.error.code).toBe("UNAUTHENTICATED");
    expect(wrongRes.body.error.code).toBe("UNAUTHENTICATED");
    expect(unknownRes.body.error.message).toBe("invalid email or password");
    expect(wrongRes.body.error.message).toBe("invalid email or password");
  });

  it("records failed attempts through the login endpoint and blocks at threshold", async () => {
    const email = uniqueEmail("rate-e2e");
    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword("password123"),
        fullName: "E2E Rate",
        role: "CLIENT",
        updatedAt: new Date(),
      },
    });

    for (let i = 0; i < 5; i++) {
      const res = await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password: "wrong-password" });
      expect(res.status).toBe(401);
    }

    const blocked = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "wrong-password" });
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe("RATE_LIMITED");
    expect(blocked.headers["retry-after"]).toBeDefined();
  });

  it("expires rate limit after the window", async () => {
    vi.useFakeTimers();
    try {
      const email = uniqueEmail("rate-expiry");
      const req = makeMockReq("10.0.0.7", email);
      const res = makeMockRes();
      const next = vi.fn();

      const now = Date.now();
      vi.setSystemTime(now);

      for (let i = 0; i < 5; i++) {
        recordFailedLoginAttempt(req, email.toLowerCase());
      }

      loginRateLimit(req, res, next);
      expectRateLimited(next, res);

      vi.setSystemTime(now + 16 * 60_000);
      const next2 = vi.fn();
      const res2 = makeMockRes();
      loginRateLimit(req, res2, next2);
      expectNotRateLimited(next2, res2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not log passwords or credentials", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const email = uniqueEmail("rate-no-log");
      const req = makeMockReq("10.0.0.8", email);
      const res = makeMockRes();
      const next = vi.fn();

      recordFailedLoginAttempt(req, email.toLowerCase());
      loginRateLimit(req, res, next);

      const consoleOutput = [...logSpy.mock.calls, ...errorSpy.mock.calls].join(" ");
      expect(consoleOutput).not.toContain(email);
      expect(consoleOutput).not.toContain("password");
    } finally {
      logSpy.mockRestore();
      errorSpy.mockRestore();
    }
  });

  it("cannot bypass IP limit by changing account identifier", async () => {
    const ip = "10.0.0.9";
    const emailA = uniqueEmail("rate-bypass-a");
    const emailB = uniqueEmail("rate-bypass-b");

    for (let i = 0; i < 5; i++) {
      const req = makeMockReq(ip, emailA);
      recordFailedLoginAttempt(req, emailA.toLowerCase());
    }

    const reqB = makeMockReq(ip, emailB);
    const resB = makeMockRes();
    const nextB = vi.fn();
    loginRateLimit(reqB, resB, nextB);
    expect(nextB.mock.calls[0][0].statusCode).toBe(429);
  });

  it("cannot bypass account limit by changing IP address", async () => {
    const email = uniqueEmail("rate-bypass-acct");
    const ipA = "10.0.0.10";
    const ipB = "10.0.0.11";

    for (let i = 0; i < 5; i++) {
      const req = makeMockReq(ipA, email);
      recordFailedLoginAttempt(req, email.toLowerCase());
    }

    const reqB = makeMockReq(ipB, email);
    const resB = makeMockRes();
    const nextB = vi.fn();
    loginRateLimit(reqB, resB, nextB);
    expect(nextB.mock.calls[0][0].statusCode).toBe(429);
  });

  it("allows different IP+account combinations independently", async () => {
    const emailA = uniqueEmail("rate-indep-a");
    const emailB = uniqueEmail("rate-indep-b");

    for (let i = 0; i < 5; i++) {
      const req = makeMockReq("10.0.0.12", emailA);
      recordFailedLoginAttempt(req, emailA.toLowerCase());
    }

    const reqB = makeMockReq("10.0.0.13", emailB);
    const resB = makeMockRes();
    const nextB = vi.fn();
    loginRateLimit(reqB, resB, nextB);
    expect(nextB.mock.calls[0][0]).toBeUndefined();
  });
});
