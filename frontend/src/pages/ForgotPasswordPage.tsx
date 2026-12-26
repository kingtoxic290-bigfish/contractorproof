import { FormEvent, useId, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { useDocumentTitle } from "../hooks/useDocumentTitle";

const FIELD_CLASSES =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary";

export function ForgotPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);

  useDocumentTitle("common.pageTitles.forgotPassword");

  const errorId = useId();
  const emailErrorId = useId();

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (!email.trim()) {
      next.email = t("auth.validation.emailRequired");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = t("auth.validation.emailInvalid");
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
    setPending(true);
    try {
      const response = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || t("auth.forgotPassword.requestFailed"));
      }
      setSubmitted(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("auth.forgotPassword.requestFailed"));
    } finally {
      setPending(false);
    }
  }

  if (submitted) {
    return (
      <div>
        <header className="mb-8">
          <h1 className="font-serif text-2xl leading-tight text-stone-900">
            {t("auth.forgotPassword.checkEmailTitle")}
          </h1>
          <p className="mt-1 text-sm leading-6 text-stone-600">
            {t("auth.forgotPassword.checkEmailDescription")}
          </p>
        </header>

        <div className="rounded-md border border-stone-200 bg-stone-50 px-4 py-4 text-sm text-stone-700">
          <p>{t("auth.forgotPassword.emailSent", { email })}</p>
          <p className="mt-2">{t("auth.forgotPassword.checkSpam")}</p>
        </div>

        <Button
          className="mt-6 w-full"
          variant="secondary"
          onClick={() => navigate("/login")}
        >
          {t("auth.forgotPassword.backToSignIn")}
        </Button>
      </div>
    );
  }

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-2xl leading-tight text-stone-900">
          {t("auth.forgotPassword.title")}
        </h1>
        <p className="mt-1 text-sm leading-6 text-stone-600">
          {t("auth.forgotPassword.description")}
        </p>
      </header>

      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-stone-800">{t("auth.email")}</span>
          <input
            className={FIELD_CLASSES}
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? emailErrorId : undefined}
            disabled={pending}
          />
          {fieldErrors.email ? (
            <span id={emailErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
              {fieldErrors.email}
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
          {pending ? t("auth.forgotPassword.sending") : t("auth.forgotPassword.sendLink")}
        </Button>
      </form>

      <button
        type="button"
        className="mt-5 w-full text-sm font-medium text-stone-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        onClick={() => navigate("/login")}
        disabled={pending}
      >
        {t("common.alreadyHaveAccount")}
      </button>
    </div>
  );
}