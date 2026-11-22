import type { PublicVerificationProof } from "../types";
import { useTranslation } from "react-i18next";

/** Displays only proof metadata returned alongside this verification result. */
export function BlockchainProof({ proof }: { proof: PublicVerificationProof | null }) {
  const { t } = useTranslation();
  const state = !proof
    ? t("verification.noProof")
    : proof.txHash && proof.blockNumber != null && proof.blockNumber > 0
      ? t("verification.confirmed")
      : t("verification.pending");

  return (
    <div className="rounded-md border border-stone-200 bg-stone-50 px-3 py-3">
      <h3 className="text-lg font-semibold text-stone-900">{t("verification.blockchainProof")}</h3>
      <p className="mt-1 text-lg font-semibold text-stone-900">{t("verification.status")}: {state}</p>
      <p className="mt-2 text-sm text-stone-600">
        {state === t("verification.noProof")
          ? t("verification.noProofAvailable")
          : state === t("verification.confirmed")
            ? t("verification.proofRecordedOnBlockchain")
            : t("verification.proofAwaitingConfirmation")}
      </p>
      {proof ? (
        <details className="mt-3 border-t border-stone-200 pt-3">
          <summary className="cursor-pointer text-sm font-medium text-stone-700">{t("verification.technicalAuditDetails")}</summary>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">{t("verification.event")}</dt>
            <dd className="mt-1 break-words text-stone-800">{proof.eventType}</dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">{t("verification.transactionHash")}</dt>
            <dd className="mt-1 break-all font-mono text-sm text-stone-800">
              {proof.txHash ?? t("verification.notProvided")}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="text-xs uppercase tracking-wide text-stone-500">{t("verification.blockNumber")}</dt>
            <dd className="mt-1 text-stone-800">{proof.blockNumber ?? t("verification.notConfirmed")}</dd>
          </div>
          <div className="min-w-0 sm:col-span-2">
            <dt className="text-xs uppercase tracking-wide text-stone-500">{t("verification.anchoredEvidenceHash")}</dt>
            <dd className="mt-1 break-all font-mono text-sm text-stone-800">
              {proof.evidenceHash ?? t("verification.notProvided")}
            </dd>
          </div>
          </dl>
        </details>
      ) : null}
    </div>
  );
}
