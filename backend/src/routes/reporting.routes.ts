import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { contractorPortfolioReport, projectPerformanceReport, listReportSnapshots, createReportSnapshot, getReportSnapshot, shareReportSnapshot } from "../controllers/reporting.controller";

export const reportingRouter = Router();
reportingRouter.use(authenticate);
reportingRouter.get("/contractor/reports/portfolio", contractorPortfolioReport);
reportingRouter.get("/projects/:projectId/reports/performance", projectPerformanceReport);
reportingRouter.get("/projects/:projectId/reports/snapshots", listReportSnapshots);
reportingRouter.post("/projects/:projectId/reports/snapshots", createReportSnapshot);
reportingRouter.get("/projects/:projectId/reports/snapshots/:snapshotId", getReportSnapshot);
reportingRouter.post("/projects/:projectId/reports/snapshots/:snapshotId/share", shareReportSnapshot);
