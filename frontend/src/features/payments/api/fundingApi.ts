import { apiRequest } from "../../../services/api/client";

export type Funding = {
  id: string;
  projectId: string;
  confirmedDepositMinor: number;
  reservedMinor: number;
  confirmedPaymentMinor: number;
  updatedAt: string;
};

export type Deposit = {
  id: string;
  fundingId: string;
  amountMinor: number;
  currency: string;
  status: string;
  confirmedAt?: string | null;
  reference?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LedgerEntry = {
  id: string;
  projectId: string;
  type: string;
  amountMinor: number;
  currency: string;
  balanceAfterMinor: number;
  reference?: string | null;
  referenceType?: string | null;
  createdBy?: { id: string; email: string; fullName: string } | null;
  createdAt: string;
};

export function getFunding(projectId: string) {
  return apiRequest<{ data: { funding: Funding; availableBalance: number } }>(
    `/funding/${encodeURIComponent(projectId)}`,
  );
}

export function depositFunds(projectId: string, body: Record<string, unknown>) {
  return apiRequest<{ data: { deposit: Deposit } }>(
    `/funding/${encodeURIComponent(projectId)}/deposit`,
    { method: "POST", body },
  );
}

export function confirmDeposit(projectId: string, depositId: string) {
  return apiRequest<{ data: { funding: Funding; deposit: Deposit } }>(
    `/funding/${encodeURIComponent(projectId)}/deposit/${encodeURIComponent(depositId)}/confirm`,
    { method: "POST" },
  );
}

export function listLedger(projectId: string) {
  return apiRequest<{ data: { ledgerEntries: LedgerEntry[] } }>(
    `/funding/${encodeURIComponent(projectId)}/ledger`,
  );
}
