import { describe, expect, it, beforeEach, vi } from "vitest";
import request from "supertest";

const envMock = vi.hoisted(() => ({
  nodeEnv: "test",
  frontendUrl: "http://localhost:5173",
}));

vi.mock("../src/config/env", () => ({
  env: envMock,
}));

vi.mock("../src/config/cors", () => ({
  allowedFrontendOrigins: vi.fn(() => ["*"]),
}));

import { app } from "../src/app";

describe("D-03: security headers", () => {
  beforeEach(() => {
    envMock.nodeEnv = "test";
  });

  it("includes CSP header", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["content-security-policy"]).toBeDefined();
    expect(String(res.headers["content-security-policy"])).toContain("default-src 'self'");
    expect(String(res.headers["content-security-policy"])).toContain("frame-ancestors 'none'");
  });

  it("includes X-Content-Type-Options: nosniff", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
  });

  it("includes Referrer-Policy", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  });

  it("includes X-Frame-Options: DENY", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["x-frame-options"]).toBe("DENY");
  });

  it("includes Permissions-Policy", async () => {
    const res = await request(app).get("/health");
    expect(res.headers["permissions-policy"]).toBeDefined();
    expect(String(res.headers["permissions-policy"])).toContain("camera=()");
    expect(String(res.headers["permissions-policy"])).toContain("microphone=()");
  });

  it("does not include HSTS in non-production environments", async () => {
    envMock.nodeEnv = "development";
    const res = await request(app).get("/health");
    expect(res.headers["strict-transport-security"]).toBeUndefined();
  });

  it("does not include HSTS in production over non-HTTPS", async () => {
    envMock.nodeEnv = "production";
    const res = await request(app).get("/health");
    expect(res.headers["strict-transport-security"]).toBeUndefined();
  });

  it("includes CSP with unsafe-eval only in development", async () => {
    envMock.nodeEnv = "development";
    const res = await request(app).get("/health");
    const csp = String(res.headers["content-security-policy"]);
    expect(csp).toContain("'unsafe-eval'");
  });

  it("includes CSP without unsafe-eval or unsafe-inline in production", async () => {
    envMock.nodeEnv = "production";
    const res = await request(app).get("/health");
    const csp = String(res.headers["content-security-policy"]);
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("'unsafe-inline'");
  });

  it("permits Google Fonts stylesheet domain in production (required by frontend)", async () => {
    envMock.nodeEnv = "production";
    const res = await request(app).get("/health");
    const csp = String(res.headers["content-security-policy"]);
    expect(csp).toContain("style-src 'self' https://fonts.googleapis.com");
  });

  it("permits Google Fonts font file domain in production (required by frontend)", async () => {
    envMock.nodeEnv = "production";
    const res = await request(app).get("/health");
    const csp = String(res.headers["content-security-policy"]);
    expect(csp).toContain("font-src 'self' https://fonts.gstatic.com");
  });
});
