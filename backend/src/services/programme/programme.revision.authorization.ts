import { ProgrammeActor } from "./programme.authorization";

export interface RevisionContext {
  projectId: string;
  assignedContractorId?: string | null;
  homeownerId?: string | null;
  clientId?: string | null;
  programmeId?: string;
}

export const programmeRevisionAuthorizationPolicy = {
  canCreateRevision(actor: ProgrammeActor, ctx: RevisionContext): boolean {
    if (actor.role === "ADMIN") return true;
    if (actor.role === "CONTRACTOR") {
      if (!actor.contractorId) return false;
      if (!ctx.assignedContractorId) return false;
      if (actor.contractorId !== ctx.assignedContractorId) return false;
      return true;
    }
    return false;
  },
  canManageDraftRevision(actor: ProgrammeActor, ctx: RevisionContext): boolean {
    return this.canCreateRevision(actor, ctx);
  },
  canSubmitWithdrawDraft(actor: ProgrammeActor, ctx: RevisionContext): boolean {
    return this.canCreateRevision(actor, ctx);
  },
  canApproveRejectRevision(actor: ProgrammeActor, ctx: RevisionContext): boolean {
    if (actor.role === "ADMIN") return true;
    if (actor.role === "HOMEOWNER" || actor.role === "CLIENT") {
      const userId = actor.userId || actor.id;
      if ((userId && ctx.homeownerId && userId === ctx.homeownerId) || (userId && ctx.clientId && userId === ctx.clientId)) {
        return true;
      }
      return false;
    }
    return false;
  },
  canReadRevision(actor: ProgrammeActor, ctx: RevisionContext): boolean {
    if (actor.role === "ADMIN") return true;
    if (actor.role === "CONTRACTOR" && actor.contractorId && actor.contractorId === ctx.assignedContractorId) return true;
    if (actor.role === "HOMEOWNER" || actor.role === "CLIENT") {
      const userId = actor.userId || actor.id;
      if ((userId && ctx.homeownerId && userId === ctx.homeownerId) || (userId && ctx.clientId && userId === ctx.clientId)) {
        return true;
      }
    }
    return false;
  },
};
