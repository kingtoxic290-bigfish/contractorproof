import { apiRequest } from "../../../services/api/client";

export type Beneficiary = {
  id: string;
  contractorId: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: string;
  verificationMethod?: string | null;
  verifiedAt?: string | null;
  verifiedById?: string | null;
  createdAt: string;
  updatedAt: string;
};

export function getBeneficiary(contractorId: string) {
  return apiRequest<{ data: { beneficiary: Beneficiary } }>(
    `/beneficiaries/${encodeURIComponent(contractorId)}`,
  );
}

export function createBeneficiary(contractorId: string, body: Record<string, unknown>) {
  return apiRequest<{ data: { beneficiary: Beneficiary } }>(
    `/beneficiaries/${encodeURIComponent(contractorId)}`,
    { method: "POST", body },
  );
}

export function verifyBeneficiary(beneficiaryId: string, body: Record<string, unknown>) {
  return apiRequest<{ data: { beneficiary: Beneficiary } }>(
    `/beneficiaries/${encodeURIComponent(beneficiaryId)}/verify`,
    { method: "POST", body },
  );
}

export function changeBeneficiaryAccount(beneficiaryId: string, body: Record<string, unknown>) {
  return apiRequest<{ data: { beneficiary: Beneficiary; pendingInstructions: boolean } }>(
    `/beneficiaries/${encodeURIComponent(beneficiaryId)}/account`,
    { method: "POST", body },
  );
}

export function setBeneficiarySuspended(beneficiaryId: string, suspended: boolean) {
  return apiRequest<{ data: { beneficiary: Beneficiary } }>(
    `/beneficiaries/${encodeURIComponent(beneficiaryId)}/suspend`,
    { method: "POST", body: { suspended } },
  );
}
