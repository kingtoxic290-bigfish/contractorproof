import { apiRequest } from "../../../services/api/client";
import type { AcceptInvitationResponse, CreateAccountFromInvitationResponse, InvitationResolution, PublicProjectInvitation, RejectInvitationResponse } from "../../../types/invitations";

export async function createProjectInvitation(
  projectId: string,
  input: { contractorId: string; email: string },
): Promise<PublicProjectInvitation> {
  const payload = await apiRequest<{ data: { invitation: PublicProjectInvitation } }>(
    `/invitations/projects/${encodeURIComponent(projectId)}/invitations`,
    { method: "POST", body: input },
  );
  return payload.data.invitation;
}

export async function resolveInvitation(token: string): Promise<InvitationResolution> {
  const payload = await apiRequest<{ data: InvitationResolution }>(`/public/invitations/${encodeURIComponent(token)}`);
  return payload.data;
}

export async function acceptInvitation(token: string): Promise<AcceptInvitationResponse> {
  const payload = await apiRequest<{ data: AcceptInvitationResponse }>(`/public/invitations/${encodeURIComponent(token)}/accept`, {
    method: "POST",
  });
  return payload.data;
}

export async function rejectInvitation(token: string): Promise<RejectInvitationResponse> {
  const payload = await apiRequest<{ data: RejectInvitationResponse }>(`/public/invitations/${encodeURIComponent(token)}/reject`, {
    method: "POST",
  });
  return payload.data;
}

export async function createAccountFromInvitation(token: string, password: string): Promise<CreateAccountFromInvitationResponse> {
  const payload = await apiRequest<{ data: CreateAccountFromInvitationResponse }>(`/public/invitations/${encodeURIComponent(token)}/account`, {
    method: "POST",
    body: { password },
  });
  return payload.data;
}

export async function listProjectInvitations(projectId: string): Promise<PublicProjectInvitation[]> {
  const payload = await apiRequest<{ data: { invitations: PublicProjectInvitation[] } }>(`/invitations/projects/${encodeURIComponent(projectId)}/invitations`);
  return payload.data.invitations;
}

export async function resendProjectInvitation(invitationId: string): Promise<{ invitation: PublicProjectInvitation }> {
  const payload = await apiRequest<{ data: { invitation: PublicProjectInvitation } }>(`/invitations/resend`, {
    method: "POST",
    body: { invitationId },
  });
  return payload.data;
}
