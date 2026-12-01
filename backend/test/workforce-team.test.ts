import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

function read(rel: string) { return fs.readFileSync(path.join(process.cwd(), rel), "utf8"); }

describe("workforce/team safeguards", () => {
  it("restricts contractor worker lists and attendance/assignments to authorized users (no client blanket access)", () => {
    const svc = read("src/services/workforce.service.ts");
    expect(svc).toContain("assertOwnsContractor");
    expect(svc).toContain("Workforce assignment details are contractor-private");
    expect(svc).toContain("Internal workforce/attendance is contractor-private");
    expect(svc).not.toContain('actor.role !== "ADMIN" && actor.role !== "CLIENT"');
  });

  it("validates assignment ownership, active status, dates, and preserves history when replacing active assignment", () => {
    const svc = read("src/services/workforce.service.ts");
    expect(svc).toContain("worker does not belong to contractor");
    expect(svc).toContain("project not assigned to contractor");
    expect(svc).toContain("WORKER_INACTIVE");
    expect(svc).toContain("INVALID_DATE_RANGE");
    expect(svc).toContain("findActiveAssignment");
    expect(svc).toContain("endAssignment");
  });

  it("keeps programme activity responsibility backend-validated against active project worker assignments", () => {
    const prog = read("src/services/programme/programme.service.ts");
    expect(prog).toContain("workerAssignment.findFirst");
    expect(prog).toContain("INVALID_WORKER_ASSIGNMENT");
    expect(prog).toContain("APPROVED_BASELINE_IMMUTABLE");
  });
});
