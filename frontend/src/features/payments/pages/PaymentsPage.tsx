import { useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Field } from "../../../components/ui/Field";
import { PageContainer } from "../../../components/ui/PageContainer";
import { PageHeader } from "../../../components/ui/PageHeader";
import { QueryPanel } from "../../shared/QueryPanel";
import { useAsyncResource } from "../../shared/useAsyncResource";
import {
  approvePayment,
  cancelPayment,
  createPayment,
  listPayments,
  submitPayment,
  type PaymentInstruction,
} from "../api/paymentsApi";
import { useAuth } from "../../../hooks/useAuth";

const STATUS_TONE: Record<string, { color: string; label: string }> = {
  DRAFT: { color: "#6b7280", label: "Draft" },
  APPROVED: { color: "#0f766e", label: "Approved" },
  SUBMITTED: { color: "#b45309", label: "Submitted" },
  PROVIDER_PENDING: { color: "#b45309", label: "Provider pending" },
  PROVIDER_CONFIRMED: { color: "#0f766e", label: "Confirmed" },
  FAILED: { color: "#b91c1c", label: "Failed" },
  CANCELLED_PENDING: { color: "#b91c1c", label: "Cancellation pending" },
  CANCELLED: { color: "#b91c1c", label: "Cancelled" },
  REVERSED: { color: "#b91c1c", label: "Reversed" },
  INITIATED: { color: "#6b7280", label: "Initiated" },
  PENDING: { color: "#b45309", label: "Pending" },
};

export function PaymentsPage() {
  const { projectId } = useParams<{ projectId: string }>();
  const { hasRole } = useAuth();
  const canManage = hasRole("CLIENT") || hasRole("ADMIN");

  const { status, data, error, retry } = useAsyncResource(
    () => listPayments(projectId ?? "demo").then((r) => r.data.paymentInstructions),
    Boolean(projectId),
  );

  const [createAmount, setCreateAmount] = useState("");
  const [createKey, setCreateKey] = useState("");
  const [createFingerprint, setCreateFingerprint] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const pendingActions = new Map<string, "approve" | "submit" | "cancel">();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    try {
      await createPayment({
        projectId: projectId ?? "",
        milestoneId: "",
        contractorId: "",
        beneficiaryId: "",
        agreementVersionId: "",
        amountMinor: Number(createAmount) || 0,
        currency: "TZS",
        idempotencyKey: createKey,
        requestFingerprint: createFingerprint,
      });
      setCreateAmount("");
      setCreateKey("");
      setCreateFingerprint("");
      void retry();
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : "Payment creation failed.");
    }
  };

  const handleAction = async (payment: PaymentInstruction, action: "approve" | "submit" | "cancel") => {
    pendingActions.set(payment.id, action);
    try {
      if (action === "approve") {
        await approvePayment(payment.id, "approval");
      } else if (action === "submit") {
        await submitPayment(payment.id);
      } else {
        await cancelPayment(payment.id);
      }
      void retry();
    } catch (cause) {
      alert(cause instanceof Error ? cause.message : "Action failed.");
    } finally {
      pendingActions.delete(payment.id);
    }
  };

  const toneFor = (value: string) => STATUS_TONE[value] ?? STATUS_TONE.DRAFT;

  return (
    <PageContainer>
      <PageHeader
        title="Payments"
        description="Milestone payment instructions, client approval, execution and transaction status for this project."
      />
      <QueryPanel status={status} error={error} onRetry={() => void retry()} loadingMessage="Loading payments...">
        {data ? (
          <>
            {canManage && (
              <Card title="Request a payment" description="Create a new milestone payment instruction. Requires a verified beneficiary and an active payment agreement.">
                <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-4">
                  <Field label="Amount (minor units)">
                    <input
                      required
                      type="number"
                      min="0"
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={createAmount}
                      onChange={(e) => setCreateAmount(e.target.value)}
                    />
                  </Field>
                  <Field label="Idempotency key">
                    <input
                      required
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 font-mono focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={createKey}
                      onChange={(e) => setCreateKey(e.target.value)}
                    />
                  </Field>
                  <Field label="Request fingerprint">
                    <input
                      required
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 font-mono focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={createFingerprint}
                      onChange={(e) => setCreateFingerprint(e.target.value)}
                    />
                  </Field>
                  <div className="col-span-4">
                    <Button type="submit" disabled={!createAmount || !createKey || !createFingerprint}>
                      Create payment instruction
                    </Button>
                    {createError && <p className="mt-2 text-sm text-red-700">{createError}</p>}
                  </div>
                </form>
              </Card>
            )}

            <Card title="Payment instructions" description={data.length === 0 ? "No payment instructions have been created for this project." : undefined}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="border-b border-stone-200">
                      <th className="pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-500">Id</th>
                      <th className="pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-500">Status</th>
                      <th className="pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-500">Amount</th>
                      <th className="pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-500">Currency</th>
                      <th className="pb-3 text-xs font-semibold uppercase tracking-[0.08em] text-stone-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {data.map((payment) => {
                      const tone = toneFor(payment.status);
                      const action = pendingActions.get(payment.id);
                      const busy = Boolean(action);
                      return (
                        <tr key={payment.id} className="group">
                          <td className="pb-3 font-mono text-xs text-stone-900">{payment.id}</td>
                          <td className="pb-3">
                            <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold leading-4`} style={{ backgroundColor: `${tone.color}10`, color: tone.color }}>
                              {tone.label}
                            </span>
                          </td>
                          <td className="pb-3 font-mono text-xs text-stone-900">{payment.amountMinor}</td>
                          <td className="pb-3 font-mono text-xs text-stone-900">{payment.currency}</td>
                          <td className="pb-3">
                            <div className="flex gap-2">
                              {canManage && payment.status === "DRAFT" && (
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleAction(payment, "approve")}
                                >
                                  {busy ? "…" : "Approve"}
                                </Button>
                              )}
                              {canManage && payment.status === "APPROVED" && (
                                <Button
                                  variant="primary"
                                  size="sm"
                                  disabled={busy}
                                  onClick={() => void handleAction(payment, "submit")}
                                >
                                  {busy ? "…" : "Submit"}
                                </Button>
                              )}
                              {canManage && (payment.status === "APPROVED" || payment.status === "SUBMITTED") && (
                                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void handleAction(payment, "cancel")}>
                                  Cancel
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {data.length === 0 && <p className="text-sm text-stone-500">No payment instructions.</p>}
            </Card>
          </>
        ) : null}
      </QueryPanel>
    </PageContainer>
  );
}
