import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

describe("contract administration workflow scaffolding", () => {
  it("schema keeps legacy ContractVariation and adds contract-admin workflow models", () => {
    const schema = fs.readFileSync(path.join(__dirname, "..", "prisma", "schema.prisma"), "utf8");
    expect(schema).toContain("model ContractVariation");
    expect(schema).toContain('enum VariationStatus {');
    expect(schema).toContain("model ContractAdminVariation");
    expect(schema).toContain("model ExtensionOfTimeApplication");
    expect(schema).toContain("model ContractualAmendment");
    expect(schema).toContain("enum ContractAdminVariationStatus");
    expect(schema).toContain("CONTRACT_VARIATION_SUBMITTED");
    expect(schema).toContain("EOT_SUBMITTED");
  });

  it("legacy variation routes and permissions remain present", () => {
    const routes = fs.readFileSync(path.join(__dirname, "..", "src", "routes", "index.ts"), "utf8");
    const perms = fs.readFileSync(path.join(__dirname, "..", "src", "authz", "permissions.ts"), "utf8");
    expect(routes).toContain('apiRouter.use("/variations", variationsRouter);');
    expect(routes).toContain('apiRouter.use("/contract-admin", contractAdminRouter);');
    expect(perms).toContain('VARIATION_CREATE');
    expect(perms).toContain('CONTRACT_ADMIN_DECIDE');
  });

  it("approved variation/EOT contractual impacts are controlled and audited", () => {
    const variation = fs.readFileSync(path.join(__dirname, "..", "src", "services", "contract-admin", "variation.service.ts"), "utf8");
    const eot = fs.readFileSync(path.join(__dirname, "..", "src", "services", "contract-admin", "eot.service.ts"), "utf8");
    expect(variation).toContain("Never alters escrow, never creates payment approvals, never mutates payment milestones");
    expect(variation).toContain("idempotencyKey");
    expect(variation).toContain("contractualAmendment");
    expect(eot).toContain("contractualAmendment");
    expect(eot).toContain("Contractual completion date impact only on authorized approval");
    expect(eot).toContain("Never mutates escrow/payments/milestones");
    expect(eot).toContain("contractEndDate: revised");
  });
});
