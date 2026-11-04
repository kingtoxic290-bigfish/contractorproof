import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz/permissions";
import {
  addProcurementQuotation,
  createProcurementDelivery,
  createProcurementPurchase,
  createProcurementRequest,
  getProcurementRequest,
  listProcurementRequests,
  selectProcurementQuotation,
} from "../controllers/procurement-request.controller";

export const procurementRequestsRouter = Router();

procurementRequestsRouter.use(authenticate);
procurementRequestsRouter.post("/projects/:projectId/procurement-requests", requirePermission("PROJECT_WRITE"), createProcurementRequest);
procurementRequestsRouter.get("/projects/:projectId/procurement-requests", listProcurementRequests);
procurementRequestsRouter.get("/procurement-requests/:requestId", getProcurementRequest);
procurementRequestsRouter.post("/procurement-requests/:requestId/quotations", requirePermission("PROJECT_WRITE"), addProcurementQuotation);
procurementRequestsRouter.post("/procurement-requests/:requestId/quotations/:quotationId/select", requirePermission("PROJECT_WRITE"), selectProcurementQuotation);
procurementRequestsRouter.post("/procurement-requests/:requestId/purchases", requirePermission("PROJECT_WRITE"), createProcurementPurchase);
procurementRequestsRouter.post("/procurement-requests/:requestId/deliveries", requirePermission("PROJECT_WRITE"), createProcurementDelivery);
