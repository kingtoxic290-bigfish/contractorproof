import { FormEvent, useId, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const FIELD_CLASSES =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary";

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [success, setSuccess] = useState(false);

  useDocumentTitle("common.pageTitles.resetPassword");

  const errorId = useId();
  const passwordErrorId = useId();
  const confirmPasswordErrorId = useId();

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!password) {
      next.password = t("auth.validation.passwordRequired");
    } else if (password.length < 8) {
      next.password = t("auth.validation.passwordMinLength");
    }
    if (!confirmPassword) {
      next.confirmPassword = t("auth.validation.confirmPasswordRequired");
    } else if (password !== confirmPassword) {
      next.confirmPassword = t("auth.validation.passwordsDoNotMatch");
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!validate()) {
      return;
    }
    if (!token) {
      setError(t("auth.resetPassword.invalidToken"));
      return;
    }
    setPending(true);
    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        if (response.status === 400 && data.code === "TOKEN_EXPIRED") {
          throw new Error(t("auth.resetPassword.tokenExpired"));
        }
        if (response.status === 400 && data.code === "TOKEN_USED") {
          throw new Error(t("auth.resetPassword.tokenUsed"));
        }
        if (response.status === 400 && data.code === "INVALID_TOKEN") {
          throw new Error(t("auth.resetPassword.invalidToken"));
        }
        throw new Error(data.message || t("auth.resetPassword.resetFailed"));
      }
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("auth.resetPassword.resetFailed"));
    } finally {
      setPending(false);
    }
  }

  if (success) {
    return (
      <div>
        <header className="mb-8">
          <h1 className="font-serif text-2xl leading-tight text-stone-900">
            {t("auth.resetPassword.successTitle")}
          </h1>
          <p className="mt-1 text-sm leading-6 text-stone-600">
            {t("auth.resetPassword.successDescription")}
          </p>
        </header>

        <div className="rounded-md border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
          <p>{t("auth.resetPassword.passwordUpdated")}</p>
        </div>

        <Button className="mt-6 w-full" onClick={() => navigate("/login")}>
          {t("auth.resetPassword.signInNow")}
        </Button>
      </div>
    );
  }

  if (!token) {
    return (
      <div>
        <header className="mb-8">
          <h1 className="font-serif text-2xl leading-tight text-stone-900">
            {t("auth.resetPassword.invalidTokenTitle")}
          </h1>
          <p className="mt-1 text-sm leading-6 text-stone-600">
            {t("auth.resetPassword.invalidTokenDescription")}
          </p>
        </header>

        <Button className="mt-6 w-full" variant="secondary" onClick={() => navigate("/forgot-password")}>
          {t("auth.resetPassword.requestNewLink")}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-2xl leading-tight text-stone-900">
          {t("auth.resetPassword.title")}
        </h1>
        <p className="mt-1 text-sm leading-6 text-stone-600">
          {t("auth.resetPassword.description")}
        </p>
      </header>

      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-stone-800">{t("auth.newPassword")}</span>
          <div className="relative">
            <input
              className={`${FIELD_CLASSES} pr-10`}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              required
              minLength={8}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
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
          {fieldErrors.password ? (
            <span id={passwordErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
              {fieldErrors.password}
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
          {pending ? t("auth.resetPassword.resetting") : t("auth.resetPassword.resetPassword")}
        </Button>
      </form>

      <button
        type="button"
        className="mt-5 w-full text-sm font-medium text-stone-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        onClick={() => navigate("/forgot-password")}
        disabled={pending}
      >
        {t("auth.resetPassword.requestNewLink")}
      </button>
    </div>
  );
}