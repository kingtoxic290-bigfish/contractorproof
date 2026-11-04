import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz/permissions";
import {
  assignWorker,
  createTask,
  createWorker,
  listAssignments,
  listAttendance,
  listTasks,
  listWorkers,
  recordAttendance,
  updateTask,
} from "../controllers/workforce.controller";

export const workforceRouter = Router();

workforceRouter.use(authenticate);
// contractor-scoped
workforceRouter.post("/contractors/:contractorId/workers", createWorker);
workforceRouter.get("/contractors/:contractorId/workers", listWorkers);
// project-scoped
workforceRouter.post("/projects/:projectId/assignments", requirePermission("PROJECT_WRITE"), assignWorker);
workforceRouter.get("/projects/:projectId/assignments", listAssignments);
workforceRouter.post("/projects/:projectId/attendance", requirePermission("PROJECT_WRITE"), recordAttendance);
workforceRouter.get("/projects/:projectId/attendance", listAttendance);
workforceRouter.post("/projects/:projectId/tasks", requirePermission("PROJECT_WRITE"), createTask);
workforceRouter.get("/projects/:projectId/tasks", listTasks);
workforceRouter.patch("/tasks/:taskId", updateTask);
