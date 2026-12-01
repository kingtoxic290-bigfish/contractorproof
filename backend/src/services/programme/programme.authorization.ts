import { prisma } from "../../repositories/prisma";

export type ProgrammeRole = "CONTRACTOR" | "HOMEOWNER" | "CLIENT" | "ADMIN";

export interface ProgrammeActor {
  userId: string;
  id?: string;
  role: ProgrammeRole | string;
  contractorId?: string | null;
}

export interface ProgrammeProjectContext {
  projectId: string;
  assignedContractorId?: string | null;
  homeownerId?: string | null;
  clientId?: string | null;
  programmeStatus?: "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";
}

export const programmeAuthorizationPolicy = {
  canManageDraft(actor: ProgrammeActor, ctx: ProgrammeProjectContext): boolean {
    if (actor.role !== "CONTRACTOR") return false;
    if (!actor.contractorId || actor.contractorId !== ctx.assignedContractorId) return false;
    return ctx.programmeStatus === "DRAFT" || ctx.programmeStatus === undefined;
  },
  canRead(actor: ProgrammeActor, ctx: ProgrammeProjectContext): boolean {
    if (actor.role === "ADMIN") return true;
    if (actor.role === "CONTRACTOR" && actor.contractorId === ctx.assignedContractorId) return true;
    if ((actor.role === "HOMEOWNER" || actor.role === "CLIENT") && ((actor.userId === ctx.homeownerId) || (actor.userId === ctx.clientId) || (actor.id === ctx.homeownerId) || (actor.id === ctx.clientId))) return true;
    return false;
  },
  canComment(actor: ProgrammeActor, ctx: ProgrammeProjectContext): boolean {
    return this.canRead(actor, ctx);
  },
  canEditActivities(actor: ProgrammeActor, ctx: ProgrammeProjectContext): boolean {
    if (actor.role === "HOMEOWNER" || actor.role === "CLIENT") return false;
    return this.canManageDraft(actor, ctx);
  },
  canApproveReject(actor: ProgrammeActor, ctx: ProgrammeProjectContext): boolean {
    if (ctx.programmeStatus !== "SUBMITTED") return false;
    if ((actor.role === "HOMEOWNER" || actor.role === "CLIENT") && ((actor.userId === ctx.homeownerId) || (actor.id === ctx.homeownerId) || (actor.userId === ctx.clientId) || (actor.id === ctx.clientId))) return true;
    if (actor.role === "ADMIN") return true;
    return false;
  },
  approvedImmutable(ctx: ProgrammeProjectContext): boolean {
    return ctx.programmeStatus === "APPROVED";
  },
  templateIsolated(ownerContractorId: string, actor: ProgrammeActor): boolean {
    if (actor.role !== "CONTRACTOR") return false;
    return actor.contractorId === ownerContractorId;
  },
};
