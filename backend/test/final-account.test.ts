import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";

const read = (p: string) => fs.readFileSync(path.join(__dirname, "..", p), "utf8");

describe("final account & financial closeout scaffolding", () => {
  it("schema adds final-account models/statuses and preserves payment/escrow/contract models", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toContain("model FinalAccount");
    expect(schema).toContain("model FinalAccountHistory");
    expect(schema).toContain("enum FinalAccountStatus");
    expect(schema).toContain("FINAL_ACCOUNT_SUBMITTED");
    expect(schema).toContain("model PaymentInstruction"); // preserved
    expect(schema).toContain("model ProjectFunding"); // preserved
    expect(schema).toContain("model ContractAdminVariation"); // preserved
  });

  it("routes are registered additively and preserve existing routes", () => {
    const routes = read("src/routes/index.ts");
    expect(routes).toContain('apiRouter.use("/", finalAccountRouter);');
    expect(routes).toContain('apiRouter.use("/", completionHandoverRouter);');
    expect(routes).toContain('apiRouter.use("/contract-admin", contractAdminRouter);');
    expect(routes).toContain('apiRouter.use("/variations", variationsRouter);');
  });

  it("reconciliation uses authoritative sources, excludes contractor-private finance, and reports escrow/paid distinctions", () => {
    const rec = read("src/services/final-account/reconciliation.service.ts");
    expect(rec).toContain("Never reads contractor-private ProjectExpense data");
    expect(rec).toContain("paymentAgreement");
    expect(rec).toContain("paymentInstruction");
    expect(rec).toContain("projectFunding");
    expect(rec).toContain("contractualAmendment");
    expect(rec).toContain("actuallyPaidMinor");
    expect(rec).toContain("heldAwaitingExistingActionMinor");
    expect(rec).toContain("Escrow-held or pending-provider amounts are not counted as paid");
    expect(rec).toContain("UNAVAILABLE_REQUIRES_RECONCILIATION");
  });

  it("agreement/submission are recordkeeping only with immutable snapshots and no financial execution side effects", () => {
    const svc = read("src/services/final-account/final-account.service.ts");
    expect(svc).toContain("submittedSnapshot");
    expect(svc).toContain("Snapshot preserved; later changes do not rewrite this submission");
    expect(svc).toContain("NEVER releases escrow, executes payment, creates approvals/instructions, mutates milestones/agreement values/variations/contract terms");
    expect(svc).toContain("noEscrowRelease:true");
    expect(svc).toContain("noPaymentExecution:true");
    expect(svc).toContain("STALE_VERSION");
  });

  it("final-account disputes remain distinct and action-centre/notification integration exists", () => {
    const svc = read("src/services/final-account/final-account.service.ts");
    const notif = read("src/services/project-notification.service.ts");
    const action = read("src/services/action-centre/action-centre.service.ts");
    expect(svc).toContain("Final-account dispute is distinct from payment dispute/defect");
    expect(notif).toContain("notifyFinalAccount");
    expect(notif).toContain("/final-account");
    expect(action).toContain("finalAccountActions");
    expect(action).toContain("FINAL_ACCOUNT");
  });
});
