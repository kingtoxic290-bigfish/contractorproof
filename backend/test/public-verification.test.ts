import request from "supertest";
import { describe, expect, it } from "vitest";
import { app } from "../src/app";

describe("anonymous public verification removed (B1)", () => {
  it("POST /api/v1/public/verify is unavailable without authentication", async () => {
    const response = await request(app)
      .post("/api/v1/public/verify")
      .field("evidenceVersionId", "11111111-1111-4111-8111-111111111111")
      .attach("file", Buffer.from("bytes"), "proof.txt");
    expect(response.status).toBe(404);
  });

  it("GET /api/v1/public/verify is unavailable without authentication", async () => {
    const response = await request(app).get("/api/v1/public/verify");
    expect(response.status).toBe(404);
  });

  it("no alternate anonymous endpoint exposes evidence verification information", async () => {
    const evidenceFile = await request(app).get(
      "/api/v1/evidence/11111111-1111-4111-8111-111111111111/file",
    );
    expect(evidenceFile.status).toBe(401);

    const evidenceList = await request(app).get("/api/v1/evidence");
    expect(evidenceList.status).toBe(401);
  });

  it("authenticated internal verification still requires authentication", async () => {
    const response = await request(app)
      .post("/api/v1/verification")
      .field("evidenceVersionId", "11111111-1111-4111-8111-111111111111")
      .attach("file", Buffer.from("bytes"), "proof.txt");
    expect(response.status).toBe(401);
  });
});
