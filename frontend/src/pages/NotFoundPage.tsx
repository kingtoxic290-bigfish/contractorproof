import { FileQuestion } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { PageHeader } from "../components/ui/PageHeader";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import { useTranslation } from "react-i18next";

/**
 * Shown when a URL does not match any route.
 *
 * It reports only what is known: the address does not correspond to a screen in
 * this application. It never guesses at a replacement record and never implies
 * that a record exists.
 */
export function NotFoundPage() {
  const { user } = useAuth();
  const { t } = useTranslation();

  useDocumentTitle("common.pageTitles.pageNotFound");

  return (
    <section className="space-y-6">
      <PageHeader
        title={t("common.pageNotFound")}
        description={t("common.pageNotFoundDescription")}
        icon={FileQuestion}
      />
      <Card>
        <p className="text-sm leading-6 text-stone-700">
          {t("common.nothingLoadedForAddress")}
        </p>
        <div className="mt-4 flex flex-wrap gap-4 text-sm">
          {user ? (
            <Link
              to="/dashboard"
              className="font-semibold text-ms-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              {t("common.returnToDashboard")}
            </Link>
          ) : null}
          <Link
            to="/verify"
            className="font-semibold text-ms-primary underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          >
            {t("common.publicVerification")}
          </Link>
        </div>
      </Card>
    </section>
  );
}