import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import { contractService } from "../services/contract.service";

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

export async function createContract(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const contract = await contractService.create(requireUser(req), req.body ?? {});
    sendData(res, { contract }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listContracts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const contracts = await contractService.list(requireUser(req));
    sendData(res, { contracts });
  } catch (error) {
    next(error);
  }
}

export async function getContract(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const contract = await contractService.getById(requireUser(req), req.params.contractId);
    sendData(res, { contract });
  } catch (error) {
    next(error);
  }
}

export async function createContractVersion(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const version = await contractService.createVersion(requireUser(req), req.params.contractId, req.body ?? {});
    sendData(res, { version }, 201);
  } catch (error) {
    next(error);
  }
}

export async function listContractVersions(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const versions = await contractService.listVersions(requireUser(req), req.params.contractId);
    sendData(res, { versions });
  } catch (error) {
    next(error);
  }
}

export async function getContractVersion(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const version = await contractService.getVersionByNumber(requireUser(req), req.params.contractId, req.params.versionNumber);
    sendData(res, { version });
  } catch (error) {
    next(error);
  }
}