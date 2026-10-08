import { describe, expect, it } from "vitest";
import { allowedFrontendOrigins } from "../src/config/cors";

describe("allowedFrontendOrigins", () => {
  it("allows the configured URL and local Vite ports in development", () => {
    expect(allowedFrontendOrigins("development", "http://localhost:5173")).toEqual([
      "http://localhost:5173",
      "http://localhost:5174",
    ]);
  });

  it("keeps production restricted to the configured frontend URL", () => {
    expect(allowedFrontendOrigins("production", "https://app.example.com")).toBe(
      "https://app.example.com",
    );
  });
});