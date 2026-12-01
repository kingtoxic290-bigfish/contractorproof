import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import { assertCanReadProject, projectListWhere } from "../access.service";
import { postHandoverActionCentreActions } from "../post-handover/action-centre";
import type { PublicUser } from "../../types";

type Urgency = "OVERDUE" | "DUE_TODAY" | "UPCOMING" | "AWAITING_RESPONSE";
export type ActionItem = {
  id: string; projectId: string; projectName: string; type: string; urgency: Urgency;
  title: string; detail?: string; dueDate?: string | null; status?: string | null;
  to: string; recordId?: string; private?: boolean;
  // Client decision workflow metadata (additive; derived from persisted source records).
  reason?: string | null;
  submittedBy?: string | null;
  submittedAt?: string | null;
  supportingCount?: number | null;
  authorizedActions?: string[];
  nextResponsible?: string | null;
};

function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function endOfDay(d = new Date()) { const x = new Date(d); x.setHours(23,59,59,999); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x; }
function isAssignedContractor(project: any, actor: PublicUser) {
  return actor.role === "CONTRACTOR" && project?.Contractor?.userId === actor.id;
}
function urgencyForDue(due: Date | null | undefined, today = startOfDay()): Urgency | null {
  if (!due) return null;
  const dd = startOfDay(new Date(due));
  if (dd.getTime() < today.getTime()) return "OVERDUE";
  if (dd.getTime() === today.getTime()) return "DUE_TODAY";
  if (dd.getTime() <= addDays(today, 7).getTime()) return "UPCOMING";
  return null;
}

async function accessibleProjects(actor: PublicUser, projectId?: string) {
  if (projectId) {
    await assertCanReadProject(actor, projectId);
    const p = await prisma.project.findUnique({ where: { id: projectId }, include: { Contractor: true } });
    if (!p) throw new ApiError(404, "PROJECT_NOT_FOUND", "project not found");
    return [p as any];
  }
  return prisma.project.findMany({ where: projectListWhere(actor), include: { Contractor: true }, orderBy: { createdAt: "desc" }, take: 100 }) as any;
}

