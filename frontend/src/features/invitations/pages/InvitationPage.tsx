import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Button } from "../../../components/ui/Button";
import { resolveInvitation, acceptInvitation, rejectInvitation, createAccountFromInvitation } from "../api/invitationsApi";
import type { InvitationResolution, PublicProjectInvitation } from "../../../types/invitations";
import { useDocumentTitle } from "../../../hooks/useDocumentTitle";
import { useTranslation } from "react-i18next";

function InvitationStatusBadge({ status }: { status: string }) {
  const tone = {
    PENDING: "bg-amber-50 text-amber-900 border-amber-200",
    ACCEPTED: "bg-ms-primary-soft text-ms-primary border-ms-primary-soft",
    REJECTED: "bg-red-50 text-red-900 border-red-200",
    EXPIRED: "bg-stone-50 text-stone-700 border-stone-200",
    CANCELLED: "bg-stone-50 text-stone-700 border-stone-200",
  }[status] ?? "bg-stone-50 text-stone-700 border-stone-200";

  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-1 text-xs font-medium ${tone}`}>
      {status}
    </span>
  );
}

export function InvitationPage() {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const [resolution, setResolution] = useState<InvitationResolution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [showAccountCreation, setShowAccountCreation] = useState(false);
  const [currentInvitation, setCurrentInvitation] = useState<PublicProjectInvitation | null>(null);

  useDocumentTitle("common.pageTitles.signIn");

  useEffect(() => {
    if (!token) {
      setError(t("invitations.invalidInvitationLink"));
      setLoading(false);
      return;
    }

    resolveInvitation(token)
      .then((result) => {
        setResolution(result);
        setCurrentInvitation(result.invitation);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : t("invitations.invitationCouldNotBeLoaded"));
      })
      .finally(() => setLoading(false));
  }, [token]);

  async function handleAccept() {
    if (!token) return;
    setActionLoading(true);
    setError(null);
    try {
      const result = await acceptInvitation(token);
      setResolution({
        ...resolution!,
        invitation: result.invitation,
        canAccept: false,
        canReject: false,
        isExpired: false,
        isInvalid: false,
        hasAccount: true,
        userRole: null,
      });
      setCurrentInvitation(result.invitation);
      if (result.needsAccount) {
        setShowAccountCreation(true);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("invitations.invitationCouldNotBeAccepted"));
    } finally {
      setActionLoading(false);
    }
  }

  async function handleReject() {
    if (!token) return;
    setActionLoading(true);
    setError(null);
    try {
      const result = await rejectInvitation(token);
      setResolution({
        ...resolution!,
        invitation: result.invitation,
        canAccept: false,
        canReject: false,
        isExpired: false,
        isInvalid: false,
        hasAccount: false,
        userRole: null,
      });
      setCurrentInvitation(result.invitation);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("invitations.invitationCouldNotBeRejected"));
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCreateAccount(password: string) {
    if (!token) return;
    setActionLoading(true);
    setError(null);
    try {
      const result = await createAccountFromInvitation(token, password);
      localStorage.setItem("sessionToken", result.token);
      window.location.href = "/dashboard";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("invitations.accountCreationFailed"));
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-stone-600">{t("invitations.loadingInvitation")}</p>
      </div>
    );
  }

  if (error && !currentInvitation && !resolution) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitation")} description={t("invitations.invitationCouldNotBeLoaded")} />
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (!resolution || !currentInvitation) {
    return null;
  }

  const invitation = currentInvitation;

  if (resolution.isInvalid) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitation")} description={t("invitations.invitationLinkNotValid")} />
          <p className="text-sm text-stone-600">
            {t("invitations.invalidOrAlreadyUsed")}
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (resolution.isExpired || invitation.status === "EXPIRED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitationExpired")} description={t("invitations.thisInvitationHasExpired")} />
          <p className="text-sm text-stone-600">
            {t("invitations.invitationTo")} <strong>{invitation.projectName}</strong> {t("invitations.expiredOn")} {" "}
            {new Date(invitation.expiresAt).toLocaleDateString()}.
          </p>
          <p className="mt-2 text-sm text-stone-600">
            {t("invitations.contactClientForNewInvitation")}
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "ACCEPTED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitationAccepted")} description={t("invitations.thisInvitationAlreadyAccepted")} />
          <p className="text-sm text-stone-600">
            {t("invitations.invitationTo")} <strong>{invitation.projectName}</strong> {t("invitations.hasAlreadyBeenAccepted")}.
          </p>
          {invitation.projectId ? (
            <Link
              to={`/projects/${encodeURIComponent(invitation.projectId)}`}
              className="mt-4 inline-flex items-center rounded-md bg-ms-primary px-4 py-2 text-sm font-semibold text-white hover:bg-ms-primary-deep focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            >
              {t("invitations.continueToProject")}
            </Link>
          ) : null}
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "REJECTED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitationRejected")} description={t("invitations.thisInvitationHasBeenRejected")} />
          <p className="text-sm text-stone-600">
            {t("invitations.invitationTo")} <strong>{invitation.projectName}</strong> {t("invitations.hasBeenRejected")}.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "CANCELLED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.invitationCancelled")} description={t("invitations.thisInvitationHasBeenCancelled")} />
          <p className="text-sm text-stone-600">
            {t("invitations.invitationTo")} <strong>{invitation.projectName}</strong> {t("invitations.hasBeenCancelled")}.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-ms-primary underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary">
            {t("invitations.goToMjengoSmart")}
          </Link>
        </Card>
      </div>
    );
  }

  if (showAccountCreation) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title={t("invitations.createAccountTitle")} description={t("invitations.createAccountDescription")} />
          <p className="mb-4 text-sm text-stone-600">
            {t("invitations.youHaveBeenInvitedTo")} <strong>{invitation.projectName}</strong> {t("invitations.by")} <strong>{invitation.invitedByName}</strong>.
          </p>
          <p className="mb-4 text-sm text-stone-600">
            {t("invitations.createAccountToAccept")}
          </p>
          <CreateAccountForm email={invitation.email} onSubmit={handleCreateAccount} loading={actionLoading} error={error} t={t} />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <Card className="max-w-md">
        <PageHeader title={t("invitations.projectInvitation")} description={t("invitations.youHaveBeenInvitedToProject")} />
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("invitations.project")}</p>
            <p className="text-lg font-medium text-stone-900">{invitation.projectName}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("invitations.client")}</p>
            <p className="text-lg font-medium text-stone-900">{invitation.invitedByName}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("invitations.contractor")}</p>
            <p className="text-lg font-medium text-stone-900">{invitation.contractorLegalName}</p>
            {invitation.contractorCrbRegistrationNumber ? (
              <p className="font-mono text-sm text-stone-700">CRB {invitation.contractorCrbRegistrationNumber}</p>
            ) : null}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">{t("invitations.invitation")}</p>
            <InvitationStatusBadge status={invitation.status} />
          </div>
          {error ? (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}
          <div className="flex gap-3">
            <Button onClick={handleAccept} disabled={actionLoading || !resolution.canAccept}>
              {actionLoading ? t("invitations.processing") : t("invitations.acceptInvitation")}
            </Button>
            <Button variant="secondary" onClick={handleReject} disabled={actionLoading || !resolution.canReject}>
              {actionLoading ? t("invitations.processing") : t("invitations.rejectInvitation")}
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}

function CreateAccountForm({
  email,
  onSubmit,
  loading,
  error,
  t,
}: {
  email: string;
  onSubmit: (password: string) => void;
  loading: boolean;
  error: string | null;
  t: (key: string) => string;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (password !== confirmPassword) {
      return;
    }
    onSubmit(password);
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <div>
        <label className="mb-1 block text-sm font-medium text-stone-800">{t("invitations.email")}</label>
        <input type="email" value={email} readOnly className="w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-700" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-stone-800" htmlFor="invitation-password">
          {t("invitations.password")}
        </label>
        <div className="relative">
          <input
            id="invitation-password"
            type={showPassword ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm pr-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
            minLength={8}
            required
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
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-stone-800" htmlFor="invitation-confirm-password">
          {t("invitations.confirmPassword")}
        </label>
        <input
          id="invitation-confirm-password"
          type={showPassword ? "text" : "password"}
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ms-primary"
          minLength={8}
          required
        />
      </div>
      {password !== confirmPassword && confirmPassword ? (
        <p className="text-sm text-red-700">{t("invitations.passwordsDoNotMatch")}</p>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      <Button type="submit" disabled={loading || password !== confirmPassword || password.length < 8}>
        {loading ? t("invitations.creatingAccount") : t("invitations.createAccount")}
      </Button>
    </form>
  );
}
