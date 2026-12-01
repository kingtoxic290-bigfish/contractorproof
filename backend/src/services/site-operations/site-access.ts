import { ApiError } from "../../http/errors";
import { prisma } from "../../repositories/prisma";
import { assertCanReadProject } from "../access.service";
import type { PublicUser } from "../../types";

export type SiteVisibility = "INTERNAL" | "SHARED_WITH_CLIENT";

export async function getProjectOr404(projectId: string) {
  const p = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: true } });
  if (!p) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return p as any;
}

export function isAssignedContractor(actor: PublicUser, project: any) {
  return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id;
}

export async function assertCanReadSiteProject(actor: PublicUser, projectId: string) {
  await assertCanReadProject(actor, projectId);
  return getProjectOr404(projectId);
}

export async function assertCanWriteSiteOperations(actor: PublicUser, projectId: string) {
  const project = await getProjectOr404(projectId);
  if (actor.role === "ADMIN") return project;
  if (isAssignedContractor(actor, project)) return project;
  throw new ApiError(403, "FORBIDDEN", "insufficient permission");
}

export async function assertCanReadInternalSiteOps(actor: PublicUser, projectId: string) {
  const project = await getProjectOr404(projectId);
  if (actor.role === "ADMIN" || isAssignedContractor(actor, project)) return project;
  throw new ApiError(403, "FORBIDDEN", "insufficient permission");
}

export function visibilityWhereForActor(actor: PublicUser, project: any) {
  if (actor.role === "ADMIN" || isAssignedContractor(actor, project)) return {};
  // authorized client/readers via assertCanReadProject only see explicitly shared records
  return { visibility: "SHARED_WITH_CLIENT" as SiteVisibility };
}

export function canViewShared(actor: PublicUser, project: any, visibility: SiteVisibility | string | null | undefined) {
  if (actor.role === "ADMIN" || isAssignedContractor(actor, project)) return true;
  return visibility === "SHARED_WITH_CLIENT";
}

export function requireDate(v: any, field = "date") {
  const d = v ? new Date(v) : null;
  if (!d || isNaN(d.getTime())) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required/valid`);
  return d;
}

export function cleanStr(v: any) { return typeof v === "string" ? v.trim() : v == null ? null : String(v).trim(); }
export function requireStr(v: any, field: string) { const s = cleanStr(v); if (!s) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required`); return s; }
