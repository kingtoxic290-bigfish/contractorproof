import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../../services/api/client";
import { createContract, listContracts } from "./contractsApi";

vi.mock("../../../services/api/client", () => ({ apiRequest: vi.fn() }));

const contract = {
  id: "contract-1",
  reference: "CP-12345678-1234-4234-8234-123456789ABC",
  clientName: "Client A",
  contractorId: "contractor-1",
  contractorName: "Contractor A",
  projectId: "project-1",
  projectName: "Project A",
  status: "DRAFT",
  createdAt: "2026-10-08T10:00:00.000Z",
  updatedAt: "2026-10-08T10:00:00.000Z",
};

describe("contractsApi", () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it("creates a contract with only project and assigned contractor inputs", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ data: { contract } });

    await expect(createContract({ projectId: "project-1", contractorId: "contractor-1" })).resolves.toEqual(contract);
    expect(apiRequest).toHaveBeenCalledWith("/contracts", {
      method: "POST",
      body: { projectId: "project-1", contractorId: "contractor-1" },
    });
  });

  it("parses the authorized contract list envelope", async () => {
    vi.mocked(apiRequest).mockResolvedValue({ data: { contracts: [contract] }, meta: {} });

    await expect(listContracts()).resolves.toEqual([contract]);
    expect(apiRequest).toHaveBeenCalledWith("/contracts");
  });
});
