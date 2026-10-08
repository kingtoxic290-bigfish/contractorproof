import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { PageHeader } from "../../../components/ui/PageHeader";
import { Button } from "../../../components/ui/Button";
import { resolveInvitation, acceptInvitation, rejectInvitation, createAccountFromInvitation } from "../api/invitationsApi";
import type { InvitationResolution, PublicProjectInvitation } from "../../../types/invitations";

function InvitationStatusBadge({ status }: { status: string }) {
  const tone = {
    PENDING: "bg-amber-50 text-amber-900 border-amber-200",
    ACCEPTED: "bg-emerald-50 text-emerald-900 border-emerald-200",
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
  const { token } = useParams<{ token: string }>();
  const [resolution, setResolution] = useState<InvitationResolution | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [showAccountCreation, setShowAccountCreation] = useState(false);
  const [currentInvitation, setCurrentInvitation] = useState<PublicProjectInvitation | null>(null);

  useEffect(() => {
    if (!token) {
      setError("Invalid invitation link.");
      setLoading(false);
      return;
    }

    resolveInvitation(token)
      .then((result) => {
        setResolution(result);
        setCurrentInvitation(result.invitation);
      })
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "The invitation could not be loaded.");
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
      setError(cause instanceof Error ? cause.message : "The invitation could not be accepted.");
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
      setError(cause instanceof Error ? cause.message : "The invitation could not be rejected.");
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
      setError(cause instanceof Error ? cause.message : "Account creation failed.");
    } finally {
      setActionLoading(false);
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-stone-600">Loading invitation...</p>
      </div>
    );
  }

  if (error && !currentInvitation && !resolution) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Invitation" description="The invitation could not be loaded." />
          <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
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
          <PageHeader title="Invitation" description="This invitation link is not valid." />
          <p className="text-sm text-stone-600">
            The invitation link you used is invalid or has already been used. Please contact the client who sent the invitation.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
          </Link>
        </Card>
      </div>
    );
  }

  if (resolution.isExpired || invitation.status === "EXPIRED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Invitation Expired" description="This invitation has expired." />
          <p className="text-sm text-stone-600">
            The invitation to <strong>{invitation.projectName}</strong> expired on{" "}
            {new Date(invitation.expiresAt).toLocaleDateString()}.
          </p>
          <p className="mt-2 text-sm text-stone-600">
            Please contact the client to request a new invitation.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "ACCEPTED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Invitation Accepted" description="This invitation has already been accepted." />
          <p className="text-sm text-stone-600">
            The invitation to <strong>{invitation.projectName}</strong> has already been accepted.
          </p>
          {invitation.projectId ? (
            <Link
              to={`/projects/${encodeURIComponent(invitation.projectId)}`}
              className="mt-4 inline-flex items-center rounded-md bg-[#0f3d3a] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0d3331] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
            >
              Continue to project
            </Link>
          ) : null}
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "REJECTED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Invitation Rejected" description="This invitation has been rejected." />
          <p className="text-sm text-stone-600">
            The invitation to <strong>{invitation.projectName}</strong> has been rejected.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
          </Link>
        </Card>
      </div>
    );
  }

  if (invitation.status === "CANCELLED") {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Invitation Cancelled" description="This invitation has been cancelled." />
          <p className="text-sm text-stone-600">
            The invitation to <strong>{invitation.projectName}</strong> has been cancelled.
          </p>
          <Link to="/" className="mt-4 inline-flex items-center text-sm font-medium text-teal-900 underline underline-offset-2">
            Go to ContractorProof
          </Link>
        </Card>
      </div>
    );
  }

  if (showAccountCreation) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Card className="max-w-md">
          <PageHeader title="Create ContractorProof Account" description="Accept the invitation by creating an account." />
          <p className="mb-4 text-sm text-stone-600">
            You have been invited to <strong>{invitation.projectName}</strong> by <strong>{invitation.invitedByName}</strong>.
          </p>
          <p className="mb-4 text-sm text-stone-600">
            Create an account to accept the invitation. Your email will be linked to this invitation.
          </p>
          <CreateAccountForm email={invitation.email} onSubmit={handleCreateAccount} loading={actionLoading} error={error} />
        </Card>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center">
      <Card className="max-w-md">
        <PageHeader title="Project Invitation" description="You have been invited to a project." />
        <div className="space-y-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Project</p>
            <p className="text-lg font-medium text-stone-900">{invitation.projectName}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Client</p>
            <p className="text-lg font-medium text-stone-900">{invitation.invitedByName}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Contractor</p>
            <p className="text-lg font-medium text-stone-900">{invitation.contractorLegalName}</p>
            {invitation.contractorCrbRegistrationNumber ? (
              <p className="font-mono text-sm text-stone-700">CRB {invitation.contractorCrbRegistrationNumber}</p>
            ) : null}
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Invitation</p>
            <InvitationStatusBadge status={invitation.status} />
          </div>
          {error ? (
            <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          ) : null}
          <div className="flex gap-3">
            <Button onClick={handleAccept} disabled={actionLoading || !resolution.canAccept}>
              {actionLoading ? "Processing..." : "Accept Invitation"}
            </Button>
            <Button variant="secondary" onClick={handleReject} disabled={actionLoading || !resolution.canReject}>
              {actionLoading ? "Processing..." : "Reject Invitation"}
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
}: {
  email: string;
  onSubmit: (password: string) => void;
  loading: boolean;
  error: string | null;
}) {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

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
        <label className="mb-1 block text-sm font-medium text-stone-800">Email</label>
        <input type="email" value={email} readOnly className="w-full rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm text-stone-700" />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-stone-800" htmlFor="invitation-password">
          Password
        </label>
        <input
          id="invitation-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
          minLength={8}
          required
        />
      </div>
      <div>
        <label className="mb-1 block text-sm font-medium text-stone-800" htmlFor="invitation-confirm-password">
          Confirm Password
        </label>
        <input
          id="invitation-confirm-password"
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          className="w-full rounded-md border border-stone-300 bg-white px-3 py-2 text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
          minLength={8}
          required
        />
      </div>
      {password !== confirmPassword && confirmPassword ? (
        <p className="text-sm text-red-700">Passwords do not match.</p>
      ) : null}
      {error ? (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      <Button type="submit" disabled={loading || password !== confirmPassword || password.length < 8}>
        {loading ? "Creating Account..." : "Create Account"}
      </Button>
    </form>
  );
}