async function programmeActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  const ids = projects.map(p => p.id);
  if (!ids.length) return items;
  const programmes = await prisma.projectProgramme.findMany({
    where: { projectId: { in: ids } },
    include: { ProgrammeRevision: { where: { status: { in: ["DRAFT","SUBMITTED"] } }, orderBy: { updatedAt: "desc" }, take: 20 }, Project: { select: { id: true, name: true } } },
  }) as any[];
  const today = startOfDay();
  const soon = endOfDay(addDays(today, 7));
  for (const prog of programmes) {
    const projectName = prog.Project?.name || "Project";
    for (const rev of prog.ProgrammeRevision || []) {
      if (rev.status === "DRAFT") {
        // contractor prepares draft; only visible to internal/manage actors
        const pr = projects.find(p=>p.id===prog.projectId);
        if (isAssignedContractor(pr, actor) || actor.role === "ADMIN") {
          items.push({ id:`rev-${rev.id}`, projectId: prog.projectId, projectName, type:"PROGRAMME_REVISION", urgency:"AWAITING_RESPONSE", title:`Programme revision ${rev.revisionNumber} draft`, detail: rev.title || "Continue preparing revision", status: rev.status, to:`/revisions/${rev.id}`, recordId: rev.id, private:true });
        }
      } else if (rev.status === "SUBMITTED") {
        // awaiting decision by authorized reviewer (client/admin/homeowner policy handled by access; show to project readers)
        items.push({ id:`rev-${rev.id}`, projectId: prog.projectId, projectName, type:"PROGRAMME_REVISION", urgency:"AWAITING_RESPONSE", title:`Programme revision ${rev.revisionNumber} submitted`, detail:"Awaiting review/decision", status: rev.status, to:`/revisions/${rev.id}/review`, recordId: rev.id, reason:"A programme revision was submitted and requires an authorized review decision.", submittedAt: (rev.submittedAt||rev.createdAt||rev.updatedAt)?.toISOString?.()||null, authorizedActions: (actor.role==="CLIENT"||actor.role==="ADMIN")?["Approve revision","Reject revision (reason required)","Open comparison/history"]: ["Open comparison/history"], nextResponsible: "Client/admin reviewer" });
      }
    }
    // Fetch current approved baseline if programme is approved
    let currentBaseline: any = null;
    if (prog.status === "APPROVED" && prog.currentApprovedBaselineId) {
      currentBaseline = await prisma.programmeBaseline.findUnique({ where: { id: prog.currentApprovedBaselineId } });
    }
    if (!currentBaseline?.snapshot) continue;
    const snapshot: any = currentBaseline.snapshot;
    const acts: any[] = Array.isArray(snapshot.activities) ? snapshot.activities : [];
    const execs = await prisma.activityExecution.findMany({ where: { programmeId: prog.id } }).catch(()=>[]);
    const byId = new Map(execs.map((e:any)=>[e.stableActivityId,e]));
    for (const a of acts) {
      const stable = String(a.sourceActivityId || a.id);
      const ex: any = byId.get(stable);
      if (ex?.status === "COMPLETED") continue;
      const plannedStart = a.plannedStart ? new Date(a.plannedStart) : (a.startDate ? new Date(a.startDate) : null);
      const plannedFinish = a.plannedFinish ? new Date(a.plannedFinish) : (a.finishDate ? new Date(a.finishDate) : null);
      if (plannedFinish) {
        const pf = startOfDay(plannedFinish);
        if (pf < today) items.push({ id:`act-overdue-${prog.id}-${stable}`, projectId: prog.projectId, projectName, type:"PROGRAMME_ACTIVITY", urgency:"OVERDUE", title:`Activity overdue: ${a.name||stable}`, detail:`Planned finish ${pf.toISOString().slice(0,10)}`, dueDate: plannedFinish.toISOString(), status: ex?.status||"NOT_STARTED", to:`/projects/${prog.projectId}/programme`, recordId: stable });
        else if (pf.getTime() === today.getTime()) items.push({ id:`act-today-${prog.id}-${stable}`, projectId: prog.projectId, projectName, type:"PROGRAMME_ACTIVITY", urgency:"DUE_TODAY", title:`Activity due today: ${a.name||stable}`, dueDate: plannedFinish.toISOString(), status: ex?.status||"NOT_STARTED", to:`/projects/${prog.projectId}/programme`, recordId: stable });
        else if (pf <= soon) items.push({ id:`act-soon-${prog.id}-${stable}`, projectId: prog.projectId, projectName, type:"PROGRAMME_ACTIVITY", urgency:"UPCOMING", title:`Activity approaching: ${a.name||stable}`, dueDate: plannedFinish.toISOString(), status: ex?.status||"NOT_STARTED", to:`/projects/${prog.projectId}/programme`, recordId: stable });
      }
      if (ex?.status === "IN_PROGRESS") items.push({ id:`act-prog-${prog.id}-${stable}`, projectId: prog.projectId, projectName, type:"PROGRAMME_ACTIVITY", urgency:"AWAITING_RESPONSE", title:`Activity in progress: ${a.name||stable}`, detail:`${ex.percentComplete||0}% complete`, status: ex.status, to:`/projects/${prog.projectId}/programme`, recordId: stable });
      if (!ex && plannedStart && startOfDay(plannedStart) <= today && (!plannedFinish || startOfDay(plannedFinish) >= today)) {
        items.push({ id:`act-start-${prog.id}-${stable}`, projectId: prog.projectId, projectName, type:"PROGRAMME_ACTIVITY", urgency:"DUE_TODAY", title:`Activity planned today: ${a.name||stable}`, status:"NOT_STARTED", to:`/projects/${prog.projectId}/programme`, recordId: stable });
      }
    }
  }
  return items;
}

