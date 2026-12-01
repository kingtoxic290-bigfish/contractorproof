import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import {
  addTeamMember,
  allocateResource,
  calculateResourceCosts,
  createEquipment,
  createResourceUnavailability,
  createTeam,
  detectOverAllocations,
  getResourceAvailability,
  getResourceLoading,
  getResourceShortages,
  identifyLevelingConflicts,
  listAllocationsForActivity,
  listAllocationsForResource,
  listEquipment,
  listTeams,
  removeResourceAllocation,
  removeTeamMember,
  setResourceCalendar,
  updateResourceAllocation,
} from "../controllers/resource.controller";

export const resourceRouter = Router();

resourceRouter.use(authenticate);

// Equipment register (contractor-scoped)
resourceRouter.post("/contractors/:contractorId/equipment", createEquipment);
resourceRouter.get("/contractors/:contractorId/equipment", listEquipment);

// Teams (contractor-scoped)
resourceRouter.post("/contractors/:contractorId/teams", createTeam);
resourceRouter.get("/contractors/:contractorId/teams", listTeams);
resourceRouter.post("/teams/:teamId/members/:workerId", addTeamMember);
resourceRouter.delete("/teams/:teamId/members/:workerId", removeTeamMember);

// Project-scoped resource allocation
resourceRouter.post("/projects/:projectId/allocations", allocateResource);
resourceRouter.get("/activities/:activityId/allocations", listAllocationsForActivity);
resourceRouter.get("/resources/:resourceType/:resourceId/allocations", listAllocationsForResource);
resourceRouter.patch("/allocations/:allocationId", updateResourceAllocation);
resourceRouter.delete("/allocations/:allocationId", removeResourceAllocation);

// Resource availability and calendars
resourceRouter.get("/resources/:resourceType/:resourceId/availability", getResourceAvailability);
resourceRouter.post("/resources/:resourceType/:resourceId/calendar", setResourceCalendar);
resourceRouter.post("/resources/:resourceType/:resourceId/unavailability", createResourceUnavailability);

// Over-allocation detection and levelling
resourceRouter.get("/projects/:projectId/over-allocations", detectOverAllocations);
resourceRouter.get("/projects/:projectId/resource-shortages", getResourceShortages);
resourceRouter.get("/projects/:projectId/leveling", identifyLevelingConflicts);

// Resource costing
resourceRouter.get("/projects/:projectId/resource-costs", calculateResourceCosts);

// Resource loading for visualization
resourceRouter.get("/projects/:projectId/resource-loading", getResourceLoading);
