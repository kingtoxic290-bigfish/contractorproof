import { prisma } from "../repositories/prisma";
import { notificationService } from "./notification.service";
import { sendNotificationEmail } from "./notifications/email.service";
import { emailTemplates } from "./notifications/templates";
import type { PublicUser } from "../types";
import type { NotificationType } from "@prisma/client";

function frontendBaseUrl(): string {
  return process.env.FRONTEND_URL ?? "http://localhost:5173";
}

function projectUrl(projectId: string): string {
  return `${frontendBaseUrl()}/projects/${encodeURIComponent(projectId)}`;
}

function milestoneUrl(milestoneId: string): string {
  return `${frontendBaseUrl()}/milestones/${encodeURIComponent(milestoneId)}`;
}

export const workflowNotificationService = {
  async evidenceSubmitted(input: {
    evidenceId: string;
    milestoneId: string;
    projectId: string;
    fileName: string;
    uploadedById: string;
  }) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      include: { client: { select: { id: true, email: true, fullName: true } } },
    });
    if (!project?.client) {
      return;
    }

    const milestone = await prisma.milestone.findUnique({
      where: { id: input.milestoneId },
      select: { name: true },
    });

    try {
      const result = await prisma.notification.create({
        data: {
          recipientUserId: project.client.id,
          type: "EVIDENCE_SUBMITTED",
          title: "New Evidence Submitted",
          message: `New evidence "${input.fileName}" has been submitted for milestone "${milestone?.name ?? input.milestoneId}" on project "${project.name}".`,
          projectId: input.projectId,
          milestoneId: input.milestoneId,
          evidenceId: input.evidenceId,
        },
      });
    } catch (error) {
      console.error("WORKFLOW: notification creation failed", error);
    }

    await sendNotificationEmail(
      {
        ...emailTemplates.evidenceSubmitted({
          recipientName: project.client.fullName,
          fileName: input.fileName,
          milestoneName: milestone?.name ?? input.milestoneId,
          projectName: project.name,
          milestoneUrl: milestoneUrl(input.milestoneId),
        }),
        to: project.client.email,
      }
    );
  },

  async evidenceReviewed(input: {
    evidenceId: string;
    milestoneId: string;
    projectId: string;
    decision: "APPROVED" | "REJECTED";
    evidenceFileName: string;
  }) {
    const milestone = await prisma.milestone.findUnique({
      where: { id: input.milestoneId },
      select: { projectId: true, name: true },
    });
    if (!milestone) return;

    const project = await prisma.project.findUnique({
      where: { id: milestone.projectId },
      include: { contractor: { include: { user: { select: { id: true, email: true, fullName: true } } } } },
    });
    if (!project?.contractor.user) return;

    const isApproved = input.decision === "APPROVED";
    const notificationType = isApproved ? "EVIDENCE_REVIEWED" : "EVIDENCE_CORRECTION_REQUIRED";
    const title = isApproved ? "Evidence Reviewed" : "Evidence Requires Correction";
    const message = isApproved
      ? `Evidence "${input.evidenceFileName}" for milestone "${milestone.name}" on project "${project.name}" has been reviewed.`
      : `Evidence "${input.evidenceFileName}" for milestone "${milestone.name}" on project "${project.name}" requires correction.`;

    await notificationService.create({
      recipientUserId: project.contractor.user.id,
      type: notificationType,
      title,
      message,
      projectId: project.id,
      milestoneId: input.milestoneId,
      evidenceId: input.evidenceId,
    });

    if (isApproved) {
      await sendNotificationEmail(
        {
          ...emailTemplates.evidenceApproved({
            recipientName: project.contractor.user.fullName,
            milestoneName: milestone.name,
            projectName: project.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: project.contractor.user.email,
        }
      );
    } else {
      await sendNotificationEmail(
        {
          ...emailTemplates.evidenceCorrectionRequired({
            recipientName: project.contractor.user.fullName,
            fileName: input.evidenceFileName,
            milestoneName: milestone.name,
            projectName: project.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: project.contractor.user.email,
        }
      );
    }
  },

  async milestoneStatusChanged(input: {
    projectId: string;
    milestoneId: string;
    newStatus: string;
    milestoneName: string;
  }) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      include: { contractor: { include: { user: { select: { id: true, email: true, fullName: true } } } } },
    });
    if (!project?.contractor.user) return;

    let notificationType: NotificationType;
    let title: string;
    let message: string;
    let sendEmail = false;

    if (input.newStatus === "REJECTED") {
      notificationType = "MILESTONE_REJECTED";
      title = "Milestone Requires Correction";
      message = `Milestone "${input.milestoneName}" on project "${project.name}" requires correction.`;
      sendEmail = true;
    } else if (input.newStatus === "VERIFIED") {
      notificationType = "MILESTONE_VERIFIED";
      title = "Milestone Verified";
      message = `Milestone "${input.milestoneName}" on project "${project.name}" has been verified.`;
      sendEmail = true;
    } else {
      return;
    }

    const notification = await prisma.notification.create({
      data: {
        recipientUserId: project.contractor.user.id,
        type: notificationType,
        title,
        message,
        projectId: input.projectId,
        milestoneId: input.milestoneId,
      },
    });

    if (sendEmail) {
      const template = input.newStatus === "VERIFIED" ? emailTemplates.milestoneVerified : emailTemplates.milestoneRejected;
      await sendNotificationEmail(
        {
          ...template({
            recipientName: project.contractor.user.fullName,
            milestoneName: input.milestoneName,
            projectName: project.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: project.contractor.user.email,
        }
      );
    }
  },

  async projectCompleted(input: { projectId: string }) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      include: {
        client: { select: { id: true, email: true, fullName: true } },
        contractor: { include: { user: { select: { id: true, email: true, fullName: true } } } },
      },
    });
    if (!project) return;

    const title = "Project Completed";
    const message = `Project "${project.name}" has been marked as completed.`;

    if (project.client) {
      await prisma.notification.create({
        data: {
          recipientUserId: project.client.id,
          type: "PROJECT_COMPLETED",
          title,
          message,
          projectId: input.projectId,
        },
      });

      await sendNotificationEmail(
        {
          ...emailTemplates.projectCompleted({
            recipientName: project.client.fullName,
            projectName: project.name,
            projectUrl: projectUrl(input.projectId),
          }),
          to: project.client.email,
        }
      );
    }

    if (project.contractor.user) {
      await prisma.notification.create({
        data: {
          recipientUserId: project.contractor.user.id,
          type: "PROJECT_COMPLETED",
          title,
          message,
          projectId: input.projectId,
        },
      });

      await sendNotificationEmail(
        {
          ...emailTemplates.projectCompleted({
            recipientName: project.contractor.user.fullName,
            projectName: project.name,
            projectUrl: projectUrl(input.projectId),
          }),
          to: project.contractor.user.email,
        }
      );
    }
  },
};
