import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createContract, listContracts } from "../api/contractsApi";
import { ProjectContractsPanel } from "./ProjectContractsPanel";

vi.mock("../api/contractsApi", () => ({
  createContract: vi.fn(),
  listContracts: vi.fn(),
}));

const projectContract = {
  id: "contract-1",
  reference: "CP-12345678-1234-4234-8234-123456789ABC",
  clientName: "Client A",
  contractorId: "contractor-1",
  contractorName: "Contractor A",
  projectId: "project-1",
  projectName: "Project A",
  status: "DRAFT" as const,
  createdAt: "2026-10-08T10:00:00.000Z",
  updatedAt: "2026-10-08T10:00:00.000Z",
};

function renderPanel(canCreate = true) {
  return render(
    <ProjectContractsPanel
      projectId="project-1"
      projectName="Project A"
      contractorId="contractor-1"
      contractorName="Contractor A"
      clientName="Client A"
      canCreate={canCreate}
    />,
  );
}

describe("ProjectContractsPanel", () => {
  beforeEach(() => {
    vi.mocked(listContracts).mockReset().mockResolvedValue([]);
    vi.mocked(createContract).mockReset();
  });

  it("creates and displays the contract facts", async () => {
    vi.mocked(createContract).mockResolvedValue(projectContract);
    renderPanel();

    fireEvent.click(await screen.findByRole("button", { name: "View contracts" }));
    fireEvent.click(await screen.findByRole("button", { name: "Create contract" }));

    expect(createContract).toHaveBeenCalledWith({ projectId: "project-1", contractorId: "contractor-1" });
    expect(await screen.findByText(projectContract.reference)).toBeInTheDocument();
    expect(screen.getByText("DRAFT")).toBeInTheDocument();
    expect(screen.getByText("Project A")).toBeInTheDocument();
    expect(screen.getByText("Client A")).toBeInTheDocument();
    expect(screen.getByText("Contractor A")).toBeInTheDocument();
    expect(screen.getByText("Created")).toBeInTheDocument();
    expect(screen.getByText("Updated")).toBeInTheDocument();
  });

  it("shows only contracts belonging to the current project", async () => {
    vi.mocked(listContracts).mockResolvedValue([
      projectContract,
      { ...projectContract, id: "contract-2", reference: "CP-OTHER", projectId: "project-2" },
    ]);
    renderPanel(false);
    fireEvent.click(await screen.findByRole("button", { name: "View contracts" }));

    expect(await screen.findByText(projectContract.reference)).toBeInTheDocument();
    expect(screen.queryByText("CP-OTHER")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Create contract" })).not.toBeInTheDocument();
  });
});
