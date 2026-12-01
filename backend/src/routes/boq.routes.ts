import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz/permissions";
import {
  approveBoq,
  createBoq,
  createBoqFromTemplate,
  createBoqItem,
  createBoqSection,
  createBoqVariation,
  deleteBoqItem,
  deleteBoqSection,
  getBoq,
  listBoqTemplates,
  listBoqs,
  rejectBoq,
  submitBoqForApproval,
  updateBoq,
  updateBoqItem,
  updateBoqSection,
  upsertBoqAdjustments,
} from "../controllers/boq.controller";
import {
  createBoqActivityMapping,
  listBoqActivityMappings,
  getBoqActivityMapping,
  listActivityMappings,
  supersedeBoqActivityMapping,
} from "../controllers/boqActivityMapping.controller";

export const boqRouter = Router();

boqRouter.use(authenticate);
boqRouter.get("/", listBoqs);
boqRouter.get("/templates", listBoqTemplates);
boqRouter.post("/", requirePermission("CONTRACT_WRITE"), createBoq);
boqRouter.post("/from-template", requirePermission("CONTRACT_WRITE"), createBoqFromTemplate);
boqRouter.get("/:boqId", getBoq);
boqRouter.patch("/:boqId", requirePermission("CONTRACT_WRITE"), updateBoq);
boqRouter.post("/:boqId/submit", requirePermission("CONTRACT_WRITE"), submitBoqForApproval);
boqRouter.post("/:boqId/approve", requirePermission("CONTRACT_WRITE"), approveBoq);
boqRouter.post("/:boqId/reject", requirePermission("CONTRACT_WRITE"), rejectBoq);
boqRouter.post("/:boqId/variations", requirePermission("VARIATION_CREATE"), createBoqVariation);
boqRouter.post("/:boqId/sections", requirePermission("CONTRACT_WRITE"), createBoqSection);
boqRouter.patch("/sections/:sectionId", requirePermission("CONTRACT_WRITE"), updateBoqSection);
boqRouter.delete("/sections/:sectionId", requirePermission("CONTRACT_WRITE"), deleteBoqSection);
boqRouter.post("/:boqId/items", requirePermission("CONTRACT_WRITE"), createBoqItem);
boqRouter.patch("/items/:itemId", requirePermission("CONTRACT_WRITE"), updateBoqItem);
boqRouter.delete("/items/:itemId", requirePermission("CONTRACT_WRITE"), deleteBoqItem);
boqRouter.put("/:boqId/adjustments", requirePermission("CONTRACT_WRITE"), upsertBoqAdjustments);

// BOQ Activity Mapping routes
boqRouter.post("/:boqId/activity-mappings", requirePermission("CONTRACT_WRITE"), createBoqActivityMapping);
boqRouter.get("/activity-mappings", listBoqActivityMappings);
boqRouter.get("/activity-mappings/:mappingId", getBoqActivityMapping);
boqRouter.get("/programme/:programmeId/activities/:activityId/mappings", listActivityMappings);
boqRouter.post("/activity-mappings/:mappingId/supersede", requirePermission("CONTRACT_WRITE"), supersedeBoqActivityMapping);
