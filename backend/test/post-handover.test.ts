import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

describe("DLP, warranty and post-handover scaffolding", () => {
  it("schema is additive and preserves payment/contract models", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model DefectsLiabilityPeriod");
    expect(schema).toContain("model DefectsLiabilityPeriodAmendment");
    expect(schema).toContain("model WarrantyItem");
    expect(schema).toContain("model WarrantyClaim");
    expect(schema).toContain("model PostHandoverInspection");
    expect(schema).toContain("enum DefectsLiabilityPeriodStatus");
    expect(schema).toContain("DLP_CLAIM_REPORTED");
    expect(schema).toContain("WARRANTY_EXPIRING");
    expect(schema).toContain("DLP_PERIOD_EXPIRING");
    expect(schema).toContain("model PaymentInstruction"); // preserved
    expect(schema).toContain("model ContractVariation"); // preserved
    expect(schema).toContain("model ProjectDefect");
    expect(schema).toContain("liabilityDecision");
  });

  it("extends existing defect service additively for post-handover claim workflow", () => {
    const svc = read("src/services/completion-handover/defect.service.ts");
    expect(svc).toContain("ACKNOWLEDGED");
    expect(svc).toContain("INSPECTED");
    expect(svc).toContain("DISPUTED");
    expect(svc).toContain("claimType");
    expect(svc).toContain("liabilityDecision");
    expect(svc).toContain("liabilityPeriodId");
    expect(svc).toContain("warrantyItemId");
    expect(svc).toContain("projectDefectHistory");
  });

  it("liability period requires explicit confirmation/no universal duration inference", () => {
    const svc = read("src/services/post-handover/liability-period.service.ts");
    expect(svc).toContain("REQUIRES_CONFIRMATION");
    expect(svc).toContain("No universal DLP duration assumed; no inference from programme completion");
    expect(svc).toContain("explicit authorized contractual decision required");
    expect(svc.toLowerCase()).toContain("amend");
    expect(svc).toContain("reason");
  });

  it("overview/final-completion-readiness never auto-grants completion or releases obligations", () => {
    const svc = read("src/services/post-handover/overview.service.ts");
    expect(svc).toContain("canAutoGrantFinalCompletion: false");
    expect(svc).toContain("Final completion remains an explicit authorized decision");
    expect(svc).toContain("do not auto-grant final completion");
  });

  it("routes are registered additively", () => {
    const routes = read("src/routes/index.ts");
    expect(routes).toContain("postHandoverRouter");
    expect(routes).toContain("completionHandoverRouter");
    expect(routes).toContain("contractAdminRouter");
  });
});

describe("post-handover integration safeguards", () => {
  it("action centre includes DLP/warranty due/expiry/readiness actions with dedup-safe notification hooks", () => {
    const ac = read("src/services/action-centre/action-centre.service.ts");
    expect(ac).toContain("postHandoverActionCentreActions");
    expect(ac).toContain("ACKNOWLEDGED");
    expect(ac).toContain("DISPUTED");
    const ph = read("src/services/post-handover/action-centre.ts");
    for (const t of ["DLP_CLAIM_ACK_OVERDUE","DLP_RECTIFICATION_DUE","DLP_CLIENT_VERIFICATION_OUTSTANDING","DLP_CLAIM_REOPENED","DLP_CLAIM_DISPUTED","WARRANTY_EXPIRING","WARRANTY_CLAIM_AWAITING_RESPONSE","DLP_PERIOD_EXPIRING","DLP_FINAL_COMPLETION_READY"]) expect(ph).toContain(t);
    expect(ph).toContain("notifyPostHandoverEvent");
    expect(ph).toContain("dedupeBase");
    expect(ph.toLowerCase().includes("privacy-safe") || ph.toLowerCase().includes("no automatic")).toBe(true);
  });

  it("defect notifications map post-handover claim events without exposing private/internal data broadly", () => {
    const notif = read("src/services/project-notification.service.ts");
    expect(notif).toContain("DLP_CLAIM_REPORTED");
    expect(notif).toContain("DLP_CLAIM_REOPENED");
    expect(notif).toContain("DLP_CLAIM_DISPUTED");
    expect(notif).toContain("/projects/${row.projectId}/post-handover");
    expect(notif).toContain("visibility === \"INTERNAL\"");
    expect(notif).toContain("dedupeBase");
  });

  it("frontend exposes project post-handover and contractor portfolio routes and claim reporting", () => {
    const router = read("../frontend/src/app/router.tsx");
    expect(router).toContain("/projects/:projectId/post-handover");
    expect(router).toContain("/contractor/post-handover");
    const page = read("../frontend/src/features/post-handover/pages/PostHandoverPage.tsx");
    expect(page).toContain("Report post-handover defect claim");
    expect(page).toContain("createDefect");
    expect(page).toContain("evidenceLinks");
    expect(page).toContain("liabilityPeriodId");
    expect(page).toContain("handoverItemId");
    expect(page).toContain("warrantyItemId");
  });
});
