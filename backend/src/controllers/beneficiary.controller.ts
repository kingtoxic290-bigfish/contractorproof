import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import * as beneficiaryService from "../services/beneficiary.service";
import { prisma } from "../repositories/prisma";

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

async function getContractorIdForUser(userId: string): Promise<string | null> {
  const contractor = await prisma.contractor.findUnique({ where: { userId }, select: { id: true } });
  return contractor ? contractor.id : null;
}

async function requireOwnContractor(req: Request, contractorId: string): Promise<void> {
  const actor = requireUser(req);
  if (actor.role === "ADMIN") return;
  const ownedContractorId = await getContractorIdForUser(actor.id);
  if (!ownedContractorId || ownedContractorId !== contractorId) {
    throw new ApiError(403, "FORBIDDEN", "not authorized for this contractor");
  }
}

export async function getBeneficiary(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const contractorId = req.params.contractorId;
    const beneficiary = await beneficiaryService.getBeneficiaryByContractor(contractorId);
    if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");
    if (actor.role === "CONTRACTOR") {
      await requireOwnContractor(req, contractorId);
    } else {
      const allowed =
        actor.role === "ADMIN" ||
        actor.id === contractorId ||
        actor.role === "CLIENT" ||
        actor.role === "AUDITOR" ||
        actor.role === "PROCUREMENT_OFFICER" ||
        actor.role === "CONSULTANT_ENGINEER";
      if (!allowed) throw new ApiError(403, "FORBIDDEN", "forbidden");
    }
    sendData(res, { beneficiary: maskBeneficiary(beneficiary) });
  } catch (e) {
    next(e);
  }
}

export async function createBeneficiary(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const contractorId = req.params.contractorId;
    await requireOwnContractor(req, contractorId);
    const body = req.body ?? {};
    const beneficiary = await beneficiaryService.createBeneficiary({
      contractorId,
      bankName: body.bankName,
      accountNumber: body.accountNumber,
      accountHolder: body.accountHolder,
    });
    sendData(res, { beneficiary }, 201);
  } catch (e) {
    next(e);
  }
}

export async function verifyBeneficiary(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const beneficiaryId = req.params.beneficiaryId;
    const body = req.body ?? {};
    const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: beneficiaryId }, include: { Contractor: true } });
    if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

    const allowedRoles = ["ADMIN", "CLIENT", "CONSULTANT_ENGINEER", "PROCUREMENT_OFFICER", "AUDITOR"];
    if (!allowedRoles.includes(actor.role)) throw new ApiError(403, "FORBIDDEN", "forbidden");

    // CLIENT must be the client of a project associated with this contractor's beneficiary
    if (actor.role === "CLIENT") {
      const project = await prisma.project.findFirst({
        where: { contractorId: beneficiary.contractorId, clientId: actor.id },
      });
      if (!project) throw new ApiError(403, "FORBIDDEN", "not a client of this contractor's project");
    }

    const result = await beneficiaryService.verifyBeneficiary({
      beneficiaryId,
      status: body.status,
      method: body.method,
      verifiedById: actor.id,
      reference: body.reference,
      notes: body.notes,
    });
    sendData(res, { beneficiary: result });
  } catch (e) {
    next(e);
  }
}

export async function changeBeneficiaryAccount(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const beneficiaryId = req.params.beneficiaryId;
    const body = req.body ?? {};
    const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: beneficiaryId } });
    if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

    await requireOwnContractor(req, beneficiary.contractorId);

    const result = await beneficiaryService.updateBeneficiaryAccount({
      beneficiaryId,
      bankName: body.bankName,
      accountNumber: body.accountNumber,
      accountHolder: body.accountHolder,
      reason: body.reason,
      changedById: actor.id,
    });
    sendData(res, { beneficiary: maskBeneficiary(result.row), pendingInstructions: result.pendingInstructions });
  } catch (e) {
    next(e);
  }
}

export async function setBeneficiarySuspended(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    if (!["ADMIN", "CLIENT", "PROCUREMENT_OFFICER"].includes(actor.role)) {
      throw new ApiError(403, "FORBIDDEN", "forbidden");
    }
    const beneficiaryId = req.params.beneficiaryId;
    const body = req.body ?? {};
    const beneficiary = await prisma.contractorBeneficiary.findUnique({ where: { id: beneficiaryId }, include: { Contractor: true } });
    if (!beneficiary) throw new ApiError(404, "NOT_FOUND", "beneficiary not found");

    // CLIENT must be the client of a project associated with this contractor
    if (actor.role === "CLIENT") {
      const project = await prisma.project.findFirst({
        where: { contractorId: beneficiary.contractorId, clientId: actor.id },
      });
      if (!project) throw new ApiError(403, "FORBIDDEN", "not a client of this contractor's project");
    }

    const row = await beneficiaryService.setBeneficiarySuspended(beneficiaryId, !!body.suspended, actor.id);
    sendData(res, { beneficiary: maskBeneficiary(row) });
  } catch (e) {
    next(e);
  }
}

function maskBeneficiary(beneficiary: any): any {
  if (!beneficiary) return beneficiary;
  return {
    ...beneficiary,
    accountNumber: beneficiary.accountNumber ? `****${beneficiary.accountNumber.slice(-4)}` : null,
  };
}