async function siteOpsActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  const today = startOfDay();
  for (const p of projects) {
    const internal = actor.role === "ADMIN" || isAssignedContractor(p, actor);
    const vis = internal ? {} : { visibility: "SHARED_WITH_CLIENT" as const };
    const projectName = p.name || "Project";
    // issues
    const issues = await (prisma as any).siteIssue.findMany({ where: { projectId: p.id, status: { in: ["OPEN","IN_PROGRESS","BLOCKED"] }, ...vis }, take: 50 }).catch(()=>[]);
    for (const i of issues) {
      const urg = urgencyForDue(i.targetResolutionDate, today) || (i.priority === "CRITICAL" || i.priority === "HIGH" ? "AWAITING_RESPONSE" : "UPCOMING");
      items.push({ id:`issue-${i.id}`, projectId:p.id, projectName, type:"SITE_ISSUE", urgency: urg, title:`Open issue: ${i.title}`, detail:`${i.status}/${i.priority}`, dueDate: i.targetResolutionDate?.toISOString?.()||null, status:i.status, to:`/projects/${p.id}/site-operations/issues`, recordId:i.id, private: i.visibility==="INTERNAL" });
    }
    // corrective actions / inspections
    const inspections = await (prisma as any).siteInspection.findMany({ where: { projectId: p.id, ...vis, OR: [{ outcome: "PENDING" }, { outcome: "FAIL" }, { outcome: "CONDITIONAL" }] }, include: { CorrectiveActions: true }, take: 50 }).catch(()=>[]);
    for (const ins of inspections) {
      items.push({ id:`insp-${ins.id}`, projectId:p.id, projectName, type:"SITE_INSPECTION", urgency: ins.outcome==="FAIL"?"OVERDUE":"AWAITING_RESPONSE", title:`Inspection needs attention: ${ins.inspectionType}`, detail: ins.outcome, status: ins.outcome, to:`/projects/${p.id}/site-operations/inspections`, recordId: ins.id, private: ins.visibility==="INTERNAL" });
      for (const ca of ins.CorrectiveActions||[]) {
        if (["VERIFIED","CLOSED"].includes(ca.status)) continue;
        const urg = urgencyForDue(ca.targetDate, today) || "AWAITING_RESPONSE";
        items.push({ id:`ca-${ca.id}`, projectId:p.id, projectName, type:"CORRECTIVE_ACTION", urgency: urg, title:`Corrective action open: ${String(ca.description||"").slice(0,80)}`, dueDate: ca.targetDate?.toISOString?.()||null, status: ca.status, to:`/projects/${p.id}/site-operations/inspections`, recordId: ca.id, private: ins.visibility==="INTERNAL" });
      }
    }
    // diaries: internal only to contractor/admin
    if (internal) {
      const diaries = await (prisma as any).siteDiary.findMany({ where: { projectId: p.id, isFinalized: false }, orderBy: { reportDate: "desc" }, take: 30 }).catch(()=>[]);
      for (const d of diaries) items.push({ id:`diary-${d.id}`, projectId:p.id, projectName, type:"SITE_DIARY", urgency:"AWAITING_RESPONSE", title:`Diary draft to finalize: ${new Date(d.reportDate).toISOString().slice(0,10)}`, status: d.status, to:`/projects/${p.id}/site-operations/diary`, recordId:d.id, private:true });
      const finalizedInternal = await (prisma as any).siteDiary.findMany({ where: { projectId: p.id, isFinalized: true, visibility: "INTERNAL" }, orderBy: { finalizedAt: "desc" }, take: 20 }).catch(()=>[]);
      for (const d of finalizedInternal) items.push({ id:`diary-pub-${d.id}`, projectId:p.id, projectName, type:"SITE_DIARY_PUBLISH", urgency:"UPCOMING", title:`Finalized diary can be shared: ${new Date(d.reportDate).toISOString().slice(0,10)}`, status:"FINALIZED_INTERNAL", to:`/projects/${p.id}/site-operations/reports`, recordId:d.id, private:true });
    }
  }
  return items;
}

