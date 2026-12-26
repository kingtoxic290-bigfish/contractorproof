import { FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PageHeader } from "../../components/ui/PageHeader";
import { useAuth } from "../../hooks/useAuth";
import { useDocumentTitle } from "../../hooks/useDocumentTitle";

const FIELD_CLASSES =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary";

export function AccountSettingsPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);

  useDocumentTitle("common.pageTitles.settings");

  const errorId = useId();
  const currentPasswordErrorId = useId();
  const newPasswordErrorId = useId();
  const confirmPasswordErrorId = useId();

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!currentPassword) {
      next.currentPassword = t("auth.validation.currentPasswordRequired");
    }
    if (!newPassword) {
      next.newPassword = t("auth.validation.newPasswordRequired");
    } else if (newPassword.length < 8) {
      next.newPassword = t("auth.validation.passwordMinLength");
    }
    if (!confirmPassword) {
      next.confirmPassword = t("auth.validation.confirmPasswordRequired");
    } else if (newPassword !== confirmPassword) {
      next.confirmPassword = t("auth.validation.passwordsDoNotMatch");
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setSuccess(false);
    if (!validate()) {
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-CSRF-Token": localStorage.getItem("csrfToken") || "",
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 401) {
          throw new Error(t("auth.changePassword.incorrectCurrentPassword"));
        }
        throw new Error(data.message || t("auth.changePassword.changeFailed"));
      }
      setSuccess(true);
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("auth.changePassword.changeFailed"));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="max-w-xl">
      <PageHeader
        title={t("auth.changePassword.title")}
        description={t("auth.changePassword.description")}
      />

      <Card>
        {success ? (
          <div className="rounded-md border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
            <p className="font-medium text-stone-900">{t("auth.changePassword.successTitle")}</p>
            <p className="mt-1">{t("auth.changePassword.successDescription")}</p>
            <p className="mt-2 text-xs text-stone-500">{t("auth.changePassword.allSessionsRevoked")}</p>
          </div>
        ) : (
          <form className="space-y-5" onSubmit={onSubmit} noValidate>
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-stone-800">{t("auth.currentPassword")}</span>
              <div className="relative">
                <input
                  className={`${FIELD_CLASSES} pr-10`}
                  type={showPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                  required
                  aria-invalid={Boolean(fieldErrors.currentPassword)}
                  aria-describedby={fieldErrors.currentPassword ? currentPasswordErrorId : undefined}
                  disabled={pending}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-700 focus:outline-none focus:ring-2 focus:ring-ms-primary focus:ring-offset-2 rounded"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                  aria-pressed={showPassword}
                  disabled={pending}
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
              {fieldErrors.currentPassword ? (
                <span id={currentPasswordErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
                  {fieldErrors.currentPassword}
                </span>
              ) : null}
            </label>

            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-stone-800">{t("auth.newPassword")}</span>
              <div className="relative">
                <input
                  className={`${FIELD_CLASSES} pr-10`}
                  type={showPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  aria-invalid={Boolean(fieldErrors.newPassword)}
                  aria-describedby={fieldErrors.newPassword ? newPasswordErrorId : undefined}
                  disabled={pending}
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-700 focus:outline-none focus:ring-2 focus:ring-ms-primary focus:ring-offset-2 rounded"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
                  aria-pressed={showPassword}
                  disabled={pending}
                >
                  {showPassword ? (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                    </svg>
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                    </svg>
                  )}
                </button>
              </div>
              {fieldErrors.newPassword ? (
                <span id={newPasswordErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
                  {fieldErrors.newPassword}
                </span>
              ) : null}
            </label>

            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-stone-800">{t("auth.confirmPassword")}</span>
              <input
                className={FIELD_CLASSES}
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                required
                minLength={8}
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={fieldErrors.confirmPassword ? confirmPasswordErrorId : undefined}
                disabled={pending}
              />
              {fieldErrors.confirmPassword ? (
                <span id={confirmPasswordErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
                  {fieldErrors.confirmPassword}
                </span>
              ) : null}
            </label>

            {error ? (
              <p
                role="alert"
                id={errorId}
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
              >
                {error}
              </p>
            ) : null}

            <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
              {pending ? t("auth.changePassword.changing") : t("auth.changePassword.changePassword")}
            </Button>
          </form>
        )}
      </Card>

      {user && (
        <Card className="mt-6">
          <PageHeader
            title={t("auth.changePassword.accountInfoTitle")}
            description={t("auth.changePassword.accountInfoDescription")}
          />
          <dl className="space-y-3 text-sm">
            <div className="flex justify-between">
              <dt className="text-stone-600">{t("auth.fullName")}</dt>
              <dd className="font-medium text-stone-900">{user.fullName}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-stone-600">{t("auth.email")}</dt>
              <dd className="font-medium text-stone-900">{user.email}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-stone-600">{t("auth.role")}</dt>
              <dd className="font-medium text-stone-900">{t(`roles.${user.role}`)}</dd>
            </div>
          </dl>
        </Card>
      )}
    </div>
  );
}