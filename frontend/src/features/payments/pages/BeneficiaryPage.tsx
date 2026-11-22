import { useState } from "react";
import { useParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { Card } from "../../../components/ui/Card";
import { Field, FieldGrid } from "../../../components/ui/Field";
import { PageContainer } from "../../../components/ui/PageContainer";
import { PageHeader } from "../../../components/ui/PageHeader";
import { QueryPanel } from "../../shared/QueryPanel";
import { useAsyncResource } from "../../shared/useAsyncResource";
import { createBeneficiary, getBeneficiary, verifyBeneficiary } from "../api/beneficiaryApi";
import { useAuth } from "../../../hooks/useAuth";

type StatusTone = { color: string; label: string };

const STATUS_TONE: Record<string, StatusTone> = {
  PENDING: { color: "#6b7280", label: "Pending verification" },
  VERIFIED: { color: "#0f766e", label: "Verified and active" },
  SUSPENDED: { color: "#b91c1c", label: "Suspended" },
  REJECTED: { color: "#b91c1c", label: "Rejected" },
};

export function BeneficiaryPage() {
  const { contractorId } = useParams<{ contractorId: string }>();
  const { hasRole, user } = useAuth();
  const isContractor = hasRole("CONTRACTOR") && user?.id === contractorId;

  const { status, data, error, retry } = useAsyncResource(
    () => getBeneficiary(contractorId ?? "").then((r) => r.data.beneficiary),
    Boolean(contractorId),
  );

  const [registerBank, setRegisterBank] = useState("");
  const [registerAccount, setRegisterAccount] = useState("");
  const [registerHolder, setRegisterHolder] = useState("");
  const [registerError, setRegisterError] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const tone = data?.status ? STATUS_TONE[data.status] : STATUS_TONE.PENDING;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError(null);
    try {
      await createBeneficiary(contractorId ?? "", {
        bankName: registerBank,
        accountNumber: registerAccount,
        accountHolder: registerHolder,
      });
      setRegisterBank("");
      setRegisterAccount("");
      setRegisterHolder("");
      void retry();
    } catch (cause) {
      setRegisterError(cause instanceof Error ? cause.message : "Registration failed.");
    }
  };

  const handleVerify = async (method: "MANUAL" | "BANK_API" | "DOCUMENT") => {
    if (!data?.id) return;
    setVerifying(true);
    setVerifyError(null);
    try {
      await verifyBeneficiary(data.id, { status: "VERIFIED", method });
      void retry();
    } catch (cause) {
      setVerifyError(cause instanceof Error ? cause.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <PageContainer>
      <PageHeader
        title="Bank Beneficiary"
        description="Registered bank account used to receive milestone payments. Only verified, active beneficiaries may receive payments."
      />
      <QueryPanel status={status} error={error} onRetry={() => void retry()} loadingMessage="Loading beneficiary record...">
        {data ? (
          <>
            <Card title="Registered beneficiary" description={data.status === "VERIFIED" ? "This account is verified and may receive payments." : "This account is not yet verified and cannot receive payments."}>
              <FieldGrid>
                <Field label="Bank name">{data.bankName}</Field>
                <Field label="Account number">{data.accountNumber}</Field>
                <Field label="Account holder">{data.accountHolder}</Field>
                <Field label="Status">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-xs font-semibold leading-4`} style={{ backgroundColor: `${tone.color}10`, color: tone.color }}>
                    {tone.label}
                  </span>
                </Field>
                {data.verifiedAt ? <Field label="Verified at">{new Date(data.verifiedAt).toLocaleString()}</Field> : null}
                {data.verificationMethod ? <Field label="Verification method">{data.verificationMethod}</Field> : null}
              </FieldGrid>
            </Card>

            {isContractor && data.status !== "VERIFIED" && (
              <Card title="Register bank account" description="Enter the bank account that payments should be sent to. This does not connect to a real bank and no money is moved.">
                <form onSubmit={handleRegister} className="grid gap-3 sm:grid-cols-3">
                  <Field label="Bank name">
                    <input
                      required
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={registerBank}
                      onChange={(e) => setRegisterBank(e.target.value)}
                    />
                  </Field>
                  <Field label="Account number">
                    <input
                      required
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={registerAccount}
                      onChange={(e) => setRegisterAccount(e.target.value)}
                    />
                  </Field>
                  <Field label="Account holder">
                    <input
                      required
                      className="block w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ms-primary)]"
                      value={registerHolder}
                      onChange={(e) => setRegisterHolder(e.target.value)}
                    />
                  </Field>
                  <div className="col-span-3">
                    <Button type="submit">Register beneficiary</Button>
                    {registerError && <p className="mt-2 text-sm text-red-700">{registerError}</p>}
                  </div>
                </form>
              </Card>
            )}

            {data.status !== "VERIFIED" && (
              <Card title="Verify beneficiary" description="Verification confirms the bank account is valid before payments can be sent. In development this is a manual verification step.">
                <p className="text-sm text-stone-600 mb-3">Only an authorised user (client, auditor, consultant engineer, procurement officer or admin) may verify.</p>
                <div className="flex gap-2">
                  <Button variant="secondary" size="sm" disabled={verifying} onClick={() => void handleVerify("MANUAL")}>
                    {verifying ? "Verifying…" : "Mark verified (manual)"}
                  </Button>
                  {verifyError && <p className="mt-2 text-sm text-red-700">{verifyError}</p>}
                </div>
              </Card>
            )}
          </>
        ) : null}
      </QueryPanel>
    </PageContainer>
  );
}
