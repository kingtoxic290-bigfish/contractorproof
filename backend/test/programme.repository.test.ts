import { describe, it, expect } from "vitest";
import { programmeAuthorizationPolicy } from "../src/services/programme/programme.authorization";

describe("programme repository service smoke", () => {
  it("authorization policy present", () => {
    expect(typeof programmeAuthorizationPolicy.canManageDraft).toBe("function");
  });
});
