import type { Request, Response, NextFunction } from "express";
import { sendData } from "../http/envelope";
import { quantityMeasurementService } from "../services/quantityMeasurement.service";
import { ApiError } from "../http/errors";

function actor(req: Request) {
  if (!req.user) throw new ApiError(401, "UNAUTHENTICATED", "unauthenticated");
  return req.user;
}

export async function listMeasurements(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.listMeasurements(actor(req), String(req.query.projectId || ""), {
      status: req.query.status as string,
      stableActivityId: req.query.stableActivityId as string,
      boqItemId: req.query.boqItemId as string,
      boqActivityLinkId: req.query.boqActivityLinkId as string,
      from: req.query.from as string,
      to: req.query.to as string,
      includeSuperseded: req.query.includeSuperseded as string,
    });
    sendData(res, { measurements: data });
  } catch (e) { next(e); }
}

export async function createDraftMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.createDraft(actor(req), {
      projectId: String(req.body.projectId || ""),
      programmeId: String(req.body.programmeId || ""),
      stableActivityId: String(req.body.stableActivityId || ""),
      boqItemId: String(req.body.boqItemId || ""),
      boqActivityLinkId: req.body.boqActivityLinkId ?? null,
      measurementDate: req.body.measurementDate,
      measuredQuantity: req.body.measuredQuantity,
      unit: String(req.body.unit || ""),
      location: req.body.location ?? null,
      notes: req.body.notes ?? null,
      evidenceId: req.body.evidenceId ?? null,
      projectDocumentId: req.body.projectDocumentId ?? null,
    });
    sendData(res, { measurement: data }, 201);
  } catch (e) { next(e); }
}

export async function updateDraftMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.updateDraft(actor(req), req.params.id, {
      measurementDate: req.body.measurementDate,
      measuredQuantity: req.body.measuredQuantity,
      unit: req.body.unit,
      location: req.body.location,
      notes: req.body.notes,
      evidenceId: req.body.evidenceId,
      projectDocumentId: req.body.projectDocumentId,
    });
    sendData(res, { measurement: data });
  } catch (e) { next(e); }
}

export async function submitMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.submit(actor(req), req.params.id);
    sendData(res, { measurement: data });
  } catch (e) { next(e); }
}

export async function reviewMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.review(actor(req), req.params.id, {
      decision: req.body.decision,
      reviewNotes: req.body.reviewNotes ?? null,
    });
    sendData(res, { measurement: data });
  } catch (e) { next(e); }
}

export async function certifyMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.certify(actor(req), req.params.id);
    sendData(res, { measurement: data });
  } catch (e) { next(e); }
}

export async function supersedeMeasurement(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.supersede(actor(req), req.params.id, String(req.body.correctionReason || ""));
    sendData(res, { measurement: data });
  } catch (e) { next(e); }
}

export async function certifiedMeasurementTotal(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await quantityMeasurementService.certifiedTotal(actor(req), String(req.query.projectId || ""), {
      stableActivityId: req.query.stableActivityId as string,
      boqItemId: req.query.boqItemId as string,
    });
    sendData(res, { certifiedTotal: data.toString() });
  } catch (e) { next(e); }
}