async function communicationActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  const ids = projects.map(p=>p.id);
  if (!ids.length) return items;
  const rows = await (prisma as any).projectCommunication.findMany({ where: { projectId: { in: ids }, status: { in: ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"] } }, include: { Project: { select: { id:true, name:true } } }, take: 200 }).catch(()=>[]);
  const today = startOfDay();
  for (const r of rows as any[]) {
    const project = projects.find((p:any)=>p.id===r.projectId);
    if (!project) continue;
    const internal = actor.role === "ADMIN" || isAssignedContractor(project, actor);
    if (r.visibility === "INTERNAL" && !internal) continue;
    const projectName = r.Project?.name || project.name || "Project";
    const overdue = r.dueDate && startOfDay(new Date(r.dueDate)) < today;
    const canAct = actor.role==="ADMIN" || actor.role==="CLIENT" || isAssignedContractor(project, actor);
    const base = { projectId: r.projectId, projectName, to: `/projects/${r.projectId}/communications/${r.id}`, recordId: r.id, dueDate: r.dueDate?.toISOString?.() || null, status: r.status, private: r.visibility === "INTERNAL", submittedAt: (r.submittedAt||r.createdAt||r.updatedAt)?.toISOString?.()||null, reason: r.category==="INSTRUCTION"?"An instruction/communication requires acknowledgement or response." : "A communication requires a response or decision.", authorizedActions: canAct ? (r.category==="INSTRUCTION"?["Open thread","Respond","Acknowledge (if required)"]:["Open thread","Respond","Close/reopen via workflow"]) : ["Open thread"], nextResponsible: r.responsibleParty || (r.status==="RESPONDED"?"Originator/reviewer":"Addressed party") };
    if (overdue) items.push({ id:`comm-over-${r.id}`, ...base, type:"COMMUNICATION", urgency:"OVERDUE", title:`Overdue communication: ${r.reference} ${r.subject}`, detail:`${r.category} · ${r.status}` });
    if (r.category === "INSTRUCTION" && r.requiresAcknowledgement && ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"].includes(r.status)) {
      items.push({ id:`comm-ack-${r.id}`, ...base, type:"COMMUNICATION_ACK", urgency: overdue?"OVERDUE":"AWAITING_RESPONSE", title:`Instruction awaiting acknowledgement: ${r.reference}`, detail:r.subject });
    } else if (["SUBMITTED","AWAITING_RESPONSE","REOPENED"].includes(r.status)) {
      items.push({ id:`comm-resp-${r.id}`, ...base, type:"COMMUNICATION_RESPONSE", urgency: overdue?"OVERDUE":"AWAITING_RESPONSE", title:`Communication awaiting response: ${r.reference}`, detail:`${r.category} · ${r.subject}` });
    } else if (r.status === "RESPONDED") {
      items.push({ id:`comm-dec-${r.id}`, ...base, type:"COMMUNICATION_DECISION", urgency: overdue?"OVERDUE":"AWAITING_RESPONSE", title:`Response requires attention: ${r.reference}`, detail:r.subject });
    }
  }
  return items;
}

async function materialsActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  const ids = projects.map(p=>p.id);
  if (!ids.length) return items;
  const deliveries = await prisma.procurementDelivery.findMany({ where: { ProcurementRequest: { projectId: { in: ids } } }, include: { ProcurementRequest: { select: { id:true, projectId:true, supplierName:true, Project: { select:{ name:true } } } } } as any, orderBy: { deliveredAt: "desc" }, take: 200 }).catch(()=>[] as any[]);
  const seen = new Set<string>();
  for (const d of deliveries as any[]) {
    const projectId = d.ProcurementRequest?.projectId; if (!projectId) continue;
    const projectName = d.ProcurementRequest?.Project?.name || "Project";
    if (!d.receivedConfirmed) {
      const key = `del-unconf-${d.procurementRequestId}`;
      if (!seen.has(key)) { seen.add(key); items.push({ id:key, projectId, projectName, type:"MATERIAL_DELIVERY", urgency:"AWAITING_RESPONSE", title:`Delivery awaiting confirmation: ${d.ProcurementRequest?.supplierName||"supplier"}`, detail: d.shortageNotes||d.damageNotes||"Expected delivery not confirmed received", status:"EXPECTED", to:`/projects/${projectId}/site-operations/materials`, recordId: d.procurementRequestId }); }
    }
    if (d.shortageNotes || d.damageNotes) {
      items.push({ id:`del-issue-${d.id}`, projectId, projectName, type:"MATERIAL_ISSUE", urgency:"AWAITING_RESPONSE", title:`Delivery shortage/damage`, detail: String(d.shortageNotes||d.damageNotes).slice(0,120), status:"ISSUE", to:`/projects/${projectId}/site-operations/materials`, recordId: d.id });
    }
  }
  return items;
}



async function finalAccountActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  for (const p of projects as any[]) {
    const projectName = p.name || "Project";
    const rows = await ((prisma as any).finalAccount?.findMany({ where: { projectId: p.id, status: { in: ["SUBMITTED","RESUBMITTED","CLARIFICATION_REQUESTED","CORRECTION_REQUESTED","DISPUTED"] } }, take: 20 }) ?? []);
    for (const r of rows) items.push({ id:`fa-${r.id}`, projectId:p.id, projectName, type:"FINAL_ACCOUNT", urgency: ["SUBMITTED","RESUBMITTED","DISPUTED"].includes(r.status)?"AWAITING_RESPONSE":"UPCOMING", title:`Final account ${r.reference} ${String(r.status).toLowerCase().replace(/_/g," ")}`, detail:"Financial reconciliation record; no automatic escrow/payment/milestone changes.", status:r.status, to:`/projects/${p.id}/final-account`, recordId:r.id });
  }
  return items;
}

async function completionHandoverActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  for (const p of projects as any[]) {
    const projectName = p.name || "Project";
    const apps = await (prisma as any).completionApplication.findMany({ where: { projectId: p.id, status: { in: ["SUBMITTED","CORRECTION_REQUESTED"] } }, take: 20 }).catch(()=>[]);
    for (const a of apps) items.push({ id:`comp-${a.id}`, projectId:p.id, projectName, type:"COMPLETION_APPLICATION", urgency: a.status==="CORRECTION_REQUESTED"?"AWAITING_RESPONSE":"AWAITING_RESPONSE", title:`${a.type==="FINAL_COMPLETION"?"Final":"Practical"} completion ${String(a.status).toLowerCase().replace(/_/g," ")}`, detail:a.reference, status:a.status, to:`/projects/${p.id}/completion-handover`, recordId:a.id, submittedAt:(a.submittedAt||a.createdAt)?.toISOString?.()||null, reason:"A completion application requires an authorized client/admin decision through the existing workflow.", authorizedActions:(actor.role==="CLIENT"||actor.role==="ADMIN")?["Review evidence/readiness","Accept / request correction / reject via completion workflow"]: ["Open completion record"], nextResponsible:"Client/admin reviewer" });
    const hs = await (prisma as any).handoverItem.findMany({ where: { projectId: p.id, required: true, status: { in: ["REQUIRED","SUBMITTED","REJECTED"] } }, take: 40 }).catch(()=>[]);
    for (const h of hs) items.push({ id:`handover-${h.id}`, projectId:p.id, projectName, type:"HANDOVER_ITEM", urgency: h.status==="REJECTED"||h.status==="REQUIRED"?"AWAITING_RESPONSE":"UPCOMING", title:`Handover item: ${h.title}`, detail:`${h.category} · ${h.status}`, status:h.status, to:`/projects/${p.id}/completion-handover`, recordId:h.id });
    const defects = await (prisma as any).projectDefect.findMany({ where: { projectId: p.id, status: { in: ["OPEN","ACKNOWLEDGED","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","REOPENED","DISPUTED"] } }, take: 40 }).catch(()=>[]);
    for (const d of defects) items.push({ id:`defect-${d.id}`, projectId:p.id, projectName, type:"PROJECT_DEFECT", urgency: d.status==="RECTIFIED"?"AWAITING_RESPONSE":"OVERDUE", title:`Defect ${d.reference} ${String(d.status).toLowerCase().replace(/_/g," ")}`, detail:String(d.description||"").slice(0,100), status:d.status, to:`/projects/${p.id}/completion-handover`, recordId:d.id, dueDate:d.agreedRectificationDate?.toISOString?.()||null });
  }
  return items;
}

