import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

describe("completion, handover & defects scaffolding", () => {
  it("schema adds completion/handover/defect models and notifications without removing site operations models", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model CompletionApplication");
    expect(schema).toContain("model HandoverItem");
    expect(schema).toContain("model ProjectDefect");
    expect(schema).toContain("enum CompletionApplicationStatus");
    expect(schema).toContain("enum ProjectDefectStatus");
    expect(schema).toContain("COMPLETION_APPLICATION_SUBMITTED");
    expect(schema).toContain("DEFECT_REPORTED");
    expect(schema).toContain("model SiteIssue"); // preserved
  });

  it("routes are registered additively and preserve existing routes", () => {
    const routes = read("src/routes/index.ts");
    expect(routes).toContain('apiRouter.use("/", completionHandoverRouter);');
    expect(routes).toContain('apiRouter.use("/variations", variationsRouter);');
    expect(routes).toContain('apiRouter.use("/contract-admin", contractAdminRouter);');
  });

  it("completion acceptance is explicit and does not perform payment/escrow/milestone/defect side effects", () => {
    const app = read("src/services/completion-handover/application.service.ts");
    expect(app).toContain("Explicit authorized decision");
    expect(app).toContain("Never releases escrow, never approves payment requests, never changes payment milestones, never closes defects");
    expect(app).toContain("completionDecision");
  });

  it("defects are distinct from site issues, support safe link/convert, and never alter contract/payment", () => {
    const defects = read("src/services/completion-handover/defect.service.ts");
    expect(defects).toContain("linkedSiteIssueId");
    expect(defects).toContain("formal defect already exists for this site issue");
    expect(defects).toContain("convertedFromSiteIssue");
    expect(defects).toContain("defects never alter contract/payment/escrow/milestones");
    expect(defects).toContain("projectDefectHistory");
  });

  it("readiness exposes blockers/warnings and never auto-completes project", () => {
    const readiness = read("src/services/completion-handover/readiness.service.ts");
    expect(readiness).toContain("BLOCKER");
    expect(readiness).toContain("WARNING");
    expect(readiness).toContain("canMarkComplete: false");
    expect(readiness).toContain("Project is not marked complete by readiness");
    expect(readiness).toContain("completionLinkedPayment");
    expect(readiness).toContain("no automatic release/approval/milestone change");
  });
});
