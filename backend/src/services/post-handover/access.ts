import { ApiError } from "../../http/errors";
import { assertCanReadProject } from "../access.service";
import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";

export async function getProjectOr404(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: { select: { id:true, userId:true } }, User: { select: { id:true } } } as any });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return project as any;
}
export function isAssignedContractor(actor: PublicUser, project: any) { return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id; }
export function isProjectClient(actor: PublicUser, project: any) { return actor.role === "CLIENT" && project?.clientId === actor.id; }
export async function assertProjectRead(actor: PublicUser, projectId: string) { await assertCanReadProject(actor, projectId); return getProjectOr404(projectId); }
export function canManagePostHandover(actor: PublicUser, project: any) { return actor.role === "ADMIN" || isAssignedContractor(actor, project); }
export function canDecidePostHandover(actor: PublicUser, project: any) { return actor.role === "ADMIN" || isProjectClient(actor, project); }
export function canAmendLiability(actor: PublicUser, project: any) { return actor.role === "ADMIN" || isProjectClient(actor, project); } // explicit authorized contractual decision
export function clean(v: any): string | null { if (v == null) return null; const s = String(v).trim(); return s || null; }
export function required(v: any, field: string) { const s = clean(v); if (!s) throw new ApiError(400, "VALIDATION_ERROR", `${field} is required`); return s; }
export function reqReason(v: any, field = "reason") { return required(v, field); }
export async function verifyProjectEvidence(projectId: string, evidenceId: string) {
  const ev = await prisma.evidence.findUnique({ where: { id: evidenceId }, include: { Milestone: true } as any });
  if (!ev || (ev as any).Milestone?.projectId !== projectId) throw new ApiError(400, "INVALID_EVIDENCE_LINK", "evidence must belong to the same project");
}
export async function assertLinkedHandoverItem(projectId: string, handoverItemId?: string|null) {
  if (!handoverItemId) return;
  const row = await (prisma as any).handoverItem.findUnique({ where: { id: String(handoverItemId) }, select: { projectId: true } });
  if (!row || row.projectId !== projectId) throw new ApiError(400, "INVALID_LINK", "handover item must belong to the same project");
}
