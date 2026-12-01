import { Router } from "express";
import { authenticate } from "../middleware/authenticate";
import { requirePermission } from "../authz/permissions";
import * as c from "../controllers/programme.controller";

export const programmeRouter = Router();
programmeRouter.use(authenticate);
programmeRouter.post("/", c.createProgramme);
programmeRouter.get("/project/:projectId", c.getProgramme);
programmeRouter.post("/:programmeId/submit", c.submitProgramme);
programmeRouter.post("/:programmeId/approve", c.approveProgramme);
programmeRouter.post("/:programmeId/reject", c.rejectProgramme);
programmeRouter.post("/:programmeId/activities", c.addActivity);
programmeRouter.post("/:programmeId/dependencies", c.addDependency);
programmeRouter.delete("/dependencies/:dependencyId", c.removeDependency);
programmeRouter.post("/:programmeId/recalculate", c.recalculate);
programmeRouter.get("/:programmeId/schedule", c.getSchedule);
programmeRouter.post("/:programmeId/comments", c.addComment);
programmeRouter.get("/:programmeId/comments", c.listComments);
programmeRouter.get("/:programmeId/history", c.getHistory);
programmeRouter.get("/templates", c.listTemplates);
programmeRouter.post("/templates", c.createTemplate);
programmeRouter.get("/:programmeId/calendar", c.getCalendar);
programmeRouter.patch("/:programmeId/calendar", c.updateCalendar);
programmeRouter.put("/calendars/:calendarId/holidays", c.updateHoliday || ((req,res)=>res.status(501).json({error:'NOT_IMPLEMENTED'})));
programmeRouter.put("/holidays/:holidayId", c.updateHoliday || ((req,res)=>res.status(501).json({error:'NOT_IMPLEMENTED'})));
programmeRouter.put("/calendars/:calendarId/exceptions", c.updateException || ((req,res)=>res.status(501).json({error:'NOT_IMPLEMENTED'})));
programmeRouter.put("/exceptions/:exceptionId", c.updateException || ((req,res)=>res.status(501).json({error:'NOT_IMPLEMENTED'})));
programmeRouter.patch("/activities/:activityId", c.updateActivity);
programmeRouter.delete("/activities/:activityId", c.deleteActivity);
programmeRouter.post("/:programmeId/activities/reorder", c.reorderActivities);
programmeRouter.patch("/dependencies/:dependencyId", authenticate, async (req:any,res:any)=>{ try{ const d = await require("../repositories/prisma").prisma.activityDependency.update({where:{id:req.params.dependencyId}, data:req.body}); res.status(501).json({ error: "NOT_IMPLEMENTED_SAFE" }); }catch(e:any){res.status(400).json({error:e.message});}});
programmeRouter.get("/project/:projectId/wbs", authenticate, async (req:any,res:any)=>{ res.json({}); });
programmeRouter.get("/project/:projectId/my-activities", c.getMyProgrammeActivities);

// aliases for compatibility
programmeRouter.get("/:programmeId/calendar", authenticate, c.getCalendar);
programmeRouter.put("/:programmeId/calendar", authenticate, c.updateCalendar);
programmeRouter.patch("/:programmeId/calendar", authenticate, c.updateCalendar);

programmeRouter.get('/:programmeId/calendar', authenticate, c.getCalendar);
programmeRouter.patch('/:programmeId/calendar', authenticate, c.updateCalendar);
programmeRouter.put('/:programmeId/calendar', authenticate, c.updateCalendar);
programmeRouter.post('/calendars/:calendarId/holidays', authenticate, c.addHoliday);
programmeRouter.post('/calendars/:calendarId/exceptions', authenticate, c.addException);
programmeRouter.delete('/calendars/:calendarId/holidays/:holidayId', authenticate, c.deleteHoliday);
programmeRouter.delete('/calendars/:calendarId/exceptions/:exceptionId', authenticate, c.deleteException);
programmeRouter.put('/holidays/:holidayId', authenticate, c.updateHoliday);
programmeRouter.put('/exceptions/:exceptionId', authenticate, c.updateException);

// ===== Phase 2B.4: Revision API =====
programmeRouter.post("/programmes/:id/revisions", c.createRevision);
programmeRouter.get("/programmes/:id/revisions", c.listRevisions);
programmeRouter.get("/revisions/:id", c.getRevision);
programmeRouter.patch("/revisions/:id", c.updateRevision);
programmeRouter.post("/revisions/:id/submit", c.submitRevision);
programmeRouter.post("/revisions/:id/approve", c.approveRevision);
programmeRouter.post("/revisions/:id/reject", c.rejectRevision);
programmeRouter.post("/revisions/:id/withdraw", c.withdrawRevision);
programmeRouter.get("/revisions/:id/compare", c.compareRevision);
programmeRouter.get("/programmes/:id/baselines", c.listBaselines);
programmeRouter.get("/baselines/:id", c.getBaseline);
programmeRouter.post("/programmes/:id/baselines", authenticate, c.createBaseline);
programmeRouter.get("/programmes/:id/baselines/:baselineId/compare", c.compareBaseline);

// Aliases
programmeRouter.post("/:id/revisions", c.createRevision);
programmeRouter.get("/:id/revisions", c.listRevisions);

// ===== Phase 2C.1: Activity execution & progress tracking =====
import * as execC from "../controllers/programme-execution.controller";
programmeRouter.post("/:programmeId/activities/:activityId/progress", execC.recordProgress);
programmeRouter.get("/:programmeId/activities/:activityId/execution", execC.getActivityExecution);
programmeRouter.get("/:programmeId/activities/:activityId/progress-history", execC.getActivityHistory);
programmeRouter.get("/:programmeId/execution", execC.getProjectExecution);
programmeRouter.get("/:programmeId/activities/:activityId/progress-evidence", execC.getProgressEvidence);

programmeRouter.get("/project/:projectId/planning-summary", c.getPlanningSummary);
programmeRouter.get("/project/:projectId/calendar-events", c.getCalendarEvents);
