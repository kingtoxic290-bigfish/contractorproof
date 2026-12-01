import { prisma } from "../repositories/prisma";
import { notificationService } from "./notification.service";
import { sendNotificationEmail } from "./notifications/email.service";

export type ProjectActorContext = {
  id: string;
  role?: string | null;
};

function uniq<T>(arr: T[]) {
  return Array.from(new Set(arr.filter(Boolean)));
}

function truncate(text: string | null | undefined, max = 140) {
  const s = String(text || "").replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  return `${s.slice(0, Math.max(0, max - 1))}…`;
}

async function getProjectParticipants(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { Contractor: { select: { userId: true } }, User: { select: { id: true, email: true, fullName: true } } } as any,
  });
  if (!project) return null;
  const contractorUserId = (project as any)?.Contractor?.userId || null;
  const homeownerUserId = (project as any)?.clientId || (project as any)?.User?.id || null;
  return {
    project,
    contractorUserId,
    homeownerUserId,
    homeowner: (project as any)?.User || null,
  };
}

async function getUserEmail(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, email: true, fullName: true } });
  return u;
}

export const projectNotificationService = {
  async notifyUsers(input: {
    recipientUserIds: string[];
    actorUserId?: string | null;
    projectId?: string | null;
    type: string;
    category?: string;
    title: string;
    message: string;
    targetType?: string | null;
    targetId?: string | null;
    targetPath?: string | null;
    dedupeBase?: string | null;
    sendEmail?: boolean;
    emailSubject?: string;
  }) {
    const recipients = uniq(input.recipientUserIds).filter((id) => id && id !== input.actorUserId);
    const results: any[] = [];
    for (const recipientUserId of recipients) {
      const dedupeKey = input.dedupeBase ? `${input.dedupeBase}:${recipientUserId}` : null;
      let notification: any = null;
      try {
        notification = await notificationService.create({
          recipientUserId,
          type: input.type,
          title: input.title,
          message: input.message,
          projectId: input.projectId || null,
          category: input.category || null,
          dedupeKey,
          targetType: input.targetType || null,
          targetId: input.targetId || null,
          targetPath: input.targetPath || null,
          emailStatus: input.sendEmail ? "PENDING" : "NOT_APPLICABLE",
        } as any);
      } catch (e) {
        // In-app notification persistence is best-effort relative to callers that must not roll back business events.
        console.error("notification.create failed", { recipientUserId, type: input.type, dedupeKey, error: (e as any)?.message || e });
        continue;
      }

      if (input.sendEmail && notification?.id) {
        try {
          const user = await getUserEmail(recipientUserId);
          if (user?.email) {
            const delivery = await sendNotificationEmail({
              to: user.email,
              subject: input.emailSubject || input.title,
              text: `${input.message}\n\nOpen MjengoSmart to view details.`,
              html: `<p>${input.message}</p><p>Open MjengoSmart to view details.</p>`,
              recipientName: user.fullName || undefined,
            });
            await notificationService.recordEmailOutcome(notification.id, {
              status: delivery.status,
              provider: delivery.provider,
              error: delivery.error,
            });
          } else {
            await notificationService.recordEmailOutcome(notification.id, { status: "FAILED", provider: process.env.EMAIL_PROVIDER || "noop", error: "recipient email not found" });
          }
        } catch (e: any) {
          try { await notificationService.recordEmailOutcome(notification.id, { status: "FAILED", provider: process.env.EMAIL_PROVIDER || "noop", error: String(e?.message || e) }); } catch {}
        }
      }
      results.push(notification);
    }
    return results;
  },

  safePreview(text: string | null | undefined) {
    return truncate(text);
  },

  async communicationRecipients(row: any, event: "ADDRESS" | "RESPONSE" | "ACK_REQUIRED" | "ACKNOWLEDGED" | "REOPENED" | "CLOSED") {
    const participants = await getProjectParticipants(row.projectId);
    if (!participants) return { recipients: [] as string[], homeownerUserId: null, contractorUserId: null, project: null as any };
    const { homeownerUserId, contractorUserId, project } = participants;
    if (row.visibility === "INTERNAL") {
      // Never notify homeowner for internal-only site/comm records.
      return { recipients: uniq([contractorUserId].filter(Boolean) as string[]), homeownerUserId, contractorUserId, project };
    }
    if (event === "ADDRESS" || event === "ACK_REQUIRED") {
      const target = row.addressedToUserId || (row.raisedById === contractorUserId ? homeownerUserId : contractorUserId);
      return { recipients: uniq([target].filter(Boolean) as string[]), homeownerUserId, contractorUserId, project };
    }
    if (event === "RESPONSE" || event === "ACKNOWLEDGED") {
      // Notify the other participant / raiser/addressed as relevant.
      const others = [row.raisedById, row.addressedToUserId, contractorUserId, homeownerUserId].filter((id: any) => id && id !== row.lastActorId);
      // Keep it tight: prefer raisedBy and addressedTo.
      const preferred = uniq([row.raisedById, row.addressedToUserId].filter((id: any) => id && id !== row.lastActorId));
      return { recipients: (preferred.length ? preferred : uniq(others)) as string[], homeownerUserId, contractorUserId, project };
    }
    // reopen/close: notify raisedBy and addressed/other project party.
    return { recipients: uniq([row.raisedById, row.addressedToUserId, row.raisedById === contractorUserId ? homeownerUserId : contractorUserId].filter(Boolean) as string[]), homeownerUserId, contractorUserId, project };
  },

  async notifyCommunicationEvent(row: any, event: "ADDRESS"|"RESPONSE"|"ACK_REQUIRED"|"ACKNOWLEDGED"|"REOPENED"|"CLOSED", actorUserId: string) {
    const typeMap: any = {
      ADDRESS: "COMMUNICATION_ADDRESS",
      RESPONSE: "COMMUNICATION_RESPONSE",
      ACK_REQUIRED: "COMMUNICATION_INSTRUCTION_ACK_REQUIRED",
      ACKNOWLEDGED: "COMMUNICATION_INSTRUCTION_ACKNOWLEDGED",
      REOPENED: "COMMUNICATION_REOPENED",
      CLOSED: "COMMUNICATION_CLOSED",
    };
    const { recipients } = await this.communicationRecipients({ ...row, lastActorId: actorUserId }, event);
    if (!recipients.length) return [];
    const projectName = row.Project?.name || "Project";
    const ref = row.reference || "Communication";
    const safeSubject = this.safePreview(row.subject);
    const baseMsg = `${projectName}: ${ref} ${event === "ADDRESS" ? "needs your attention" : event === "RESPONSE" ? "has a new response" : event === "ACK_REQUIRED" ? "requires acknowledgement" : event === "ACKNOWLEDGED" ? "was acknowledged" : event === "REOPENED" ? "was reopened" : "was closed"}.`;
    // Privacy: do not include internal record details for internal visibility (already no homeowner recipients); keep previews generic.
    return this.notifyUsers({
      recipientUserIds: recipients,
      actorUserId,
      projectId: row.projectId,
      type: typeMap[event],
      category: "COMMUNICATION",
      title: `${ref} update`,
      message: `${baseMsg}${row.visibility === "SHARED" ? ` (${safeSubject})` : ""}`,
      targetType: "communication",
      targetId: row.id,
      targetPath: `/projects/${row.projectId}/communications/${row.id}`,
      dedupeBase: `comm:${row.id}:${event}:${row.status || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },

  async notifyProgrammeRevision(projectId: string, revisionId: string, event: "SUBMITTED"|"APPROVED"|"REJECTED"|"RETURNED", actorUserId: string) {
    const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { userId: true } } } as any });
    if (!project) return [];
    const contractorUserId = (project as any)?.Contractor?.userId || null;
    const homeownerUserId = (project as any)?.clientId || null;
    const rev = await (prisma as any).programmeRevision.findUnique({ where: { id: revisionId }, select: { id: true, revisionNumber: true, programmeId: true } }).catch(()=>null);
    const revNo = rev?.revisionNumber ?? "";
    let recipients: string[] = [];
    let type = "";
    let title = "";
    let message = "";
    if (event === "SUBMITTED") {
      recipients = uniq([homeownerUserId].filter(Boolean) as string[]);
      type = "PROGRAMME_REVISION_SUBMITTED"; title = "Programme revision submitted"; message = `Programme revision ${revNo} is awaiting review.`;
    } else if (event === "APPROVED" || event === "RETURNED" || event === "REJECTED") {
      recipients = uniq([contractorUserId].filter(Boolean) as string[]);
      type = event === "APPROVED" ? "PROGRAMME_REVISION_APPROVED" : event === "REJECTED" ? "PROGRAMME_REVISION_REJECTED" : "PROGRAMME_REVISION_RETURNED";
      title = event === "APPROVED" ? "Programme revision approved" : event === "REJECTED" ? "Programme revision rejected" : "Programme revision returned";
      message = `Programme revision ${revNo} was ${event.toLowerCase()}.`;
    }
    if (!recipients.length) return [];
    const targetPath = event === "SUBMITTED" ? `/revisions/${revisionId}/review` : `/revisions/${revisionId}`;
    return this.notifyUsers({ recipientUserIds: recipients, actorUserId, projectId, type, category: "PROGRAMME", title, message, targetType: "programme_revision", targetId: revisionId, targetPath, dedupeBase: `rev:${revisionId}:${event}`, sendEmail: false });
  },

  async notifySiteIssue(issue: any, event: "SHARED"|"UPDATED", actorUserId: string) {
    const participants = await getProjectParticipants(issue.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    if (issue.visibility !== "SHARED_WITH_CLIENT") return []; // internal-only never reaches homeowner
    const recipients = uniq([homeownerUserId, contractorUserId].filter(Boolean) as string[]);
    if (!recipients.length) return [];
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: issue.projectId,
      type: "SITE_ISSUE_SHARED", category: "SITE_OPERATIONS",
      title: "Site issue update",
      message: `A shared site issue was ${event === "SHARED" ? "shared" : "updated"}.`,
      targetType: "site_issue", targetId: issue.id,
      targetPath: `/projects/${issue.projectId}/site-operations/issues`,
      dedupeBase: `site-issue:${issue.id}:${event}:${issue.status || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },

  async notifyInspection(inspection: any, event: "ACTION_REQUIRED", actorUserId: string) {
    const participants = await getProjectParticipants(inspection.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    const recipients = inspection.visibility === "SHARED_WITH_CLIENT"
      ? uniq([homeownerUserId, contractorUserId].filter(Boolean) as string[])
      : uniq([contractorUserId].filter(Boolean) as string[]);
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: inspection.projectId,
      type: "SITE_INSPECTION_ACTION_REQUIRED", category: "SITE_OPERATIONS",
      title: "Inspection requires attention",
      message: "A site inspection has items requiring attention.",
      targetType: "site_inspection", targetId: inspection.id,
      targetPath: `/projects/${inspection.projectId}/site-operations/inspections`,
      dedupeBase: `inspection:${inspection.id}:${event}:${inspection.outcome || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },

  async notifyCorrectiveAction(action: any, event: "ASSIGNED"|"UPDATED", actorUserId: string) {
    const participants = await getProjectParticipants(action.projectId);
    if (!participants) return [];
    const { contractorUserId } = participants;
    // responsibleUserId may be set; contractor assignment always gets visibility. Internal-only context must never notify homeowner.
    const recipients = uniq([action.responsibleUserId, contractorUserId].filter(Boolean) as string[]);
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: action.projectId,
      type: event === "ASSIGNED" ? "SITE_CORRECTIVE_ACTION_ASSIGNED" : "SITE_CORRECTIVE_ACTION_UPDATED",
      category: "SITE_OPERATIONS",
      title: event === "ASSIGNED" ? "Corrective action assigned" : "Corrective action updated",
      message: "A corrective action requires attention.",
      targetType: "site_corrective_action", targetId: action.id,
      targetPath: `/projects/${action.projectId}/site-operations/inspections`,
      dedupeBase: `corrective:${action.id}:${event}:${action.status || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },

  async notifyDiaryPublished(diary: any, actorUserId: string) {
    const participants = await getProjectParticipants(diary.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    // Only published/shared reports notify homeowner.
    if (diary.visibility !== "SHARED_WITH_CLIENT") return [];
    const recipients = uniq([homeownerUserId, contractorUserId].filter(Boolean) as string[]);
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: diary.projectId,
      type: "SITE_DIARY_PUBLISHED", category: "SITE_OPERATIONS",
      title: "Daily report published",
      message: "A daily site report is available.",
      targetType: "site_diary", targetId: diary.id,
      targetPath: `/projects/${diary.projectId}/site-operations/reports`,
      dedupeBase: `diary:${diary.id}:PUBLISHED`,
      sendEmail: false,
    });
  },

  async notifyMaterialIssue(projectId: string, actorUserId: string, details: { deliveryId?: string; summary?: string }) {
    const participants = await getProjectParticipants(projectId);
    if (!participants) return [];
    const { contractorUserId } = participants;
    const recipients = uniq([contractorUserId].filter(Boolean) as string[]);
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId,
      type: "SITE_MATERIAL_ISSUE", category: "SITE_OPERATIONS",
      title: "Material delivery issue",
      message: "A material delivery issue requires resolution.",
      targetType: "material_delivery", targetId: details.deliveryId || null,
      targetPath: `/projects/${projectId}/site-operations/materials`,
      dedupeBase: details.deliveryId ? `material:${details.deliveryId}:ISSUE` : null,
      sendEmail: false,
    });
  },

  async notifyPaymentEvent(projectId: string, actorUserId: string | null, event: "SUBMITTED"|"APPROVED"|"REJECTED", instructionId: string) {
    const participants = await getProjectParticipants(projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    let recipients: string[] = [];
    let type = "PAYMENT_EVENT";
    if (event === "SUBMITTED") { recipients = uniq([homeownerUserId].filter(Boolean) as string[]); type = "PAYMENT_REQUEST_SUBMITTED"; }
    if (event === "APPROVED") { recipients = uniq([contractorUserId].filter(Boolean) as string[]); type = "PAYMENT_REQUEST_APPROVED"; }
    if (event === "REJECTED") { recipients = uniq([contractorUserId].filter(Boolean) as string[]); type = "PAYMENT_REQUEST_REJECTED"; }
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId: actorUserId || null, projectId,
      type, category: "PAYMENT",
      title: event === "SUBMITTED" ? "Payment request submitted" : event === "APPROVED" ? "Payment request approved" : "Payment request update",
      message: event === "SUBMITTED" ? "A payment request was submitted." : event === "APPROVED" ? "A payment request was approved." : "A payment request was rejected.",
      targetType: "payment_instruction", targetId: instructionId,
      targetPath: `/projects/${projectId}/payments`,
      dedupeBase: `payment:${instructionId}:${event}`,
      sendEmail: false,
    });
  },


  async notifyContractAdminVariation(row: any, event: "SUBMITTED"|"REVIEW"|"CLARIFICATION"|"DECIDED"|"WITHDRAWN", actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    const typeMap: any = {
      SUBMITTED: "CONTRACT_VARIATION_SUBMITTED",
      REVIEW: "CONTRACT_VARIATION_REVIEW",
      CLARIFICATION: "CONTRACT_VARIATION_CLARIFICATION",
      DECIDED: "CONTRACT_VARIATION_DECIDED",
      WITHDRAWN: "CONTRACT_VARIATION_WITHDRAWN",
    };
    const recipients = event === "SUBMITTED" || event === "CLARIFICATION"
      ? uniq([homeownerUserId, contractorUserId].filter(Boolean) as string[])
      : event === "WITHDRAWN"
        ? uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[])
        : uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    const ref = row.reference || "Variation";
    const label = event === "SUBMITTED" ? "submitted for review" : event === "REVIEW" ? "moved to review" : event === "CLARIFICATION" ? "needs clarification" : event === "WITHDRAWN" ? "was withdrawn" : `was ${String(row.status || "decided").toLowerCase()}`;
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: row.projectId,
      type: typeMap[event], category: "CONTRACT_ADMIN",
      title: `${ref} ${label}`,
      message: `Contract variation ${ref} ${label}.${row.status === "APPROVED" && row.approvedCostMinor != null ? " Approved amount recorded." : ""}`,
      targetType: "contract_admin_variation", targetId: row.id,
      targetPath: `/projects/${row.projectId}/contract-admin/variations/${row.id}`,
      dedupeBase: `contract-var:${row.id}:${event}:${row.status || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },

  async notifyEotApplication(row: any, event: "SUBMITTED"|"REVIEW"|"CLARIFICATION"|"DECIDED"|"WITHDRAWN", actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    const typeMap: any = {
      SUBMITTED: "EOT_SUBMITTED", REVIEW: "EOT_REVIEW", CLARIFICATION: "EOT_CLARIFICATION",
      DECIDED: "EOT_DECIDED", WITHDRAWN: "EOT_WITHDRAWN",
    };
    const recipients = uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    const ref = row.reference || "EOT";
    const label = event === "SUBMITTED" ? "submitted for review" : event === "REVIEW" ? "moved to review" : event === "CLARIFICATION" ? "needs clarification" : event === "WITHDRAWN" ? "was withdrawn" : `was ${String(row.status || "decided").toLowerCase()}`;
    return this.notifyUsers({
      recipientUserIds: recipients, actorUserId, projectId: row.projectId,
      type: typeMap[event], category: "CONTRACT_ADMIN",
      title: `${ref} ${label}`,
      message: `Extension of time ${ref} ${label}.${row.status === "APPROVED" && row.approvedDays != null ? ` Approved ${row.approvedDays} day(s).` : ""}`,
      targetType: "contract_admin_eot", targetId: row.id,
      targetPath: `/projects/${row.projectId}/contract-admin/eot/${row.id}`,
      dedupeBase: `eot:${row.id}:${event}:${row.status || ""}:${actorUserId}`,
      sendEmail: false,
    });
  },



  async notifyCompletionApplication(row: any, action: string, actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    const typeMap: any = { SUBMIT:"COMPLETION_APPLICATION_SUBMITTED", REQUEST_CORRECTION:"COMPLETION_APPLICATION_CORRECTION_REQUESTED", ACCEPT:"COMPLETION_APPLICATION_ACCEPTED", REJECT:"COMPLETION_APPLICATION_REJECTED" };
    const type = typeMap[action]; if (!type) return [];
    const recipients = action==="SUBMIT" ? uniq([homeownerUserId].filter(Boolean) as string[]) : uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    const label = action==="SUBMIT"?"submitted for review":action==="REQUEST_CORRECTION"?"needs corrections":action==="ACCEPT"?"accepted":action==="REJECT"?"rejected":"updated";
    return this.notifyUsers({ recipientUserIds: recipients, actorUserId, projectId: row.projectId, type, category:"COMPLETION_HANDOVER", title:`${row.reference || "Completion application"} ${label}`, message:`${row.type === "FINAL_COMPLETION" ? "Final completion" : "Practical completion"} application ${label}.${row.status==="ACCEPTED"?" Explicit decision recorded; no escrow/payment/milestone changes were made automatically.":""}`, targetType:"completion_application", targetId: row.id, targetPath:`/projects/${row.projectId}/completion-handover`, dedupeBase:`completion-app:${row.id}:${action}:${row.status||""}:${actorUserId}`, sendEmail:false });
  },
  async notifyHandoverItem(row: any, action: string, actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId); if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    if (row.visibility !== "SHARED_WITH_CLIENT" && row.status !== "ACCEPTED" && row.status !== "REJECTED") return [];
    const type = row.status==="SUBMITTED"?"HANDOVER_ITEM_SUBMITTED":row.status==="ACCEPTED"?"HANDOVER_ITEM_ACCEPTED":row.status==="REJECTED"?"HANDOVER_ITEM_REJECTED":null;
    if (!type) return [];
    const recipients = uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    return this.notifyUsers({ recipientUserIds: recipients, actorUserId, projectId: row.projectId, type, category:"COMPLETION_HANDOVER", title:`Handover item ${String(row.status).toLowerCase()}`, message:`${this.safePreview(row.title)} is ${String(row.status).toLowerCase()}.`, targetType:"handover_item", targetId: row.id, targetPath:`/projects/${row.projectId}/completion-handover`, dedupeBase:`handover:${row.id}:${row.status}:${actorUserId}`, sendEmail:false });
  },
  async notifyDefect(row: any, action: string, actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId); if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    // Keep supplier warranty/provider liability and internal notes private: only shared/operational status facts reach participants.
    const isInternal = row.visibility === "INTERNAL";
    const baseRecipients = isInternal ? uniq([contractorUserId].filter(Boolean) as string[]) : uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    const path = `/projects/${row.projectId}/post-handover`;
    const postHandover = !!(row.liabilityPeriodId || row.handoverItemId || row.claimType && row.claimType !== "CONTRACTOR_LIABILITY_CLAIM" || row.agreedResponseDate || row.acknowledgedAt || row.inspectedAt || row.disputeReason);
    const common = (type: string, title: string, message: string, dedupeBase: string) => this.notifyUsers({ recipientUserIds: baseRecipients, actorUserId, projectId: row.projectId, type, category: "POST_HANDOVER", title, message, targetType: "project_defect", targetId: row.id, targetPath: path, dedupeBase, sendEmail: false });
    if (action === "REPORTED" || action === "STATUS_OPEN") {
      const type = postHandover ? "DLP_CLAIM_REPORTED" : "DEFECT_REPORTED";
      const title = postHandover ? `Post-handover claim ${row.reference || ""} reported` : `Defect ${row.reference || ""} reported`;
      return common(type, title.trim(), `A ${postHandover ? "post-handover defect claim" : "defect"} was reported. Claims do not alter contract value, payment entitlements, escrow, retention, or milestone completion.`, `defect:${row.id}:${type}:${row.status||""}:${actorUserId}`);
    }
    const typeMap: any = { RECTIFIED:"DEFECT_RECTIFIED", STATUS_RECTIFIED:"DEFECT_RECTIFIED", VERIFIED_CLOSED:"DEFECT_VERIFIED", STATUS_VERIFIED_CLOSED:"DEFECT_VERIFIED", REOPENED:"DLP_CLAIM_REOPENED", STATUS_REOPENED:"DLP_CLAIM_REOPENED", DISPUTED:"DLP_CLAIM_DISPUTED", STATUS_DISPUTED:"DLP_CLAIM_DISPUTED", ACKNOWLEDGED:"DEFECT_REPORTED", STATUS_ACKNOWLEDGED:"DEFECT_REPORTED", INSPECTED:"DEFECT_REPORTED", STATUS_INSPECTED:"DEFECT_REPORTED", UNDER_RECTIFICATION:"DEFECT_REPORTED", STATUS_UNDER_RECTIFICATION:"DEFECT_REPORTED" };
    const type = typeMap[action];
    if (!type) return [];
    // status-only transitions use generic defect event where no dedicated schema enum exists
    if (["DEFECT_REPORTED"].includes(type) && !["REPORTED","STATUS_OPEN"].includes(action)) return []; // no noisy duplicate for ack/inspect/under-rectification
    const label = type==="DEFECT_RECTIFIED"?"marked rectified":type==="DEFECT_VERIFIED"?"verified/closed":type==="DLP_CLAIM_REOPENED"?"reopened":type==="DLP_CLAIM_DISPUTED"?"disputed":"updated";
    return common(type, `Defect ${row.reference || ""} ${label}`.trim(), `A defect claim was ${label}. Evidence-based verification is required; no automatic contract/payment/escrow effect.`, `defect:${row.id}:${type}:${row.status||""}:${actorUserId}`);
  },



  async notifyFinalAccount(row: any, action: string, actorUserId: string) {
    const participants = await getProjectParticipants(row.projectId);
    if (!participants) return [];
    const { contractorUserId, homeownerUserId } = participants;
    const typeMap: any = { SUBMIT:"FINAL_ACCOUNT_SUBMITTED", RESUBMIT:"FINAL_ACCOUNT_SUBMITTED", REQUEST_CLARIFICATION:"FINAL_ACCOUNT_CLARIFICATION_REQUESTED", REQUEST_CORRECTION:"FINAL_ACCOUNT_CLARIFICATION_REQUESTED", DISPUTE:"FINAL_ACCOUNT_DISPUTED", AGREE:"FINAL_ACCOUNT_AGREED", REJECT:"FINAL_ACCOUNT_REJECTED" };
    const type = typeMap[action]; if (!type) return [];
    const recipients = (action==="SUBMIT"||action==="RESUBMIT"||action==="DISPUTE") ? uniq([homeownerUserId, contractorUserId].filter(Boolean) as string[]) : uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
    const label = action==="SUBMIT"?"submitted for review":action==="RESUBMIT"?"resubmitted":action==="REQUEST_CLARIFICATION"?"needs clarification":action==="REQUEST_CORRECTION"?"needs correction":action==="DISPUTE"?"disputed":action==="AGREE"?"agreed":"rejected";
    return this.notifyUsers({ recipientUserIds: recipients, actorUserId, projectId: row.projectId, type, category:"FINAL_ACCOUNT", title:`Final account ${row.reference || ""} ${label}`.trim(), message:`Final account ${row.reference || ""} ${label}. Recordkeeping only; no escrow/payment/milestone/contract-value changes are executed automatically.`, targetType:"final_account", targetId: row.id, targetPath:`/projects/${row.projectId}/final-account`, dedupeBase:`final-account:${row.id}:${action}:${row.status||""}:${actorUserId}`, sendEmail:false });
  },

};

// --- Post-handover DLP / warranty notifications (additive) ---
// These are called from due/expiry checks and service events. Messages are privacy-safe:
// no internal contractor notes, no private supplier negotiations, no private financial records.
export async function notifyPostHandoverEvent(input: {
  projectId: string; actorUserId?: string | null; type: string; title: string; message: string;
  targetType: string; targetId: string; dedupeBase: string; recipientRoles?: "ALL_PARTICIPANTS"|"CLIENT_ONLY"|"CONTRACTOR_ONLY";
}) {
  const participants = await getProjectParticipants(input.projectId);
  if (!participants) return [];
  const { contractorUserId, homeownerUserId } = participants;
  const recipients = input.recipientRoles === "CLIENT_ONLY" ? uniq([homeownerUserId].filter(Boolean) as string[])
    : input.recipientRoles === "CONTRACTOR_ONLY" ? uniq([contractorUserId].filter(Boolean) as string[])
    : uniq([contractorUserId, homeownerUserId].filter(Boolean) as string[]);
  if (!recipients.length) return [];
  return projectNotificationService.notifyUsers({ recipientUserIds: recipients, actorUserId: input.actorUserId || recipients[0], projectId: input.projectId, type: input.type, category: "POST_HANDOVER", title: input.title, message: input.message, targetType: input.targetType, targetId: input.targetId, targetPath: `/projects/${input.projectId}/post-handover`, dedupeBase: input.dedupeBase, sendEmail: false });
}
