import { asRequiredString, isPlainRecord } from "../shared/query";

export const CONTRACT_STATUSES = ["DRAFT", "ACTIVE", "COMPLETED", "CANCELLED"] as const;
export type ContractStatus = (typeof CONTRACT_STATUSES)[number];

export type PublicContract = {
  id: string;
  reference: string;
  clientName: string;
  contractorId: string;
  contractorName: string;
  projectId: string;
  projectName: string;
  status: ContractStatus;
  createdAt: string;
  updatedAt: string;
};

export type PublicContractVersion = {
  id: string;
  contractId: string;
  versionNumber: number;
  content: string;
  contentHash: string;
  createdAt: string;
  createdByName: string | null;
};

export function parsePublicContract(value: unknown): PublicContract | null {
  if (!isPlainRecord(value)) return null;
  const id = asRequiredString(value.id);
  const reference = asRequiredString(value.reference);
  const clientName = asRequiredString(value.clientName);
  const contractorId = asRequiredString(value.contractorId);
  const contractorName = asRequiredString(value.contractorName);
  const projectId = asRequiredString(value.projectId);
  const projectName = asRequiredString(value.projectName);
  const status = asRequiredString(value.status);
  const createdAt = asRequiredString(value.createdAt);
  const updatedAt = asRequiredString(value.updatedAt);
  if (
    !id || !reference || !clientName || !contractorId || !contractorName ||
    !projectId || !projectName || !createdAt || !updatedAt ||
    !status || !(CONTRACT_STATUSES as readonly string[]).includes(status)
  ) return null;
  return {
    id, reference, clientName, contractorId, contractorName, projectId,
    projectName, status: status as ContractStatus, createdAt, updatedAt,
  };
}

export function parsePublicContractVersion(value: unknown): PublicContractVersion | null {
  if (!isPlainRecord(value)) return null;
  const id = asRequiredString(value.id);
  const contractId = asRequiredString(value.contractId);
  const versionNumber = typeof value.versionNumber === "number" ? value.versionNumber : Number(value.versionNumber);
  const content = asRequiredString(value.content);
  const contentHash = asRequiredString(value.contentHash);
  const createdAt = asRequiredString(value.createdAt);
  const createdByName = asRequiredString(value.createdByName);
  if (!id || !contractId || !Number.isFinite(versionNumber) || versionNumber < 1 || !content || !contentHash || !createdAt) {
    return null;
  }
  return {
    id,
    contractId,
    versionNumber,
    content,
    contentHash,
    createdAt,
    createdByName,
  };
}