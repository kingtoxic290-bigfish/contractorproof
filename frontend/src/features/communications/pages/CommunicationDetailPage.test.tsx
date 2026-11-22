import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunicationDetailPage } from "./CommunicationDetailPage";
import { commsApi } from "../api/communicationsApi";

vi.mock("../api/communicationsApi", () => ({
  commsApi: {
    get: vi.fn(),
    act: vi.fn(),
    list: vi.fn(), create: vi.fn(), update: vi.fn(), addEvidence: vi.fn(),
  },
}));

vi.mock("../../site-operations/components/EvidenceAttach", () => ({
  EvidenceAttach: () => <div>attach</div>,
  EvidenceThumb: ({ fileName }: any) => <span>{fileName || "ev"}</span>,
}));

const row = (over: any = {}) => ({ id: "c1", reference: "RFI-0001", subject: "Slab", description: "Confirm", category: "INSTRUCTION", status: "AWAITING_RESPONSE", priority: "HIGH", visibility: "SHARED", requiresAcknowledgement: true, responsibleParty: "Client", dueDate: null, stableActivityId: null, siteIssueId: null, siteDiaryId: null, possibleVariation: false, possibleDelay: false, Messages: [], History: [], EvidenceLinks: [], ...over });

describe("CommunicationDetailPage", () => {
  beforeEach(() => {
    vi.mocked(commsApi.get).mockReset();
    vi.mocked(commsApi.act).mockReset();
  });

  it("shows acknowledgement action for instruction requiring acknowledgement", async () => {
    vi.mocked(commsApi.get).mockResolvedValue({ data: { communication: row() } } as any);
    render(<MemoryRouter initialEntries={["/projects/p1/communications/c1"]}><Routes><Route path="/projects/:projectId/communications/:id" element={<CommunicationDetailPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByText(/RFI-0001/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acknowledge" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Respond" })).toBeInTheDocument();
  });

  it("submits a response action", async () => {
    vi.mocked(commsApi.get).mockResolvedValue({ data: { communication: row({ category: "RFI", requiresAcknowledgement: false }) } } as any);
    vi.mocked(commsApi.act).mockResolvedValue({ data: { communication: row({ status: "RESPONDED" }) } } as any);
    const user = userEvent.setup();
    render(<MemoryRouter initialEntries={["/projects/p1/communications/c1"]}><Routes><Route path="/projects/:projectId/communications/:id" element={<CommunicationDetailPage />} /></Routes></MemoryRouter>);
    await screen.findByText(/RFI-0001/);
    await user.type(screen.getByLabelText("Response or notes"), "Reply");
    await user.click(screen.getByRole("button", { name: "Respond" }));
    expect(commsApi.act).toHaveBeenCalledWith("c1", "respond", expect.objectContaining({ body: "Reply" }));
  });
});
