import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../src/services/scanner/ClamavScanner", () => ({
  ClamavScanner: class {
    async isAvailable() { return false; }
    async scan() { return { scanned: false, infected: false, scanner: "clamav" }; }
  },
}));

import { scanOrReject } from "../src/services/scanner";

describe("ALLOW_UNSCANNED_UPLOADS", () => {
  beforeEach(() => { delete process.env.ALLOW_UNSCANNED_UPLOADS; process.env.NODE_ENV = "production"; });
  afterEach(() => { delete process.env.ALLOW_UNSCANNED_UPLOADS; });

  it("default rejects when scanner unavailable", async () => {
    const d = await scanOrReject(Buffer.from("x"), "a.txt");
    expect(d.scanned).toBe(false);
    expect(d.skippedReason).not.toBe("unscanned_allowed");
  });

  it("flag allows unscanned", async () => {
    process.env.ALLOW_UNSCANNED_UPLOADS = "true";
    const d = await scanOrReject(Buffer.from("x"), "a.txt");
    expect(d.scanned).toBe(false);
    expect(d.skippedReason).toBe("unscanned_allowed");
  });

});
