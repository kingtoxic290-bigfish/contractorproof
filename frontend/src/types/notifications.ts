export const NOTIFICATION_TYPES = [
  "PROJECT_INVITATION",
  "INVITATION_ACCEPTED",
  "INVITATION_REJECTED",
  "EVIDENCE_SUBMITTED",
  "EVIDENCE_REVIEWED",
  "EVIDENCE_CORRECTION_REQUIRED",
  "MILESTONE_VERIFIED",
  "MILESTONE_REJECTED",
  "ATTESTATION_COMPLETED",
  "PROJECT_COMPLETED",
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export function isNotificationType(value: string): value is NotificationType {
  return (NOTIFICATION_TYPES as readonly string[]).includes(value);
}

export function getNotificationCategory(type: NotificationType): string {
  if (type.startsWith("PROJECT_") || type.startsWith("INVITATION_")) {
    return "Project";
  }
  if (type.startsWith("EVIDENCE_")) {
    return "Evidence";
  }
  if (type.startsWith("MILESTONE_")) {
    return "Milestone";
  }
  if (type.startsWith("ATTESTATION_")) {
    return "Attestation";
  }
  return "General";
}

export type PublicNotification = {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  readAt: string | null;
  createdAt: string;
  projectId: string | null;
  milestoneId: string | null;
  evidenceId: string | null;
  category?: string;
};

export type PublicNotificationRefs = {
  project?: { id: string; name: string } | null;
  milestone?: { id: string; name: string } | null;
  evidence?: { id: string; fileName: string } | null;
};

export type NotificationResponse = {
  notifications: (PublicNotification & PublicNotificationRefs)[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
};

export type UnreadCountResponse = {
  count: number;
};
