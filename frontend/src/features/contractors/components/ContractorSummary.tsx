import { Card } from "../../../components/ui/Card";
import { Field, FieldGrid } from "../../../components/ui/Field";
import { formatDateTime } from "../../../utils/format";
import { useTranslation } from "react-i18next";
import type { PublicContractor } from "../types";

/**
 * Contractor result card.
 *
 * Discovery and assignment are client decisions, so this card shows only what a
 * client needs to identify the contractor and recognise their CRB registration:
 * the business name, the CRB Registration Number used as the discovery key, and
 * the registration detail the backend already recorded.
 *
 * Internal identifiers are deliberately not rendered. The contractor record id
 * is carried in the drill-down links instead of being printed as raw data, and
 * no internal user id, account email or storage field appears on the card.
 */
export function ContractorSummary({
  contractor,
  actions,
}: {
  contractor: PublicContractor;
  actions?: React.ReactNode;
}) {
  const { t } = useTranslation();
  const lastVerified = formatDateTime(contractor.crbLastVerifiedAt);

  return (
    <Card>
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">{t("contractors.recordLabel")}</p>
      <h3 className="break-words font-serif text-3xl font-semibold leading-snug text-stone-900">
        {contractor.legalName}
      </h3>
      <FieldGrid className="mt-4 border-t border-stone-200 pt-4">
        <Field label={t("contractors.crbRegistrationNumber")} mono>
          {contractor.crbRegistrationNumber ?? t("contractors.notProvided")}
        </Field>
        <Field label={t("contractors.recordedCrbStatus")}>
          {contractor.crbStatus ?? t("contractors.notChecked")}
        </Field>
        <Field label={t("contractors.category")}>{contractor.crbCategory ?? t("contractors.notProvided")}</Field>
        <Field label={t("contractors.contractorType")}>{contractor.crbType ?? t("contractors.notProvided")}</Field>
        <Field label={t("contractors.class")}>{contractor.crbClass ?? t("contractors.notProvided")}</Field>
        {lastVerified ? <Field label={t("contractors.crbLastVerified")}>{lastVerified}</Field> : null}
      </FieldGrid>
      {actions ? <div className="mt-4 flex flex-wrap gap-3">{actions}</div> : null}
    </Card>
  );
}