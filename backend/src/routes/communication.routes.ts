import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import * as c from "../controllers/communication.controller";

export const communicationRouter = Router();
communicationRouter.use(authenticate);

communicationRouter.get("/projects/:projectId/communications", c.list);
communicationRouter.post("/projects/:projectId/communications", c.create);
communicationRouter.get("/communications/:id", c.get);
communicationRouter.patch("/communications/:id", c.update);
communicationRouter.post("/communications/:id/submit", c.submit);
communicationRouter.post("/communications/:id/respond", c.respond);
communicationRouter.post("/communications/:id/acknowledge", c.acknowledge);
communicationRouter.post("/communications/:id/close", c.close);
communicationRouter.post("/communications/:id/reopen", c.reopen);
communicationRouter.post("/communications/:id/evidence", c.addEvidence);
