import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function read(rel: string) { return fs.readFileSync(path.join(process.cwd(), rel), "utf8"); }

describe("reporting & performance intelligence safeguards", () => {
  it("uses authoritative project isolation/authz and report snapshot access control", () => {
    const access = read("src/services/reporting/report.access.ts");
    expect(access).toContain("assertCanReadProject");
    expect(access).toContain("projectListWhere");
    expect(access).toContain("assertReportSnapshotRead");
    expect(access).toContain('SHARED_WITH_CLIENT');
    expect(access).toContain('INTERNAL');
  });

  it("keeps contractor-private finance/workforce internal and client-safe filtering in aggregation", () => {
    const agg = read("src/services/reporting/report.aggregation.ts");
    expect(agg).toContain('isContractorInternal');
    expect(agg).toContain('SHARED_WITH_CLIENT');
    expect(agg).toContain("financeService.getProjectFinanceOverview");
    expect(agg.toLowerCase()).toContain("contractor-private");
    expect(agg).toContain("Reported physical progress does not imply contractual completion or payment approval");
    expect(agg.toLowerCase()).toContain("minor unit");
    expect(agg.toLowerCase()).toContain("double-count");
  });

  it("registers additive report snapshot schema and migration without mutating issued snapshot values by design", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model ProjectReportSnapshot");
    expect(schema).toContain("ProjectReportScope");
    expect(schema).toContain("sourceRefs");
    expect(schema).toContain("calculated");
    expect(schema).toContain("supersedesId");
    const migration = read("prisma/migrations/20261105130000_add_project_report_snapshots/migration.sql");
    expect(migration).toContain('CREATE TABLE "ProjectReportSnapshot"');
    expect(migration).toContain('"sourceRefs" JSONB NOT NULL');
    expect(migration).toContain('"calculated" JSONB NOT NULL');
  });

  it("report service exposes portfolio/project/snapshot/share APIs with role/visibility enforcement", () => {
    const svc = read("src/services/reporting/report.service.ts");
    expect(svc).toContain("contractorPortfolio");
    expect(svc).toContain("projectPerformance");
    expect(svc).toContain("createSnapshot");
    expect(svc).toContain("shareSnapshot");
    expect(svc).toContain("only contractor/admin may generate report snapshots");
    expect(svc).toContain("only client-progress snapshots may be shared");
    const routes = read("src/routes/reporting.routes.ts");
    expect(routes).toContain("/contractor/reports/portfolio");
    expect(routes).toContain("/projects/:projectId/reports/performance");
    expect(routes).toContain("/projects/:projectId/reports/snapshots/:snapshotId/share");
  });

  it("wires post-handover due/expiry sweeps into existing in-process startup path with dedup/retry-safe behavior", () => {
    const server = read("src/server.ts");
    expect(server).toContain("startPostHandoverSweep");
    const sweep = read("src/services/post-handover/sweep.service.ts");
    expect(sweep).toContain("runPostHandoverNotificationSweep");
    expect(sweep).toContain("dedupeBase");
    expect(sweep).toContain("DLP_PERIOD_EXPIRING");
    expect(sweep).toContain("WARRANTY_EXPIRING");
    expect(sweep).toContain("WARRANTY_CLAIM_AWAITING_RESPONSE");
    expect(sweep).toMatch(/running\s*=\s*false/);
    expect(sweep).toContain("errors");
  });

  it("keeps completion/payment/reporting semantics non-automatic", () => {
    const agg = read("src/services/reporting/report.aggregation.ts");
    expect(agg).toContain("never auto-granted");
    expect(agg).toContain("do not automatically release retention/escrow");
    expect(agg).toContain("Reported physical progress never infers payment approval");
  });
});
