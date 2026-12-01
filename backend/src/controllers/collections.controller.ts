import type { NextFunction, Request, Response } from "express";
import { sendData } from "../http/envelope";
import { ApiError } from "../http/errors";
import {
  createCollectionInstruction,
  cancelCollectionInstruction,
  getCollectionInstruction,
  submitCollectionInstruction,
  assertCollectionProjectAccess,
  getCollectionEvents,
  getProjectCollectionEvents,
  getUnresolvedCollections,
  getCollectionInvestigation,
} from "../services/collection.service";
import { azampayConfigFromEnv } from "../integrations/azampay/azampay.config";
import { AzamPayCollectionAdapter } from "../integrations/azampay/AzamPayCollectionAdapter";
import { prisma } from "../repositories/prisma";

/**
 * INTERNAL DATA-ACCESS HELPER — NOT AN AUTHORIZED ENDPOINT.
 *
 * `getCollectionInstruction` returns a collection instruction row without any
 * authorization check. Every caller in this file is responsible for enforcing
 * project-scoped access (via `assertCollectionProjectAccess` or an equivalent
 * project/client/admin check) BEFORE or immediately AFTER calling it. The
 * function is intentionally thin so callers can decide the correct 403/404
 * behaviour for their route; it must never be exported as a route handler.
 */

function requireUser(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

async function requireProjectClientOrAdmin(req: Request, projectId: string) {
  const actor = requireUser(req);
  const project = await prisma.project.findUnique({ where: { id: projectId } });
  if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
  if (actor.role === "ADMIN") return project;
  if (project.clientId === actor.id) return project;
  throw new ApiError(403, "FORBIDDEN", "only the project client may create collections for this project");
}

export async function createCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const body = req.body ?? {};
    const projectId = String(body.projectId ?? "");
    await requireProjectClientOrAdmin(req, projectId);

    const instruction = await createCollectionInstruction({
      projectId,
      clientId: actor.id,
      amountMinor: Number(body.amountMinor),
      currency: String(body.currency ?? "TZS"),
      idempotencyKey: String(body.idempotencyKey ?? ""),
      requestFingerprint: String(body.requestFingerprint ?? ""),
      msisdn: body.msidn ?? undefined,
    });
    sendData(res, { collectionInstruction: instruction }, 201);
  } catch (e) {
    next(e);
  }
}

export async function submitCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const instruction = await getCollectionInstruction(req.params.collectionId);
    await assertCollectionProjectAccess(actor.id, actor.role, instruction.projectId);

    const cfg = azampayConfigFromEnv(process.env);
    if (!cfg) throw new ApiError(500, "COLLECTION_PROVIDER_CONFIG_INVALID", "AzamPay collection configuration is incomplete");
    const adapter = new AzamPayCollectionAdapter({ config: cfg });

    const body = req.body ?? {};
    const recipientRef = body.recipientRef ?? body.msidn ?? undefined;
    const result = await submitCollectionInstruction(req.params.collectionId, adapter, {
      provider: "azampay",
      recipientRef,
    });
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function getCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const instruction = await getCollectionInstruction(req.params.collectionId);
    await assertCollectionProjectAccess(actor.id, actor.role, instruction.projectId);
    sendData(res, { collectionInstruction: instruction });
  } catch (e) {
    next(e);
  }
}

export async function listCollections(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const projectId = req.params.projectId;
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    if (actor.role !== "ADMIN" && project.clientId !== actor.id) {
      throw new ApiError(403, "FORBIDDEN", "not authorized for this project");
    }
    const instructions = await prisma.collectionInstruction.findMany({
      where: { projectId },
      orderBy: { createdAt: "desc" },
    });
    sendData(res, { collectionInstructions: instructions });
  } catch (e) {
    next(e);
  }
}

export async function cancelCollection(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const instruction = await getCollectionInstruction(req.params.collectionId);
    await assertCollectionProjectAccess(actor.id, actor.role, instruction.projectId);
    const result = await cancelCollectionInstruction(req.params.collectionId, actor.id);
    sendData(res, result);
  } catch (e) {
    next(e);
  }
}

export async function getCollectionEventsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const { collectionId } = req.params;
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    const instruction = await getCollectionInstruction(collectionId);
    await assertCollectionProjectAccess(actor.id, actor.role, instruction.projectId);

    const result = await getCollectionEvents(collectionId, { page, limit });
    sendData(res, result as unknown as Record<string, unknown>);
  } catch (e) {
    next(e);
  }
}

export async function getProjectCollectionEventsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    const { projectId } = req.params;
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    if (actor.role !== "ADMIN" && project.clientId !== actor.id) {
      throw new ApiError(403, "FORBIDDEN", "not authorized for this project");
    }

    const result = await getProjectCollectionEvents(projectId, { page, limit });
    sendData(res, result as unknown as Record<string, unknown>);
  } catch (e) {
    next(e);
  }
}

export async function getUnresolvedCollectionsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    if (actor.role !== "ADMIN") {
      throw new ApiError(403, "FORBIDDEN", "admin only");
    }
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);
    const status = req.query.status ? String(req.query.status) : undefined;

    const result = await getUnresolvedCollections({ page, limit, status });
    sendData(res, result as unknown as Record<string, unknown>);
  } catch (e) {
    next(e);
  }
}

export async function getCollectionInvestigationHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const actor = requireUser(req);
    if (actor.role !== "ADMIN") {
      throw new ApiError(403, "FORBIDDEN", "admin only");
    }
    const { id } = req.params;
    const result = await getCollectionInvestigation(id);
    sendData(res, result as unknown as Record<string, unknown>);
  } catch (e) {
    next(e);
  }
}
