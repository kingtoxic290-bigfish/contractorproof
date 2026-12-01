import { ApiError } from "../../http/errors";
import { assertCanReadProject, projectListWhere } from "../access.service";
import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";

export async function getAuthorizedProject(actor: PublicUser, projectId: string) {
  await assertCanReadProject(actor, projectId);
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: { Contractor: { select: { id: true, userId: true, companyName: true } } } as any,
  });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  return project as any;
}

export async function listAuthorizedProjects(actor: PublicUser, input?: { status?: string|null; projectId?: string|null; dateFrom?: Date|null; dateTo?: Date|null }) {
  if (input?.projectId) return [await getAuthorizedProject(actor, input.projectId)];
  const where: any = projectListWhere(actor);
  if (input?.status) where.lifecycleStatus = input.status;
  if (input?.dateFrom || input?.dateTo) where.createdAt = { ...(input.dateFrom ? { gte: input.dateFrom } : {}), ...(input.dateTo ? { lte: input.dateTo } : {}) };
  return prisma.project.findMany({ where, include: { Contractor: { select: { id:true, userId:true, companyName:true } } } as any, orderBy: { updatedAt: "desc" }, take: 200 }) as any;
}

export function isContractorInternal(actor: PublicUser, project: any) {
  return actor.role === "ADMIN" || (actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id);
}

export function assertReportSnapshotRead(actor: PublicUser, project: any, snapshot: any) {
  const internal = isContractorInternal(actor, project);
  if (snapshot.visibility === "INTERNAL" && !internal) throw new ApiError(403, "FORBIDDEN", "report snapshot is internal");
  if (snapshot.visibility === "SHARED_WITH_CLIENT" && snapshot.status !== "SHARED" && actor.role === "CLIENT") throw new ApiError(403, "FORBIDDEN", "report snapshot is not shared");
}
