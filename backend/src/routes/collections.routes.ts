import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { authorize } from "../middleware/authorize";
import {
  createCollection,
  submitCollection,
  getCollection,
  listCollections,
  cancelCollection,
  getCollectionEventsHandler,
  getProjectCollectionEventsHandler,
  getUnresolvedCollectionsHandler,
  getCollectionInvestigationHandler,
} from "../controllers/collections.controller";

const router = Router();

// Public provider callbacks are handled by the payment webhook controller
// (signature verification + collection callback processing).
router.use(authenticate);

router.post("/", createCollection);
router.post("/:collectionId/submit", submitCollection);
router.get("/:collectionId", getCollection);
router.get("/project/:projectId", listCollections);
router.post("/:collectionId/cancel", cancelCollection);

// Collection event APIs (project-scoped: client of project or admin).
router.get("/:collectionId/events", getCollectionEventsHandler);
router.get("/project/:projectId/events", getProjectCollectionEventsHandler);

// Admin-only operational reporting.
router.get("/admin/unresolved", authorize("ADMIN"), getUnresolvedCollectionsHandler);
router.get("/admin/:id/investigation", authorize("ADMIN"), getCollectionInvestigationHandler);

export const collectionsRouter = router;
