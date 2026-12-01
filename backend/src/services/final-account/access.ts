import { ApiError } from "../../http/errors";
import { assertCanReadProject } from "../access.service";
import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";

export async function getProjectOr404(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { Contractor: { select: { id: true, userId: true } }, User: { select: { id: true } }, PaymentAgreement: true } as any,
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return project as any;
}
export function isAssignedContractor(actor: PublicUser, project: any) { return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id; }
export function isProjectClient(actor: PublicUser, project: any) { return actor.role === "CLIENT" && project?.clientId === actor.id; }
export function canPrepareFinalAccount(actor: PublicUser, project: any) { return actor.role === "ADMIN" || isAssignedContractor(actor, project); }
export function canDecideFinalAccount(actor: PublicUser, project: any) { return actor.role === "ADMIN" || isProjectClient(actor, project); }
export async function assertProjectRead(actor: PublicUser, projectId: string) { await assertCanReadProject(actor, projectId); return getProjectOr404(projectId); }
export function clean(value: any): string | null { if (value == null) return null; const s = String(value).trim(); return s || null; }
export function required(value: any, field: string) { const s = clean(value); if (!s) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required`); return s; }
export function requireReason(value: any, field = "reason") { return required(value, field); }
export function asMoneyMinor(value: any, field: string): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw new ApiError(400, "VALIDATION_ERROR", `${field} must be an integer minor-unit amount`);
  return n;
}
export async function verifyProjectEvidence(projectId: string, evidenceId: string) {
  const ev = await prisma.evidence.findUnique({ where: { id: evidenceId }, include: { Milestone: true } as any });
  if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence must belong to the same project");
}
