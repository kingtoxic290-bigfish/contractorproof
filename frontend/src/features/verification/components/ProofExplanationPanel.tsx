import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../../components/ui/Button";
import type { PublicVerification } from "../types";

export function ProofExplanationPanel({
  result,
  projectName,
  milestoneName,
  evidenceName,
  attestationSummary,
  blockchainStatus,
}: {
  result: PublicVerification;
  projectName?: string;
  milestoneName?: string;
  evidenceName?: string;
  attestationSummary?: string;
  blockchainStatus?: string;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);

  const proofSummary = (() => {
    if (blockchainStatus) {
      const normalized = blockchainStatus.toLowerCase();
      if (normalized.includes("confirm")) {
        return t("verification.blockchainConfirmed");
      }
      if (normalized.includes("pending")) {
        return t("verification.blockchainPending");
      }
      if (normalized.includes("not") || normalized.includes("unavailable")) {
        return t("verification.blockchainNotRecorded");
      }
    }
    return result.proof && result.proof.txHash && result.proof.blockNumber != null && result.proof.blockNumber > 0
      ? t("verification.blockchainConfirmed")
      : result.proof
        ? t("verification.blockchainPending")
        : t("verification.blockchainNotRecorded");
  })();
  const statusMeaning = t(`verification.status.${result.status}`) ?? t("verification.statusUnknown");
  const attestationSummaryText = (() => {
    if (!attestationSummary) {
      return t("verification.noAttestationRecorded");
    }
    const normalized = attestationSummary.toLowerCase();
    if (normalized.includes("approved")) {
      return t("verification.attestationApproved");
    }
    if (normalized.includes("rejected")) {
      return t("verification.attestationRejected");
    }
    if (normalized.includes("await") || normalized.includes("pending")) {
      return t("verification.attestationPending");
    }
    return attestationSummary;
  })();

  return (
    <div className="rounded-lg border border-ms-primary-soft bg-ms-primary-soft px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-semibold text-ms-primary">{t("verification.whyThisVerified")}</p>
        <Button variant="secondary" size="sm" onClick={() => setExpanded((current) => !current)}>
          {expanded ? t("verification.hideProofDetails") : t("verification.showProofDetails")}
        </Button>
      </div>

      {expanded ? (
        <div className="mt-4 space-y-4 text-sm text-stone-800">
          <ol className="space-y-3">
            <li>
              <p className="font-semibold text-stone-900">{t("verification.stepProject")}</p>
              <p className="mt-1 text-stone-700">
                {projectName || milestoneName
                  ? `${projectName ?? t("verification.unknownProject")}${milestoneName ? ` · ${milestoneName}` : ""}`
                  : t("verification.recordNotAvailable")}
              </p>
            </li>
            <li>
              <p className="font-semibold text-stone-900">{t("verification.stepEvidence")}</p>
              <p className="mt-1 break-all text-stone-700">
                {evidenceName ?? t("verification.recordNotAvailable")}
              </p>
              <p className="mt-1 break-all font-mono text-xs text-stone-700">
                {result.sha256 ?? t("verification.recordNotAvailable")}
              </p>
            </li>
            <li>
              <p className="font-semibold text-stone-900">{t("verification.stepReview")}</p>
              <p className="mt-1 text-stone-700">{attestationSummaryText}</p>
            </li>
            <li>
              <p className="font-semibold text-stone-900">{t("verification.stepBlockchain")}</p>
              <p className="mt-1 text-stone-700">{proofSummary}</p>
              {result.proof ? (
                <p className="mt-1 break-all font-mono text-xs text-stone-700">
                  {result.proof.txHash ?? t("verification.transactionNotRecorded")}
                </p>
              ) : null}
            </li>
            <li>
              <p className="font-semibold text-stone-900">{t("verification.stepResult")}</p>
              <p className="mt-1 text-stone-700">
                {result.status} — {statusMeaning}
              </p>
            </li>
          </ol>

          <p className="rounded-md border border-ms-primary-soft bg-white px-3 py-2 text-stone-700">
            {t("verification.note")}
          </p>
        </div>
      ) : null}
    </div>
  );
}
