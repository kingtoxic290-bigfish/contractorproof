import { ApiError } from "../../http/errors";
import { assertCanReadProject } from "../access.service";
import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";

export async function getProjectOr404(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { Contractor: { select: { id: true, userId: true } }, User: { select: { id: true } } } as any,
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return project as any;
}

export function isAssignedContractor(actor: PublicUser, project: any) {
  return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id;
}
export function isProjectClient(actor: PublicUser, project: any) {
  return actor.role === "CLIENT" && project?.clientId === actor.id;
}
export function isInternalReviewer(actor: PublicUser) {
  return ["ADMIN", "CONSULTANT_ENGINEER", "PROCUREMENT_OFFICER", "AUDITOR"].includes(actor.role);
}
export function canCreateContractAdmin(actor: PublicUser, project: any) {
  return actor.role === "ADMIN" || isAssignedContractor(actor, project);
}
export function canSubmitContractAdmin(actor: PublicUser, project: any, row: any) {
  if (actor.role === "ADMIN") return true;
  return isAssignedContractor(actor, project) && row.createdById === actor.id;
}
export function canReviewContractAdmin(actor: PublicUser, project: any) {
  if (actor.role === "ADMIN" || isInternalReviewer(actor)) return true;
  return isProjectClient(actor, project);
}
export function canDecideContractAdmin(actor: PublicUser, project: any) {
  if (actor.role === "ADMIN") return true;
  if (isProjectClient(actor, project)) return true;
  // Consultant/PO can assess/decide as delegated authority where configured; backend enforces explicit role permission.
  return actor.role === "CONSULTANT_ENGINEER" || actor.role === "PROCUREMENT_OFFICER";
}
export function canWithdrawContractAdmin(actor: PublicUser, project: any, row: any) {
  if (actor.role === "ADMIN") return true;
  return isAssignedContractor(actor, project) && row.createdById === actor.id;
}
export async function assertProjectRead(actor: PublicUser, projectId: string) {
  await assertCanReadProject(actor, projectId);
  return getProjectOr404(projectId);
}

export function requireReason(value: any, field = "reason") {
  const s = typeof value === "string" ? value.trim() : "";
  if (!s) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required`);
  return s;
}
export function clean(value: any): string | null {
  if (value == null) return null;
  const s = String(value).trim();
  return s || null;
}
export function asIntMoney(value: any, field: string): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n)) throw new ApiError(400, "VALIDATION_ERROR", `${field} must be an integer minor-unit amount`);
  return n;
}
export function asPositiveInt(value: any, field: string): number | null {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0) throw new ApiError(400, "VALIDATION_ERROR", `${field} must be a non-negative integer`);
  return n;
}
