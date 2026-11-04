import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, seedProjectWithPolicy, cleanupQaUsers } from "./qa/fixtures";
import { signAccessToken } from "../src/utils/jwt";

describe("payment api authorization", () => {
  afterEach(cleanupQaUsers);

  it("requires authentication", async () => {
    const res = await request(app).get("/api/v1/payments/project/00000000-0000-0000-0000-000000000000");
    expect(res.status).toBe(401);
  });
});
