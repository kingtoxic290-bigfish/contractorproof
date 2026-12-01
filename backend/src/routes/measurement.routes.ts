import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import {
  certifyMeasurement,
  createDraftMeasurement,
  listMeasurements,
  reviewMeasurement,
  submitMeasurement,
  supersedeMeasurement,
  updateDraftMeasurement,
  certifiedMeasurementTotal,
} from "../controllers/quantityMeasurement.controller";

export const measurementRouter = Router();

measurementRouter.use(authenticate);
measurementRouter.get("/", listMeasurements);
measurementRouter.post("/", createDraftMeasurement);
measurementRouter.patch("/:id", updateDraftMeasurement);
measurementRouter.post("/:id/submit", submitMeasurement);
measurementRouter.post("/:id/review", reviewMeasurement);
measurementRouter.post("/:id/certify", certifyMeasurement);
measurementRouter.post("/:id/supersede", supersedeMeasurement);
measurementRouter.get("/certified-total", certifiedMeasurementTotal);
