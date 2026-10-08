import { apiRequest } from "../../../services/api/client";
import { isPlainRecord, unwrapNamedList } from "../../shared/query";
import { parsePublicContract, parsePublicContractVersion, type PublicContract, type PublicContractVersion } from "../types";

export async function listContracts(): Promise<PublicContract[]> {
  const payload = await apiRequest<unknown>("/contracts");
  const data = isPlainRecord(payload) ? payload.data : null;
  const records = unwrapNamedList(data, "contracts");
  if (!records) throw new Error("The contract list response is not in a known format.");
  const contracts = records.map(parsePublicContract).filter((item): item is PublicContract => item !== null);
  if (contracts.length !== records.length) throw new Error("The contract list response is not in a known format.");
  return contracts;
}

export async function createContract(input: { projectId: string; contractorId: string }): Promise<PublicContract> {
  const payload = await apiRequest<unknown>("/contracts", { method: "POST", body: input });
  const data = isPlainRecord(payload) && isPlainRecord(payload.data) ? payload.data : null;
  const contract = data ? parsePublicContract(data.contract) : null;
  if (!contract) throw new Error("The contract creation response is not in a known format.");
  return contract;
}

export async function listContractVersions(contractId: string): Promise<PublicContractVersion[]> {
  const payload = await apiRequest<unknown>(`/contracts/${contractId}/versions`);
  const data = isPlainRecord(payload) ? payload.data : null;
  const records = unwrapNamedList(data, "versions");
  if (!records) throw new Error("The contract version list response is not in a known format.");
  const versions = records.map(parsePublicContractVersion).filter((item): item is PublicContractVersion => item !== null);
  if (versions.length !== records.length) throw new Error("The contract version list response is not in a known format.");
  return versions;
}

export async function createContractVersion(contractId: string, content: string): Promise<PublicContractVersion> {
  const payload = await apiRequest<unknown>(`/contracts/${contractId}/versions`, { method: "POST", body: { content } });
  const data = isPlainRecord(payload) && isPlainRecord(payload.data) ? payload.data : null;
  const version = data ? parsePublicContractVersion(data.version) : null;
  if (!version) throw new Error("The contract version response is not in a known format.");
  return version;
}