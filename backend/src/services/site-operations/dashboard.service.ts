import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";
import { assertCanReadSiteProject, isAssignedContractor } from "./site-access";

function startOfDay(d: Date) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function endOfDay(d: Date) { const x = new Date(d); x.setHours(23,59,59,999); return x; }

function mapMaterials(requests: any[]) {
  return (requests||[]).map((r:any)=>{
    const deliveries = r.ProcurementDelivery||[];
    const receivedConfirmed = deliveries.filter((d:any)=>d.receivedConfirmed);
    const expectedQty = deliveries.reduce((n:number,d:any)=>n + Number(d.expectedQuantity ?? d.receivedQuantity ?? 0), 0);
    const receivedQty = deliveries.reduce((n:number,d:any)=>n + Number(d.receivedQuantity ?? 0), 0);
    const discrepancies = deliveries.filter((d:any)=> d.shortageNotes || d.damageNotes || (d.expectedQuantity!=null && d.receivedQuantity!=null && Number(d.receivedQuantity)<Number(d.expectedQuantity)));
    const ordered = ["ORDERED","PAID","DELIVERED","COMPLETED"].includes(String(r.status||"")) || (r.ProcurementPurchase||[]).length>0;
    const expected = deliveries.length>0 && !receivedConfirmed.length;
    const received = receivedConfirmed.length>0;
    return {
      requestId: r.id, status: r.status, supplierName: r.supplierName,
      state: received && discrepancies.length ? "RECEIVED_WITH_ISSUES" : received ? "RECEIVED_CONFIRMED" : expected ? "EXPECTED" : ordered ? "ORDERED" : "REQUESTED",
      ordered, expected, receivedConfirmed: received,
      shortage: discrepancies.some((d:any)=>!!d.shortageNotes || (d.expectedQuantity!=null && d.receivedQuantity!=null && Number(d.receivedQuantity)<Number(d.expectedQuantity))),
      damaged: discrepancies.some((d:any)=>!!d.damageNotes),
      expectedQuantity: expectedQty||null, receivedQuantity: receivedQty||null,
      outstanding: (ordered && !received) || discrepancies.length>0,
      discrepancies: discrepancies.map((d:any)=>({ id:d.id, shortageNotes:d.shortageNotes, damageNotes:d.damageNotes, expectedQuantity:d.expectedQuantity, receivedQuantity:d.receivedQuantity })),
      deliveries: deliveries.map((d:any)=>({ id:d.id, status:d.status, deliveredAt:d.deliveredAt, receivedConfirmed:!!d.receivedConfirmed, expectedQuantity:d.expectedQuantity, receivedQuantity:d.receivedQuantity, shortageNotes:d.shortageNotes, damageNotes:d.damageNotes })),
      items: r.ProcurementRequestItem || [],
    };
  });
}

