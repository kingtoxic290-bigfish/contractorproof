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
