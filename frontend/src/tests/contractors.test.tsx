import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getContractor,
  listContractors,
  searchContractorsByCrbRegistrationNumber,
} from "../features/contractors/api/contractorsApi";
import { authApi } from "../services/api/auth";
import { ApiError } from "../services/api/errors";
import { contractorRecord } from "./fixtures";
import { renderApp, seedSession } from "./renderApp";

vi.mock("../services/api/auth", () => ({
  authApi: {
    me: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
  },
}));

vi.mock("../features/contractors/api/contractorsApi", () => ({
  listContractors: vi.fn(),
  getContractor: vi.fn(),
  searchContractorsByCrbRegistrationNumber: vi.fn(),
  getContractorPassport: vi.fn(),
  getOwnContractorPassport: vi.fn(),
}));

const harbor = contractorRecord({
  id: "c1",
  legalName: "Harbor Works Ltd",
  crbRegistrationNumber: "CRB-204",
});

describe("contractor discovery page", () => {
  beforeEach(() => {
    seedSession();
    vi.mocked(authApi.me).mockResolvedValue({
      id: "user-2",
      email: "auditor@example.com",
      fullName: "Demo Auditor",
      role: "AUDITOR",
    });
    vi.mocked(listContractors).mockResolvedValue([]);
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);
  });

  it("keeps the page focused on explicit contractor search instead of loading a browseable directory", async () => {
    renderApp("/contractors");

    expect(
      await screen.findByRole("textbox", { name: "Search using the contractor's name or CRB Registration Number." }),
    ).toBeInTheDocument();
    expect(screen.getByText(/Enter a contractor name or CRB Registration Number/i)).toBeInTheDocument();
    expect(listContractors).not.toHaveBeenCalled();
  });

  it("does not suggest browsing a contractor list when a search has no match", async () => {
    const user = userEvent.setup();
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);
    renderApp("/contractors");

    await user.type(
      await screen.findByRole("textbox", { name: "Search using the contractor's name or CRB Registration Number." }),
      "CRB-999",
    );
    await user.click(screen.getByRole("button", { name: "Search" }));

    expect(await screen.findByText("No matching ContractorProof contractor.")).toBeInTheDocument();
    expect(screen.queryByText(/browse the contractor list/i)).not.toBeInTheDocument();
  });

  it("renders contractor detail from the unwrapped record", async () => {
    vi.mocked(getContractor).mockResolvedValue(harbor);
    renderApp("/contractors/c1");
    expect((await screen.findAllByText("Harbor Works Ltd")).length).toBeGreaterThan(0);
    expect(screen.getAllByText("c1").length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "Open Contractor Passport" })).toHaveAttribute(
      "href",
      "/contractors/c1/passport",
    );
  });

  it("shows a not-found state for a missing contractor", async () => {
    vi.mocked(getContractor).mockRejectedValue(new ApiError(404, "contractor not found"));
    renderApp("/contractors/missing");
    expect(await screen.findByText("The requested record was not found.")).toBeInTheDocument();
  });
});
