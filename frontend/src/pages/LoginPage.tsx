import { FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../components/ui/Button";
import { useAuth } from "../hooks/useAuth";
import { useDocumentTitle } from "../hooks/useDocumentTitle";
import type { Role } from "../types/roles";

const REGISTER_ROLES: Role[] = ["CLIENT", "CONTRACTOR"];

const FIELD_CLASSES =
  "w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm text-stone-900 placeholder:text-stone-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary";

/**
 * Public entry point for authentication.
 *
 * Client-side validation only reports that a field is missing or malformed; the
 * service remains the authority on whether an account may be created or used.
 * Errors are shown as a single alert associated with the form.
 */
export function LoginPage() {
  const { t } = useTranslation();
  const { login, register, status, message } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<Role>("CONTRACTOR");
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const pending = status === "AUTHENTICATING";

  useDocumentTitle(mode === "login" ? "common.pageTitles.signIn" : "common.pageTitles.createAccount");

  const errorId = useId();
  const nameErrorId = useId();
  const emailErrorId = useId();
  const passwordErrorId = useId();

  function validate(): boolean {
    const next: Record<string, string> = {};
    if (mode === "register" && !fullName.trim()) {
      next.fullName = t("auth.validation.fullNameRequired");
    }
    if (!email.trim()) {
      next.email = t("auth.validation.emailRequired");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = t("auth.validation.emailInvalid");
    }
    if (!password) {
      next.password = t("auth.validation.passwordRequired");
    } else if (mode === "register" && password.length < 8) {
      next.password = t("auth.validation.passwordMinLength");
    }
    setFieldErrors(next);
    return Object.keys(next).length === 0;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!validate()) {
      return;
    }
    try {
      if (mode === "login") {
        await login({ email, password });
      } else {
        await register({ email, password, fullName, role });
      }
    } catch {
      setFormError(mode === "login" ? null : message);
    }
  }

  const visibleError = formError ?? message;

  return (
    <div>
      <header className="mb-8">
        <h1 className="font-serif text-2xl leading-tight text-stone-900">
          {mode === "login" ? t("auth.signIn") : t("auth.createAccount")}
        </h1>
        <p className="mt-1 text-sm leading-6 text-stone-600">
          {t("auth.accessBasedOnRole")}
        </p>
      </header>

      <form className="space-y-5" onSubmit={onSubmit} noValidate>
        {mode === "register" ? (
          <>
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-stone-800">{t("auth.fullName")}</span>
              <input
                className={FIELD_CLASSES}
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                required
                aria-invalid={Boolean(fieldErrors.fullName)}
                aria-describedby={fieldErrors.fullName ? nameErrorId : undefined}
              />
              {fieldErrors.fullName ? (
                <span id={nameErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
                  {fieldErrors.fullName}
                </span>
              ) : null}
            </label>
            <label className="block text-sm">
              <span className="mb-1.5 block font-medium text-stone-800">{t("auth.role")}</span>
              <select
                className={FIELD_CLASSES}
                value={role}
                onChange={(event) => setRole(event.target.value as Role)}
              >
                {REGISTER_ROLES.map((value) => (
                  <option key={value} value={value}>
                    {value.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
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
          />
          {fieldErrors.email ? (
            <span id={emailErrorId} className="mt-1.5 block text-xs font-medium text-red-800">
              {fieldErrors.email}
            </span>
          ) : null}
        </label>
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-stone-800">{t("auth.password")}</span>
          <div className="relative">
            <input
              className={`${FIELD_CLASSES} pr-10`}
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
              minLength={8}
              aria-invalid={Boolean(fieldErrors.password)}
              aria-describedby={fieldErrors.password ? passwordErrorId : undefined}
            />
            <button
              type="button"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-500 hover:text-stone-700 focus:outline-none focus:ring-2 focus:ring-ms-primary focus:ring-offset-2 rounded"
              onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? t("auth.hidePassword") : t("auth.showPassword")}
              aria-pressed={showPassword}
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
        {visibleError ? (
          <p
            role="alert"
            id={errorId}
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-900"
          >
            {visibleError}
          </p>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending} aria-busy={pending}>
          {pending
            ? mode === "login"
              ? t("auth.signingIn")
              : t("auth.creatingAccount")
            : mode === "login"
            ? t("auth.signIn")
            : t("auth.createAccount")}
        </Button>
      </form>
      <button
        type="button"
        className="mt-5 w-full text-sm font-medium text-stone-700 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
        onClick={() => {
          setMode(mode === "login" ? "register" : "login");
          setFormError(null);
          setFieldErrors({});
        }}
      >
        {mode === "login" ? t("common.needAccount") : t("common.alreadyHaveAccount")}
      </button>
    </div>
  );
}