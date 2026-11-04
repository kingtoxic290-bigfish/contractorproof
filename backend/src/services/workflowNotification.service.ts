import { randomUUID } from "crypto";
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
      include: { User: { select: { id: true, email: true, fullName: true } } },
    });
    if (!(project as any)?.User) {
      return;
    }
    const proj = project as any;

    const milestone = await prisma.milestone.findUnique({
      where: { id: input.milestoneId },
      select: { name: true },
    });

    try {
      await prisma.notification.create({
        data: {
          id: randomUUID(),
          recipientUserId: proj.User.id,
          type: "EVIDENCE_SUBMITTED",
          title: "New Evidence Submitted",
          message: `New evidence "${input.fileName}" has been submitted for milestone "${milestone?.name ?? input.milestoneId}" on project "${proj.name}".`,
          projectId: input.projectId,
          milestoneId: input.milestoneId,
          evidenceId: input.evidenceId,
        } as any,
      });
    } catch (error) {
      console.error("WORKFLOW: notification creation failed", error);
    }

    await sendNotificationEmail(
      {
        ...emailTemplates.evidenceSubmitted({
          recipientName: proj.User.fullName,
          fileName: input.fileName,
          milestoneName: milestone?.name ?? input.milestoneId,
          projectName: proj.name,
          milestoneUrl: milestoneUrl(input.milestoneId),
        }),
        to: proj.User.email,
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
      include: { Contractor: { include: { User: { select: { id: true, email: true, fullName: true } } } } },
    });
    if (!(project as any)?.Contractor?.User) return;
    const proj = project as any;

    const isApproved = input.decision === "APPROVED";
    const notificationType = isApproved ? "EVIDENCE_REVIEWED" : "EVIDENCE_CORRECTION_REQUIRED";
    const title = isApproved ? "Evidence Reviewed" : "Evidence Requires Correction";
    const message = isApproved
      ? `Evidence "${input.evidenceFileName}" for milestone "${milestone.name}" on project "${proj.name}" has been reviewed.`
      : `Evidence "${input.evidenceFileName}" for milestone "${milestone.name}" on project "${proj.name}" requires correction.`;

    await notificationService.create({
      recipientUserId: proj.Contractor.User.id,
      type: notificationType,
      title,
      message,
      projectId: proj.id,
      milestoneId: input.milestoneId,
      evidenceId: input.evidenceId,
    } as any);

    if (isApproved) {
      await sendNotificationEmail(
        {
          ...emailTemplates.evidenceApproved({
            recipientName: proj.Contractor.User.fullName,
            milestoneName: milestone.name,
            projectName: proj.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: proj.Contractor.User.email,
        }
      );
    } else {
      await sendNotificationEmail(
        {
          ...emailTemplates.evidenceCorrectionRequired({
            recipientName: proj.Contractor.User.fullName,
            fileName: input.evidenceFileName,
            milestoneName: milestone.name,
            projectName: proj.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: proj.Contractor.User.email,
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
      include: { Contractor: { include: { User: { select: { id: true, email: true, fullName: true } } } } },
    });
    if (!(project as any)?.Contractor?.User) return;
    const proj = project as any;

    let notificationType: NotificationType;
    let title: string;
    let message: string;
    let sendEmail = false;

    if (input.newStatus === "REJECTED") {
      notificationType = "MILESTONE_REJECTED";
      title = "Milestone Requires Correction";
      message = `Milestone "${input.milestoneName}" on project "${proj.name}" requires correction.`;
      sendEmail = true;
    } else if (input.newStatus === "VERIFIED") {
      notificationType = "MILESTONE_VERIFIED";
      title = "Milestone Verified";
      message = `Milestone "${input.milestoneName}" on project "${proj.name}" has been verified.`;
      sendEmail = true;
    } else {
      return;
    }

    const notification = await prisma.notification.create({
      data: {
        id: randomUUID(),
        recipientUserId: proj.Contractor.User.id,
        type: notificationType,
        title,
        message,
        projectId: input.projectId,
        milestoneId: input.milestoneId,
      } as any,
    });

    if (sendEmail) {
      const template = input.newStatus === "VERIFIED" ? emailTemplates.milestoneVerified : emailTemplates.milestoneRejected;
      await sendNotificationEmail(
        {
          ...template({
            recipientName: proj.Contractor.User.fullName,
            milestoneName: input.milestoneName,
            projectName: proj.name,
            milestoneUrl: milestoneUrl(input.milestoneId),
          }),
          to: proj.Contractor.User.email,
        }
      );
    }
  },

  async projectCompleted(input: { projectId: string }) {
    const project = await prisma.project.findUnique({
      where: { id: input.projectId },
      include: { User: { select: { id: true, email: true, fullName: true } }, Contractor: { include: { User: { select: { id: true, email: true, fullName: true } } } } },
    });
    if (!project) return;

    const title = "Project Completed";
    const message = `Project "${project.name}" has been marked as completed.`;

    if ((project as any).User) {
      await prisma.notification.create({
        data: {
          id: randomUUID(),
          recipientUserId: (project as any).User.id,
          type: "PROJECT_COMPLETED",
          title,
          message,
          projectId: project.id,
        } as any,
      });
      await sendNotificationEmail(
        {
          ...emailTemplates.projectCompleted({
            recipientName: (project as any).User.fullName,
            projectName: project.name,
            projectUrl: projectUrl(input.projectId),
          }),
          to: (project as any).User.email,
        }
      );
    }

    if ((project as any).Contractor?.User) {
      await prisma.notification.create({
        data: {
          id: randomUUID(),
          recipientUserId: (project as any).Contractor.User.id,
          type: "PROJECT_COMPLETED",
          title,
          message,
          projectId: project.id,
        } as any,
      });
      await sendNotificationEmail(
        {
          ...emailTemplates.projectCompleted({
            recipientName: (project as any).Contractor.User.fullName,
            projectName: project.name,
            projectUrl: projectUrl(input.projectId),
          }),
          to: (project as any).Contractor.User.email,
        }
      );
    }
  },
};
