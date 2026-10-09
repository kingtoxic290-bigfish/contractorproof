import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { i18n } from "../../../i18n";
import { VerificationResult } from "./VerificationResult";

describe("VerificationResult", () => {
  beforeEach(async () => {
    localStorage.setItem("contractorproof-language", "en");
    await i18n.changeLanguage("en");
  });

  it("shows the proof explanation for a confirmed MATCH record", async () => {
    const user = userEvent.setup();
    render(
      <VerificationResult
        result={{
          id: "verification-1",
          status: "MATCH",
          source: "INTERNAL",
          evidenceId: "evidence-1",
          evidenceVersionId: "evidence-version-1",
          sha256: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
          createdAt: "2025-01-01T00:00:00.000Z",
          proof: {
            id: "proof-1",
            eventType: "VERIFICATION",
            txHash: "0xabc123",
            blockNumber: 42,
            evidenceHash: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
          },
        }}
        projectName="Bridge deck repair"
        milestoneName="Concrete pour"
        evidenceName="site-photo.jpg"
        attestationSummary="Approved by the client"
        blockchainStatus="Confirmed"
      />,
    );

    await user.click(screen.getByRole("button", { name: "Show proof details" }));

    expect(screen.getByText("Why is this verified?")).toBeInTheDocument();
    expect(screen.getByText("Project and milestone")).toBeInTheDocument();
    expect(screen.getAllByText(/MATCH/).length).toBeGreaterThan(0);
    expect(screen.getByText(/authorized reviewer/i)).toBeInTheDocument();
  });

  it("renders the proof explanation in Kiswahili when the app language is switched", async () => {
    await i18n.changeLanguage("sw");
    render(
      <VerificationResult
        result={{
          id: "verification-2",
          status: "PENDING",
          source: "INTERNAL",
          evidenceId: "evidence-2",
          evidenceVersionId: "evidence-version-2",
          sha256: null,
          createdAt: null,
          proof: null,
        }}
        projectName="Kibamba Tower"
        milestoneName="Mchoro wa msingi"
        evidenceName="inspection.jpg"
      />,
    );

    expect(screen.getByRole("button", { name: "Onyesha maelezo ya uthibitisho" })).toBeInTheDocument();
    expect(screen.queryByText("Why is this verified?")).not.toBeInTheDocument();
  });
});
