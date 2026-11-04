import { apiRequest } from "../../../services/api/client";

export type PaymentInstruction = {
  id: string;
  status: string;
  amountMinor: number;
  currency: string;
  projectId: string;
  milestoneId: string;
  contractorId: string;
  beneficiaryId?: string | null;
  agreementVersionId?: string | null;
  idempotencyKey: string;
  requestFingerprint: string;
  createdAt: string;
  updatedAt: string;
};

export type PaymentTransaction = {
  id: string;
  state: string;
  bankReference?: string | null;
  idempotencyKey: string;
  amountMinor: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
};

export function listPayments(projectId: string) {
  return apiRequest<{ data: { paymentInstructions: PaymentInstruction[] } }>(
    `/payments/project/${projectId}`,
  );
}

export function createPayment(body: Record<string, unknown>) {
  return apiRequest<{ data: { paymentInstruction: PaymentInstruction } }>("/payments", {
    method: "POST",
    body,
  });
}

export function approvePayment(id: string, approvalHash: string) {
  return apiRequest<{ data: { paymentInstruction: PaymentInstruction; approval: unknown } }>(
    `/payments/${encodeURIComponent(id)}/approve`,
    { method: "POST", body: { approvalHash } },
  );
}

export function cancelPayment(id: string) {
  return apiRequest<{ data: { paymentInstruction: PaymentInstruction } }>(
    `/payments/${encodeURIComponent(id)}/cancel`,
    { method: "POST" },
  );
}

export function createTransaction(id: string, body: Record<string, unknown>) {
  return apiRequest<{ data: { paymentTransaction: PaymentTransaction } }>(
    `/payments/${encodeURIComponent(id)}/transaction`,
    { method: "POST", body },
  );
}

export function submitPayment(id: string) {
  return apiRequest<{ data: { instruction: PaymentInstruction; attempt: unknown; result: unknown } }>(
    `/payments/${encodeURIComponent(id)}/submit`,
    { method: "POST" },
  );
}

export function getPayment(id: string) {
  return apiRequest<{ data: { paymentInstruction: PaymentInstruction; paymentTransaction: PaymentTransaction | null } }>(
    `/payments/${encodeURIComponent(id)}`,
  );
}
