import { describe, it, expect } from "vitest";
import { programmeAuthorizationPolicy } from "../src/services/programme/programme.authorization";

describe("programme authorization", () => {
  const ctx = { projectId: "p1", assignedContractorId: "c1", homeownerId: "h1", programmeStatus: "DRAFT" as const };
  it("assigned contractor manages draft", () => {
    expect(programmeAuthorizationPolicy.canManageDraft({ userId: "u1", role: "CONTRACTOR", contractorId: "c1" }, ctx)).toBe(true);
  });
  it("unassigned contractor denied", () => {
    expect(programmeAuthorizationPolicy.canManageDraft({ userId: "u2", role: "CONTRACTOR", contractorId: "c2" }, ctx)).toBe(false);
  });
  it("homeowner reads", () => {
    expect(programmeAuthorizationPolicy.canRead({ userId: "h1", role: "HOMEOWNER" }, ctx)).toBe(true);
  });
  it("homeowner cannot edit activities", () => {
    expect(programmeAuthorizationPolicy.canEditActivities({ userId: "h1", role: "HOMEOWNER" }, ctx)).toBe(false);
  });
  it("admin can approve submitted", () => {
    const c2 = { ...ctx, programmeStatus: "SUBMITTED" as const };
    expect(programmeAuthorizationPolicy.canApproveReject({ userId: "a1", role: "ADMIN" }, c2)).toBe(true);
  });
  it("approved immutable", () => {
    expect(programmeAuthorizationPolicy.approvedImmutable({ ...ctx, programmeStatus: "APPROVED" })).toBe(true);
  });
});
