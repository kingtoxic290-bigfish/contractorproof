import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../../components/ui/Card";
import { Button } from "../../../components/ui/Button";
import { createProjectInvitation, listProjectInvitations, resendProjectInvitation } from "../api/invitationsApi";
import type { PublicProjectInvitation } from "../../../types/invitations";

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

export function ProjectInvitationPanel({
  projectId,
  contractorId,
  contractorName,
}: {
  projectId: string;
  contractorId: string;
  contractorName: string;
}) {
  const [invitations, setInvitations] = useState<PublicProjectInvitation[]>([]);
  const [contractorEmail, setContractorEmail] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    listProjectInvitations(projectId)
      .then(setInvitations)
      .catch((cause) => {
        setError(cause instanceof Error ? cause.message : "Invitations could not be loaded.");
      })
      .finally(() => setLoading(false));
  }, [projectId]);

  async function handleResend(invitationId: string) {
    setResendingId(invitationId);
    setError(null);
    try {
      const result = await resendProjectInvitation(invitationId);
      setInvitations((current) =>
        current.map((inv) => (inv.id === invitationId ? result.invitation : inv)),
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The invitation could not be resent.");
    } finally {
      setResendingId(null);
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    const email = contractorEmail.trim();
    if (!email || loading || error) return;
    setSending(true);
    setError(null);
    setMessage(null);
    try {
      const existing = invitations.find((invitation) =>
        invitation.contractorId === contractorId &&
        (invitation.status === "PENDING" || invitation.status === "ACCEPTED"),
      );
      if (existing) {
        setMessage(existing.status === "PENDING"
          ? "An active invitation already exists for this contractor. No duplicate was created."
          : "This contractor has already accepted an invitation for this project.");
        return;
      }
      const created = await createProjectInvitation(projectId, { contractorId, email });
      setInvitations((current) => [created, ...current]);
      setMessage(`Invitation sent to ${created.email}.`);
      setContractorEmail("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The invitation could not be created.");
    } finally {
      setSending(false);
    }
  }

  if (loading) {
    return (
      <Card title="Invitations" className="!p-5">
        <p className="text-sm text-stone-600">Loading invitations...</p>
      </Card>
    );
  }

  return (
    <Card title="Invitations" className="!p-5">
      <p className="mb-3 text-sm text-stone-600">
        Contractor invitations for this project. Pending invitations can be resent if they expire.
      </p>
      {error ? (
        <div role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </div>
      ) : null}
      {invitations.length === 0 ? (
        <p className="text-sm text-stone-600">No invitations have been sent for this project.</p>
      ) : (
        <ul className="space-y-3">
          {invitations.map((invitation) => (
            <li key={invitation.id} className="rounded-md border border-stone-200 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-medium text-stone-900">
                    {invitation.contractorLegalName}
                    {invitation.contractorCrbRegistrationNumber ? (
                      <span className="ml-2 font-mono text-xs text-stone-600">
                        CRB {invitation.contractorCrbRegistrationNumber}
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-stone-600">
                    Invited by {invitation.invitedByName} · {new Date(invitation.createdAt).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <InvitationStatusBadge status={invitation.status} />
                  {invitation.status === "PENDING" && invitation.expiresAt ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={resendingId === invitation.id}
                      onClick={() => handleResend(invitation.id)}
                    >
                      {resendingId === invitation.id ? "Resending..." : "Resend"}
                    </Button>
                  ) : null}
                </div>
              </div>
              {invitation.status === "PENDING" && invitation.expiresAt ? (
                <p className="mt-1 text-xs text-stone-600">
                  Expires {new Date(invitation.expiresAt).toLocaleDateString()}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      <form className="mt-5 border-t border-stone-200 pt-4" onSubmit={(event) => void handleCreate(event)}>
        <h3 className="text-sm font-semibold text-stone-900">Invite contractor</h3>
        <p className="mt-1 text-sm text-stone-600">
          Send the existing project invitation to {contractorName}. They can accept or reject it from the invitation link.
        </p>
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-end">
          <label className="block min-w-0 flex-1 text-sm" htmlFor={`project-invitation-email-${projectId}`}>
            <span className="mb-1 block font-medium text-stone-800">Contractor account email</span>
            <input
              id={`project-invitation-email-${projectId}`}
              type="email"
              required
              autoComplete="email"
              value={contractorEmail}
              onChange={(event) => setContractorEmail(event.target.value)}
              className="w-full rounded-md border border-stone-300 bg-white px-3 py-2"
            />
          </label>
          <Button type="submit" disabled={sending || loading || Boolean(error) || !contractorEmail.trim()}>
            {sending ? "Sending invitation..." : "Invite Contractor"}
          </Button>
        </div>
        {message ? <p className="mt-3 text-sm font-medium text-ms-primary" role="status">{message}</p> : null}
        {message?.startsWith("Invitation sent") ? (
          <Link to={`/projects/${encodeURIComponent(projectId)}`} className="mt-2 inline-flex text-sm font-semibold text-ms-primary underline underline-offset-2">
            Continue to project
          </Link>
        ) : null}
      </form>
    </Card>
  );
}