async function contractAdminActions(projects: any[], actor: PublicUser): Promise<ActionItem[]> {
  const items: ActionItem[] = [];
  for (const p of projects as any[]) {
    const projectName = p.name || "Project";
    const vars = await (prisma as any).contractAdminVariation.findMany({ where: { projectId: p.id, status: { in: ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"] } }, take: 50 }).catch(()=>[]);
    for (const v of vars) items.push({ id:`cavar-${v.id}`, projectId:p.id, projectName, type:"CONTRACT_VARIATION", urgency: v.status==="CLARIFICATION_REQUESTED"?"AWAITING_RESPONSE":"AWAITING_RESPONSE", title:`Variation ${v.reference} ${String(v.status).toLowerCase().replace(/_/g," ")}`, detail:v.title, status:v.status, to:`/projects/${p.id}/contract-admin/variations/${v.id}`, recordId:v.id, submittedAt:(v.submittedAt||v.createdAt)?.toISOString?.()||null, reason:"A contract variation needs review, clarification, or an authorized decision.", authorizedActions:(actor.role==="CLIENT"||actor.role==="ADMIN")?["Review details/evidence","Request clarification","Approve/reject via contract admin (version-checked)"]: ["Open variation"], nextResponsible:"Client/admin reviewer" });
    const eots = await (prisma as any).extensionOfTimeApplication.findMany({ where: { projectId: p.id, status: { in: ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"] } }, take: 50 }).catch(()=>[]);
    for (const e of eots) items.push({ id:`eot-${e.id}`, projectId:p.id, projectName, type:"EOT_APPLICATION", urgency: e.status==="CLARIFICATION_REQUESTED"?"AWAITING_RESPONSE":"AWAITING_RESPONSE", title:`EOT ${e.reference} ${String(e.status).toLowerCase().replace(/_/g," ")}`, detail:e.title, status:e.status, to:`/projects/${p.id}/contract-admin/eot/${e.id}`, recordId:e.id, submittedAt:(e.submittedAt||e.createdAt)?.toISOString?.()||null, reason:"An extension-of-time application needs review, clarification, or an authorized decision.", authorizedActions:(actor.role==="CLIENT"||actor.role==="ADMIN")?["Review delay event/evidence/mitigation","Request clarification","Approve/reject via contract admin (version-checked)"]: ["Open EOT"], nextResponsible:"Client/admin reviewer" });
  }
  return items;
}

export const actionCentreService = {
  async portfolio(actor: PublicUser, projectId?: string) {
    const projects = await accessibleProjects(actor, projectId);
    if (!projects.length) return { projects: [], actions: [], summary: { total:0, overdue:0, dueToday:0, upcoming:0, awaitingResponse:0 } };
    const [prog, site, mats, comms, contractAdmin, completion, finalAccounts, postHandover] = await Promise.all([
      programmeActions(projects, actor),
      siteOpsActions(projects, actor),
      materialsActions(projects, actor),
      communicationActions(projects, actor),
      contractAdminActions(projects, actor),
      completionHandoverActions(projects, actor),
      finalAccountActions(projects, actor),
      postHandoverActionCentreActions(projects, actor, { emitNotifications: false }),
    ]);
    // finance/private budget warnings: contractor/admin only, never sent to homeowners
    const finance: ActionItem[] = [];
    if (actor.role === "CONTRACTOR" || actor.role === "ADMIN") {
      for (const p of projects as any[]) {
        if (actor.role === "CONTRACTOR" && !isAssignedContractor(p, actor)) continue;
        try {
          // lightweight indicator only from existing finance overview; no private details exposed to others
          const { financeService } = await import("../finance.service");
          const ov = await financeService.getProjectFinanceOverview(actor, p.id);
          if (ov?.overBudget) finance.push({ id:`fin-${p.id}`, projectId:p.id, projectName:p.name, type:"FINANCE_WARNING", urgency:"AWAITING_RESPONSE", title:"Budget over consumed/reserved", detail:`Over budget by ${ov.overBudgetAmountMinor} (minor units)`, to:`/projects/${p.id}/finance`, private:true });
          else if (ov?.approvedBudgetMinor != null && ov?.totalConsumedOrReservedMinor != null && ov.approvedBudgetMinor > 0 && ov.totalConsumedOrReservedMinor / ov.approvedBudgetMinor >= 0.9) finance.push({ id:`fin-near-${p.id}`, projectId:p.id, projectName:p.name, type:"FINANCE_WARNING", urgency:"UPCOMING", title:"Budget nearing consumed/reserved threshold", to:`/projects/${p.id}/finance`, private:true });
        } catch {}
      }
    }
    const actions = [...prog, ...site, ...mats, ...comms, ...contractAdmin, ...completion, ...finalAccounts, ...postHandover, ...finance]
      .filter((a: ActionItem) => !a.private || actor.role === "ADMIN" || (projects as any[]).some((p:any)=>p.id===a.projectId && isAssignedContractor(p, actor)))
      .slice(0, 500);
    const order: Record<Urgency,number> = { OVERDUE:0, DUE_TODAY:1, AWAITING_RESPONSE:2, UPCOMING:3 };
    actions.sort((a,b)=> (order[a.urgency]-order[b.urgency]) || (a.dueDate||"z").localeCompare(b.dueDate||"z"));
    const summary = { total: actions.length, overdue: actions.filter(a=>a.urgency==="OVERDUE").length, dueToday: actions.filter(a=>a.urgency==="DUE_TODAY").length, upcoming: actions.filter(a=>a.urgency==="UPCOMING").length, awaitingResponse: actions.filter(a=>a.urgency==="AWAITING_RESPONSE").length };
    return { projects: (projects as any[]).map((p:any)=>({ id:p.id, name:p.name, lifecycleStatus:p.lifecycleStatus })), actions, summary, generatedAt: new Date().toISOString() };
  },
};