export const siteDashboardService = {
  async get(actor: PublicUser, projectId: string, dateStr?: string) {
    const project = await assertCanReadSiteProject(actor, projectId);
    const internal = actor.role === "ADMIN" || isAssignedContractor(actor, project);
    const day = dateStr ? new Date(dateStr) : new Date();
    const from = startOfDay(day); const to = endOfDay(day);
    const sharedOnly = internal ? {} : { visibility: "SHARED_WITH_CLIENT" as const };

    let programme: any = null;
    try {
      programme = await (prisma as any).projectProgramme.findFirst({ where: { projectId, status: "APPROVED" }, include: { baselines: { orderBy: { approvedAt: "desc" }, take: 1 } } });
      if (!programme) programme = await (prisma as any).projectProgramme.findFirst({ where: { projectId, status: "APPROVED" }, include: { currentApprovedBaseline: true } });
      if (programme?.currentApprovedBaseline && !programme?.baselines?.length) programme.baselines = [programme.currentApprovedBaseline];
    } catch { programme = null; }
    const baseline = programme?.baselines?.[0];
    const snapshot: any = baseline?.snapshot || {};
    const acts: any[] = Array.isArray(snapshot.activities) ? snapshot.activities : [];
    const executions = programme ? await (prisma as any).activityExecution.findMany({ where: { programmeId: programme.id } }).catch(()=>[]) : [];
    const execById = new Map((executions||[]).map((e:any)=>[e.stableActivityId,e]));
    const plannedToday: any[] = []; const inProgress: any[] = []; const completedToday: any[] = []; const overdue: any[] = []; const blocked: any[] = []; const carriedOver: any[] = [];
    for (let i = 0; i < acts.length; i++) {
      const a = acts[i];
      const id = a.sourceActivityId || a.id;
      const ex: any = execById.get(id);
      const plannedStart = a.plannedStart ? new Date(a.plannedStart) : (a.startDate ? new Date(a.startDate) : null);
      const plannedFinish = a.plannedFinish ? new Date(a.plannedFinish) : (a.finishDate ? new Date(a.finishDate) : null);
      const status = ex?.status || "NOT_STARTED";
      const row = {
        stableActivityId: id, activityId: a.id, name: a.name, description: a.description||null,
        wbsRef: a.wbsCode || a.code || a.sequence || String(i+1),
        durationDays: a.durationDays ?? null, responsibleLabel: a.responsibleLabel||a.responsible||null,
        responsibleWorkerId: a.responsibleWorkerId||null,
        plannedStart, plannedFinish, status, percentComplete: ex?.percentComplete ?? 0,
        actualStartDate: ex?.actualStartDate||null, actualFinishDate: ex?.actualFinishDate||null,
        lastProgressNote: ex?.lastProgressNote || null,
        isUnassigned: !(a.responsibleLabel || a.responsible || a.responsibleWorkerId),
      };
      const spansDay = !!(plannedStart && plannedFinish && from <= plannedFinish && to >= plannedStart);
      const startedBefore = !!(plannedStart && startOfDay(plannedStart) < from);
      if (spansDay) plannedToday.push({ ...row, carriedOver: startedBefore && status !== "COMPLETED" });
      if (startedBefore && plannedFinish && startOfDay(plannedFinish) >= from && status !== "COMPLETED" && !spansDay) carriedOver.push(row);
      if (status === "IN_PROGRESS" || (ex?.percentComplete > 0 && ex?.percentComplete < 100 && status !== "COMPLETED")) inProgress.push(row);
      if (status === "BLOCKED" || status === "ON_HOLD") blocked.push(row);
      if (status === "COMPLETED" && ex?.actualFinishDate && new Date(ex.actualFinishDate) >= from && new Date(ex.actualFinishDate) <= to) completedToday.push(row);
      if (plannedFinish && plannedFinish < from && status !== "COMPLETED") overdue.push(row);
    }
    // de-duplicate inProgress/blocked against unique ids
    const uniq = (arr:any[]) => Array.from(new Map(arr.map(x=>[x.stableActivityId,x])).values());


    const openIssueStatuses = ["OPEN","IN_PROGRESS","BLOCKED"];
    const [openIssues, pendingInspections, recentDiaries, diaryToday, progressToday, requests] = await Promise.all([
      (prisma as any).siteIssue.findMany({ where: { projectId, status: { in: openIssueStatuses }, ...sharedOnly }, orderBy: { dateRaised: "desc" }, take: 30 }).catch(()=>[]),
      (prisma as any).siteInspection.findMany({ where: { projectId, ...sharedOnly, OR: [{ outcome: "PENDING" }, { outcome: "FAIL" }, { outcome: "CONDITIONAL" }] }, include: { CorrectiveActions: true }, orderBy: { inspectionDate: "desc" }, take: 30 }).catch(()=>[]),
      (prisma as any).siteDiary.findMany({ where: { projectId, ...sharedOnly }, orderBy: [{ reportDate: "desc" }, { createdAt: "desc" }], take: 10, select: { id:true, reportDate:true, summary:true, status:true, visibility:true, isFinalized:true } }).catch(()=>[]),
      (prisma as any).siteDiary.findMany({ where: { projectId, reportDate: { gte: from, lte: to }, ...sharedOnly }, orderBy: [{ createdAt: "desc" }], take: 5, select: { id:true, reportDate:true, summary:true, status:true, visibility:true, isFinalized:true } }).catch(()=>[]),
      programme ? (prisma as any).activityProgressUpdate.findMany({ where: { programmeId: programme.id, reportedAt: { gte: from, lte: to } }, orderBy: { reportedAt: "desc" }, take: 20, include: { reportedBy: { select: { id:true, fullName:true } }, evidenceLinks: true } }).catch(()=>[]) : Promise.resolve([]),
      (prisma as any).procurementRequest.findMany({ where: { projectId }, include: { ProcurementPurchase: true, ProcurementDelivery: { orderBy: { deliveredAt: "desc" } }, ProcurementRequestItem: true }, orderBy: { createdAt: "desc" }, take: 100 }).catch(()=>[]),
    ]);

    const correctiveActions = (pendingInspections||[]).flatMap((i:any)=>(i.CorrectiveActions||[]).filter((c:any)=>!["VERIFIED","CLOSED"].includes(c.status)).map((c:any)=>({ ...c, inspectionId: i.id, inspectionType: i.inspectionType })));
    const materials = mapMaterials(requests);
    const materialAttention = materials.filter((m:any)=>m.outstanding);
    const siteEvidenceToday = await (prisma as any).siteDiaryEvidence.findMany({ where: { Diary: { projectId, ...sharedOnly }, createdAt: { gte: from, lte: to } }, orderBy: { createdAt: "desc" }, take: 30, include: { Evidence: { select: { id:true, fileName:true, mimeType:true } } } }).catch(()=>[]);

    let workforce: any = null;
    let attendanceRecords: any[] = [];
    if (internal) {
      const [assignments, attendance] = await Promise.all([
        (prisma as any).workerAssignment.findMany({ where: { projectId, isActive: true }, include: { Worker: { select: { id:true, firstName:true, lastName:true, role:true } } } }).catch(()=>[]),
        (prisma as any).attendance.findMany({ where: { projectId, date: { gte: from, lte: to } }, include: { Worker: { select: { id:true, firstName:true, lastName:true } } } }).catch(()=>[]),
      ]);
      // Privacy-safe attendance: expose operational status/name only; no worker contact/internal notes.
      attendanceRecords = (attendance||[]).map((a:any)=>({ id:a.id, workerId:a.workerId, workerName:a.Worker?`${a.Worker.firstName||""} ${a.Worker.lastName||""}`.trim():null, status:a.status, hoursWorked:a.hoursWorked }));
      workforce = {
        assignedWorkers: (assignments||[]).length,
        attendanceSummary: { total: attendance.length, present: attendance.filter((a:any)=>a.status==="PRESENT").length, absent: attendance.filter((a:any)=>a.status==="ABSENT").length, other: attendance.filter((a:any)=>!["PRESENT","ABSENT"].includes(a.status)).length },
      };
    }

    let followUps: any[] = [];
    try {
      // Reuse existing Action Centre (no duplicate records/engine); read reflects source state.
      const { actionCentreService } = await import("../action-centre/action-centre.service");
      const ac = await actionCentreService.portfolio(actor, projectId);
      followUps = (ac?.actions||[]).filter((a:any)=> ["OVERDUE","DUE_TODAY","AWAITING_RESPONSE"].includes(a.urgency)).slice(0, 50);
    } catch {}

    let communicationsAttention: any[] = [];
    if (internal) {
      try {
        // Internal/authorized summary only; no private content leakage to clients.
        const comms = await (prisma as any).projectCommunication.findMany({ where: { projectId, status: { in: ["SENT","OPEN","AWAITING_RESPONSE","PENDING"] } as any }, orderBy: { updatedAt: "desc" }, take: 10, select: { id:true, subject:true, status:true, priority:true, updatedAt:true, visibility:true } }).catch(()=>[]);
        communicationsAttention = comms;
      } catch {}
    }

    const diaryStatus = diaryToday.length ? (diaryToday[0].isFinalized ? "FINALIZED" : diaryToday[0].status || "DRAFT") : "NOT_STARTED";
    const evidenceTodayCount = (siteEvidenceToday||[]).length + (progressToday||[]).reduce((n:number,p:any)=>n + ((p.evidenceLinks||[]).length), 0);

    return {
      projectId,
      programmeId: programme?.id || null,
      date: from.toISOString().slice(0,10),
      internal,
      counts: {
        plannedToday: plannedToday.length, inProgress: inProgress.length, completedToday: completedToday.length,
        overdueOrDelayed: overdue.length, openIssues: (openIssues||[]).length, pendingInspections: (pendingInspections||[]).length,
        correctiveActions: correctiveActions.length, materialsAttention: materialAttention.length, followUps: followUps.length,
        progressUpdatesToday: (progressToday||[]).length, evidenceToday: evidenceTodayCount,
      },
      dailyWork: { plannedToday, carriedOver: uniq(carriedOver), inProgress: uniq(inProgress), completedToday, overdue: uniq(overdue), blocked: uniq(blocked) },
      plannedToday, inProgress: uniq(inProgress), completedToday, overdueOrDelayed: uniq(overdue), blocked: uniq(blocked), carriedOver: uniq(carriedOver),
      workforce, // null for non-internal
      attendanceRecords: internal ? attendanceRecords : [],
      diary: { status: diaryStatus, today: diaryToday, recent: recentDiaries },
      progressUpdatesToday: progressToday,
      siteEvidenceToday,
      materials: materialAttention,
      materialsAllCount: materials.length,
      outstandingIssues: openIssues,
      pendingInspections,
      correctiveActions,
      followUps,
      communicationsAttention: internal ? communicationsAttention : [],
      briefing: {
        reported: true,
        plannedActivities: plannedToday.length,
        completedOrProgressedToday: completedToday.length + (progressToday||[]).length,
        overdueOrBlocked: uniq(overdue).length + uniq(blocked).length,
        workersPresent: internal ? (workforce?.attendanceSummary?.present ?? null) : null,
        workersAbsent: internal ? (workforce?.attendanceSummary?.absent ?? null) : null,
        materialsNeedingAttention: materialAttention.length,
        openIssuesAndCorrective: (openIssues||[]).length + correctiveActions.length,
        outstandingFollowUps: followUps.length,
        note: "Briefing is derived from existing records and calculated indicators; figures are not independently verified physical completion.",
      },
      safeguards: { aggregatedReadOnly: true, usesExistingRecords: true, backendAuthorization: true, clientWorkforcePrivate: true, noBaselineMutation: true, appendOnlyProgress: true },
    };
  },
};
