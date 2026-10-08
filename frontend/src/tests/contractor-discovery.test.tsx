import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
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

function signInAs(role: "CLIENT" | "CONTRACTOR" | "AUDITOR") {
  seedSession();
  vi.mocked(authApi.me).mockResolvedValue({
    id: role === "CONTRACTOR" ? "user-c1" : "user-1",
    email: `${role.toLowerCase()}@example.com`,
    fullName: `Demo ${role}`,
    role,
  });
}

async function searchFor(user: ReturnType<typeof userEvent.setup>, searchTerm: string) {
  await user.type(await screen.findByLabelText("Search using the contractor's name or CRB Registration Number."), searchTerm);
  await user.click(screen.getByRole("button", { name: "Search" }));
}

describe("contractor discovery by name or CRB Registration Number", () => {
  beforeEach(() => {
    signInAs("CLIENT");
    vi.mocked(listContractors).mockResolvedValue([]);
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);
  });

  it("explains name or CRB search and the future integration purpose without claiming verification", async () => {
    renderApp("/contractors");
    expect(
      await screen.findByRole("textbox", { name: "Search using the contractor's name or CRB Registration Number." }),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/intended regulatory identifier for future integration/i).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/CRB Verified|verified by CRB|live CRB lookup|official CRB result/i)).not.toBeInTheDocument();
  });

  // The public landing page hands the number over in the URL, because this
  // route sits behind the sign-in gate. The value is a form default only: it
  // must not trigger a search on arrival.
  it("prefills the CRB field from the landing page hand-off without searching", async () => {
    renderApp("/contractors?crb=CRB%2F1234%2F2024");

    const field = await screen.findByRole("textbox", {
      name: "Search using the contractor's name or CRB Registration Number.",
    });
    expect(field).toHaveValue("CRB/1234/2024");
    expect(searchContractorsByCrbRegistrationNumber).not.toHaveBeenCalled();
  });

  it("prefills a contractor name from the landing-page hand-off without searching", async () => {
    renderApp("/contractors?q=Harbor%20Works");

    const field = await screen.findByRole("textbox", {
      name: "Search using the contractor's name or CRB Registration Number.",
    });
    expect(field).toHaveValue("Harbor Works");
    expect(searchContractorsByCrbRegistrationNumber).not.toHaveBeenCalled();
  });

  it("leaves the CRB field empty when no number was handed over", async () => {
    renderApp("/contractors");

    const field = await screen.findByRole("textbox", {
      name: "Search using the contractor's name or CRB Registration Number.",
    });
    expect(field).toHaveValue("");
  });

  it("returns the matching ContractorProof contractor for a CLIENT", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([harbor]);

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");

    expect((await screen.findAllByText("Harbor Works Ltd")).length).toBeGreaterThan(0);
    expect(screen.getByText("CRB-204")).toBeInTheDocument();
    expect(searchContractorsByCrbRegistrationNumber).toHaveBeenCalledWith("CRB-204");
    expect(screen.getByRole("link", { name: "View Contractor Passport" })).toHaveAttribute("href", "/contractors/c1/passport");
    expect(screen.getByText(/ContractorProof record/)).toBeInTheDocument();
  });

  it("searches using an exact or partial contractor name and returns matching recorded records", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([harbor]);
    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "Harbor");

    expect(await screen.findByRole("heading", { name: "Harbor Works Ltd" })).toBeInTheDocument();
    expect(searchContractorsByCrbRegistrationNumber).toHaveBeenCalledWith("Harbor");
  });

  it("submits CRB searches without changing the search term", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([harbor]);
    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");

    expect(await screen.findByRole("heading", { name: "Harbor Works Ltd" })).toBeInTheDocument();
    expect(screen.getByText("CRB-204")).toBeInTheDocument();
  });

  it("trims the registration number before searching", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([harbor]);

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "  CRB-204  ");

    await screen.findAllByText("Harbor Works Ltd");
    expect(searchContractorsByCrbRegistrationNumber).toHaveBeenCalledWith("CRB-204");
  });

  it("shows an empty not-found state for an unknown registration number", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-000");

    expect(
      await screen.findByText("No matching ContractorProof contractor."),
    ).toBeInTheDocument();
    expect(screen.getByText(/CRB-000/)).toBeInTheDocument();
    // An empty result is not an error, and it is not presented as a failure.
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows the same no-result state for an unmatched contractor name", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);
    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "Unknown Builder");

    expect(await screen.findByText("No matching ContractorProof contractor.")).toBeInTheDocument();
    expect(screen.getByText(/Unknown Builder/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("distinguishes a failed search from an empty result", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockRejectedValue(
      new ApiError(500, "internal error"),
    );

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.queryByText("No matching ContractorProof contractor."),
    ).not.toBeInTheDocument();
  });

  it("surfaces a forbidden discovery attempt without signing the user out", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockRejectedValue(
      new ApiError(403, "insufficient permission"),
    );

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");

    expect(
      await screen.findByText("You do not have permission to view this information."),
    ).toBeInTheDocument();
  });

  it("lets the search be cleared and repeated", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([harbor]);

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");
    await screen.findAllByText("Harbor Works Ltd");

    await user.click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.queryByText("Harbor Works Ltd")).not.toBeInTheDocument();

    await user.clear(screen.getByLabelText("Search using the contractor's name or CRB Registration Number."));
    await searchFor(user, "CRB-999");
    await screen.findByRole("button", { name: "Clear search" });
    expect(searchContractorsByCrbRegistrationNumber).toHaveBeenLastCalledWith("CRB-999");
  });
});
describe("discovery states leave no blank screen", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    signInAs("CLIENT");
    vi.mocked(listContractors).mockResolvedValue([]);
  });

  it("prompts for a name or CRB number before anything has been searched", async () => {
    renderApp("/contractors");

    expect(
      await screen.findByText(/Enter a contractor name or CRB Registration Number/i),
    ).toBeInTheDocument();
  });

  it("reports an unavailable discovery service instead of rendering nothing", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockRejectedValue(
      new ApiError(501, "discovery is not available"),
    );

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-204");

    expect(
      await screen.findByText(/not available from the API yet/i),
    ).toBeInTheDocument();
  });

  it("still explains the CRB integration boundary after an unknown search", async () => {
    vi.mocked(searchContractorsByCrbRegistrationNumber).mockResolvedValue([]);

    const user = userEvent.setup();
    renderApp("/contractors");
    await searchFor(user, "CRB-000");

    expect(
      await screen.findByText(/does not connect to CRB/i),
    ).toBeInTheDocument();
  });
});
