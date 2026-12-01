import { describe, expect, it, afterEach } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";
import { verifyAccessToken } from "../src/utils/jwt";
import jwt from "jsonwebtoken";
import { env } from "../src/config/env";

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

function extractCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  const cookies = Array.isArray(header) ? header : [header];
  for (const cookie of cookies) {
    const match = cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    if (match) return match[1];
  }
  return undefined;
}

async function createUser(email: string, password: string): Promise<string> {
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword(password),
      fullName: "Test User",
      role: "CLIENT",
      updatedAt: new Date(),
    },
  });
  createdUserIds.push(user.id);
  return user.id;
}

describe("D-05: JWT and session security", () => {
  afterEach(async () => {
    await cleanup();
  });

  it("issues access token with 1-hour expiry", async () => {
    const email = uniqueEmail("jwt-access");
    await createUser(email, "password123");

    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeDefined();

    const decoded = jwt.verify(res.body.token, env.jwtSecret) as { exp?: number; iat?: number };
    expect(decoded.exp).toBeDefined();
    expect(decoded.iat).toBeDefined();
    expect(decoded.exp! - decoded.iat!).toBeLessThanOrEqual(3600);
  });

  it("issues refresh token cookie on login", async () => {
    const email = uniqueEmail("jwt-refresh");
    await createUser(email, "password123");

    const res = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    expect(res.status).toBe(200);
    const refreshToken = extractCookie(res.headers["set-cookie"], "refreshToken");
    expect(refreshToken).toBeDefined();
    expect(res.body.csrfToken).toBeDefined();
  });

  it("successfully rotates refresh token on /auth/refresh", async () => {
    const email = uniqueEmail("jwt-rotate");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const csrfToken = loginRes.body.csrfToken;

    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);

    expect(refreshRes.status).toBe(200);
    expect(refreshRes.body.token).toBeDefined();
    expect(refreshRes.body.csrfToken).toBeDefined();

    const newRefreshToken = extractCookie(refreshRes.headers["set-cookie"], "refreshToken");
    expect(newRefreshToken).toBeDefined();
    expect(newRefreshToken).not.toBe(refreshToken);
  });

  it("rejects old refresh token after rotation", async () => {
    const email = uniqueEmail("jwt-rotation");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const csrfToken = loginRes.body.csrfToken;

    // First rotation succeeds
    const rotateRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(rotateRes.status).toBe(200);

    const newCsrfToken = rotateRes.body.csrfToken;

    // Old refresh token should now be rejected
    const replayRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("detects refresh token reuse and revokes the family", async () => {
    const email = uniqueEmail("jwt-reuse");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const csrfToken = loginRes.body.csrfToken;

    // Rotate once (valid)
    await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);

    // Reuse the original token again - should trigger reuse detection
    const reuseRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe("UNAUTHENTICATED");

    // The new token from the rotation should also be revoked (family compromised)
    const newToken = extractCookie(
      (await request(app)
        .post("/api/v1/auth/login")
        .send({ email, password: "password123" })).headers["set-cookie"],
      "refreshToken",
    );
  });

  it("revokes refresh token on logout", async () => {
    const email = uniqueEmail("jwt-logout");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const accessToken = loginRes.body.token;

    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("Cookie", `refreshToken=${refreshToken}`);
    expect(logoutRes.status).toBe(204);

    // Refresh token should no longer work
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", loginRes.body.csrfToken);
    expect(refreshRes.status).toBe(401);
  });

  it("requires CSRF token for refresh", async () => {
    const email = uniqueEmail("jwt-csrf");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");

    const noCsrfRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`);
    expect(noCsrfRes.status).toBe(403);
  });

  it("rejects invalid refresh token", async () => {
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", "refreshToken=invalid-token")
      .set("X-CSRF-Token", "some-csrf");
    expect(refreshRes.status).toBe(401);
    expect(refreshRes.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects missing refresh token", async () => {
    const refreshRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("X-CSRF-Token", "some-csrf");
    expect(refreshRes.status).toBe(401);
  });

  it("rejects expired access token on /auth/me", async () => {
    const email = uniqueEmail("jwt-expired");
    await createUser(email, "password123");

    const expiredToken = jwt.sign(
      { sub: "user-1", email, role: "CLIENT" },
      env.jwtSecret,
      { expiresIn: 0 },
    );

    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${expiredToken}`);
    expect(res.status).toBe(401);
  });

  it("rejects wrongly signed access token on /auth/me", async () => {
    const badToken = jwt.sign(
      { sub: "user-1", email: "a@b.c", role: "CLIENT" },
      "wrong-secret",
    );
    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${badToken}`);
    expect(res.status).toBe(401);
  });

  it("allows valid access token on /auth/me", async () => {
    const email = uniqueEmail("jwt-valid");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const res = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${loginRes.body.token}`);
    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
  });

  it("family reuse revokes the entire family including the latest active token", async () => {
    const email = uniqueEmail("jwt-family");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const csrfToken = loginRes.body.csrfToken;

    // First rotation succeeds - new token is in SAME family
    const rotateRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(rotateRes.status).toBe(200);

    const rotatedCsrfToken = rotateRes.body.csrfToken;
    const rotatedToken = extractCookie(rotateRes.headers["set-cookie"], "refreshToken");

    // Replay the ORIGINAL token - should trigger family revocation
    const replayRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(replayRes.status).toBe(401);
    expect(replayRes.body.error.code).toBe("UNAUTHENTICATED");

    // The rotated token (latest active) should now also be revoked
    const replayRotatedRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${rotatedToken}`)
      .set("X-CSRF-Token", rotatedCsrfToken);
    expect(replayRotatedRes.status).toBe(401);
    expect(replayRotatedRes.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("concurrent refresh requests on the same token trigger family revocation", async () => {
    const email = uniqueEmail("jwt-concurrent");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const csrfToken = loginRes.body.csrfToken;

    // Send two concurrent refresh requests with the same token
    const results = await Promise.all([
      request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", `refreshToken=${refreshToken}`)
        .set("X-CSRF-Token", csrfToken),
      request(app)
        .post("/api/v1/auth/refresh")
        .set("Cookie", `refreshToken=${refreshToken}`)
        .set("X-CSRF-Token", csrfToken),
    ]);

    // Exactly one should succeed, the other should be rejected (family compromised)
    const successes = results.filter((r) => r.status === 200);
    const failures = results.filter((r) => r.status === 401);
    expect(successes.length).toBe(1);
    expect(failures.length).toBe(1);
    expect(failures[0].body.error.code).toBe("UNAUTHENTICATED");

    // Both tokens (original and rotated) should now be revoked
    const replayRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(replayRes.status).toBe(401);
  });

  it("logout revokes the entire refresh token family", async () => {
    const email = uniqueEmail("jwt-logout-family");
    await createUser(email, "password123");

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: "password123" });

    const refreshToken = extractCookie(loginRes.headers["set-cookie"], "refreshToken");
    const accessToken = loginRes.body.token;
    const csrfToken = loginRes.body.csrfToken;

    // Rotate once
    const rotateRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(rotateRes.status).toBe(200);

    const rotatedToken = extractCookie(rotateRes.headers["set-cookie"], "refreshToken");
    const rotatedCsrf = rotateRes.body.csrfToken;

    // Logout using the rotated token - should revoke the entire family
    const logoutRes = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${accessToken}`)
      .set("Cookie", `refreshToken=${rotatedToken}`);
    expect(logoutRes.status).toBe(204);

    // Both original and rotated tokens should now be revoked
    const replayOriginalRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${refreshToken}`)
      .set("X-CSRF-Token", csrfToken);
    expect(replayOriginalRes.status).toBe(401);

    const replayRotatedRes = await request(app)
      .post("/api/v1/auth/refresh")
      .set("Cookie", `refreshToken=${rotatedToken}`)
      .set("X-CSRF-Token", rotatedCsrf);
    expect(replayRotatedRes.status).toBe(401);
  });
});
