import { describe, it, expect, vi } from "vitest";

vi.mock("../src/services/scanner/ClamavScanner", () => ({
  ClamavScanner: class {
    async isAvailable() { return true; }
    async scan() { return { scanned: true, infected: true, threat: "Eicar", scanner: "clamav" }; }
  },
}));

import { scanOrReject } from "../src/services/scanner";

describe("infected", () => {
  it("infected result still rejected", async () => {
    const d = await scanOrReject(Buffer.from("x"), "a.txt");
    expect(d.infected).toBe(true);
  });
});
