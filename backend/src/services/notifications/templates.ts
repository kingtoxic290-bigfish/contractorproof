import type { NotificationEmailInput } from "./email.service";

function frontendBaseUrl(): string {
  return process.env.FRONTEND_URL ?? "http://localhost:5173";
}

function projectUrl(projectId: string): string {
  return `${frontendBaseUrl()}/projects/${encodeURIComponent(projectId)}`;
}

function milestoneUrl(milestoneId: string): string {
  return `${frontendBaseUrl()}/milestones/${encodeURIComponent(milestoneId)}`;
}

function invitationAcceptUrl(token: string): string {
  return `${frontendBaseUrl()}/invitations/${encodeURIComponent(token)}/accept`;
}

function baseHtml(body: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>ContractorProof</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f5f5;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5f5f5;">
    <tr>
      <td align="center" style="padding:40px 20px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="background-color:#ffffff;border-radius:8px;box-shadow:0 2px 4px rgba(0,0,0,0.1);">
          <tr>
            <td style="padding:32px 32px 24px 32px;border-bottom:1px solid #e5e7eb;">
              <h1 style="margin:0;font-size:20px;color:#111827;font-weight:600;">ContractorProof</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:32px;">
              ${body}
            </td>
          </tr>
          <tr>
            <td style="padding:24px 32px 32px 32px;border-top:1px solid #e5e7eb;">
              <p style="margin:0 0 16px 0;font-size:14px;color:#6b7280;line-height:1.5;">
                If you have any questions, please contact the project team directly through ContractorProof.
              </p>
              <p style="margin:0;font-size:12px;color:#9ca3af;">
                ContractorProof &middot; Secure Construction Verification
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function baseText(body: string): string {
  return `${body}

---

If you have any questions, please contact the project team directly through ContractorProof.

ContractorProof · Secure Construction Verification`;
}

function actionButton(href: string, label: string): string {
  return `<p style="margin:24px 0 0 0;">
      <a href="${href}" style="display:inline-block;padding:12px 24px;background-color:#2563eb;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;font-size:14px;">${label}</a>
    </p>`;
}

function contextLine(label: string, value: string): string {
  return `<p style="margin:8px 0;font-size:14px;color:#374151;line-height:1.5;"><strong>${label}:</strong> ${value}</p>`;
}

export const emailTemplates = {
  invitationCreated(input: {
    recipientName: string;
    projectName: string;
    clientName: string;
    contractorName: string;
    invitationUrl: string;
    expiresAt: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        You have been invited to join the project <strong>${input.projectName}</strong> as a contractor.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Client", input.clientName)}
      ${contextLine("Contractor", input.contractorName)}
      ${contextLine("Expires", input.expiresAt)}
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        Click the button below to accept or reject this invitation.
      </p>
      ${actionButton(input.invitationUrl, "Review Invitation")}
      <p style="margin:16px 0 0 0;font-size:13px;color:#6b7280;">
        This invitation link is unique to you. Please do not share it with others.
      </p>
    `;

    return {
      subject: `You have been invited to ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nYou have been invited to join the project ${input.projectName} as a contractor.\n\nProject: ${input.projectName}\nClient: ${input.clientName}\nContractor: ${input.contractorName}\nExpires: ${input.expiresAt}\n\nReview invitation: ${input.invitationUrl}\n\nThis invitation link is unique to you. Please do not share it with others.`),
    };
  },

  invitationAccepted(input: {
    recipientName: string;
    contractorName: string;
    projectName: string;
    projectUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        <strong>${input.contractorName}</strong> has accepted the invitation to join the project <strong>${input.projectName}</strong>.
      </p>
      ${actionButton(input.projectUrl, "View Project")}
    `;

    return {
      subject: `Invitation accepted for ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\n${input.contractorName} has accepted the invitation to join the project ${input.projectName}.\n\nView project: ${input.projectUrl}`),
    };
  },

  invitationRejected(input: {
    recipientName: string;
    contractorName: string;
    projectName: string;
    projectUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        <strong>${input.contractorName}</strong> has rejected the invitation to join the project <strong>${input.projectName}</strong>.
      </p>
      ${actionButton(input.projectUrl, "View Project")}
    `;

    return {
      subject: `Invitation rejected for ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\n${input.contractorName} has rejected the invitation to join the project ${input.projectName}.\n\nView project: ${input.projectUrl}`),
    };
  },

  evidenceSubmitted(input: {
    recipientName: string;
    fileName: string;
    milestoneName: string;
    projectName: string;
    milestoneUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        New evidence has been submitted for your review on project <strong>${input.projectName}</strong>.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Milestone", input.milestoneName)}
      ${contextLine("Evidence", input.fileName)}
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        Please review the evidence and provide your attestation.
      </p>
      ${actionButton(input.milestoneUrl, "Review Evidence")}
    `;

    return {
      subject: `New Evidence Submitted - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nNew evidence has been submitted for your review on project ${input.projectName}.\n\nProject: ${input.projectName}\nMilestone: ${input.milestoneName}\nEvidence: ${input.fileName}\n\nPlease review the evidence and provide your attestation.\n\nReview evidence: ${input.milestoneUrl}`),
    };
  },

  evidenceApproved(input: {
    recipientName: string;
    milestoneName: string;
    projectName: string;
    milestoneUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        The evidence for milestone <strong>${input.milestoneName}</strong> on project <strong>${input.projectName}</strong> has been approved.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Milestone", input.milestoneName)}
      ${actionButton(input.milestoneUrl, "View Milestone")}
    `;

    return {
      subject: `Evidence Approved - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nThe evidence for milestone ${input.milestoneName} on project ${input.projectName} has been approved.\n\nProject: ${input.projectName}\nMilestone: ${input.milestoneName}\n\nView milestone: ${input.milestoneUrl}`),
    };
  },

  evidenceCorrectionRequired(input: {
    recipientName: string;
    fileName: string;
    milestoneName: string;
    projectName: string;
    milestoneUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        The evidence <strong>${input.fileName}</strong> for milestone <strong>${input.milestoneName}</strong> on project <strong>${input.projectName}</strong> requires correction.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Milestone", input.milestoneName)}
      ${contextLine("Evidence", input.fileName)}
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        Please update and resubmit the evidence at your earliest convenience.
      </p>
      ${actionButton(input.milestoneUrl, "View Milestone")}
    `;

    return {
      subject: `Evidence Requires Correction - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nThe evidence ${input.fileName} for milestone ${input.milestoneName} on project ${input.projectName} requires correction.\n\nProject: ${input.projectName}\nMilestone: ${input.milestoneName}\nEvidence: ${input.fileName}\n\nPlease update and resubmit the evidence.\n\nView milestone: ${input.milestoneUrl}`),
    };
  },

  milestoneVerified(input: {
    recipientName: string;
    milestoneName: string;
    projectName: string;
    milestoneUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        Milestone <strong>${input.milestoneName}</strong> on project <strong>${input.projectName}</strong> has been verified.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Milestone", input.milestoneName)}
      ${actionButton(input.milestoneUrl, "View Milestone")}
    `;

    return {
      subject: `Milestone Verified - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nMilestone ${input.milestoneName} on project ${input.projectName} has been verified.\n\nProject: ${input.projectName}\nMilestone: ${input.milestoneName}\n\nView milestone: ${input.milestoneUrl}`),
    };
  },

  milestoneRejected(input: {
    recipientName: string;
    milestoneName: string;
    projectName: string;
    milestoneUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        Milestone <strong>${input.milestoneName}</strong> on project <strong>${input.projectName}</strong> requires correction.
      </p>
      ${contextLine("Project", input.projectName)}
      ${contextLine("Milestone", input.milestoneName)}
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        Please review the feedback and update the milestone accordingly.
      </p>
      ${actionButton(input.milestoneUrl, "View Milestone")}
    `;

    return {
      subject: `Milestone Requires Correction - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nMilestone ${input.milestoneName} on project ${input.projectName} requires correction.\n\nProject: ${input.projectName}\nMilestone: ${input.milestoneName}\n\nPlease review the feedback and update the milestone accordingly.\n\nView milestone: ${input.milestoneUrl}`),
    };
  },

  projectCompleted(input: {
    recipientName: string;
    projectName: string;
    projectUrl: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        Project <strong>${input.projectName}</strong> has been marked as completed.
      </p>
      ${contextLine("Project", input.projectName)}
      ${actionButton(input.projectUrl, "View Project")}
    `;

    return {
      subject: `Project Completed - ${input.projectName}`,
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nProject ${input.projectName} has been marked as completed.\n\nProject: ${input.projectName}\n\nView project: ${input.projectUrl}`),
    };
  },

  passwordResetRequest(input: {
    recipientName: string;
    resetUrl: string;
    expiresAt: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        You requested a password reset for your ContractorProof account.
      </p>
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        Click the button below to set a new password. This link will expire on ${input.expiresAt}.
      </p>
      ${actionButton(input.resetUrl, "Reset Password")}
      <p style="margin:16px 0 0 0;font-size:13px;color:#6b7280;">
        If you did not request this, please ignore this email. Your password will remain unchanged.
      </p>
    `;

    return {
      subject: "Reset your ContractorProof password",
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nYou requested a password reset for your ContractorProof account.\n\nReset your password: ${input.resetUrl}\n\nThis link will expire on ${input.expiresAt}.\n\nIf you did not request this, please ignore this email. Your password will remain unchanged.`),
    };
  },

  passwordResetConfirmed(input: {
    recipientName: string;
  }): NotificationEmailInput {
    const body = `
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">Hello ${input.recipientName},</p>
      <p style="margin:0 0 16px 0;font-size:14px;color:#374151;line-height:1.5;">
        Your ContractorProof password has been successfully reset.
      </p>
      <p style="margin:16px 0 0 0;font-size:14px;color:#374151;line-height:1.5;">
        If you did not make this change, please contact support immediately.
      </p>
    `;

    return {
      subject: "Your ContractorProof password has been reset",
      recipientName: input.recipientName,
      html: baseHtml(body),
      text: baseText(`Hello ${input.recipientName},\n\nYour ContractorProof password has been successfully reset.\n\nIf you did not make this change, please contact support immediately.`),
    };
  },
};
