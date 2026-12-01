import { prisma } from "../../repositories/prisma";
import { assertProjectRead } from "./access";
import type { PublicUser } from "../../types";

type Item = { area: string; type: "BLOCKER"|"WARNING"; title: string; detail?: string; to?: string; recordId?: string };

function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0,0,0,0); return x; }

export const completionReadinessService = {
  async get(actor: PublicUser, projectId: string) {
    const project = await assertProjectRead(actor, projectId);
    const items: Item[] = [];
    // 1) Programme activities / actual completion status (approved baseline/executions). Never complete project just because activities marked complete.
    let programme: any = { approved: false, totalActivities: 0, completed: 0, inProgress: 0, notStarted: 0, delayed: 0, percent: null };
    try {
      const prog = await prisma.projectProgramme.findUnique({ where: { projectId }, include: { currentApprovedBaseline: true } as any });
      if (!prog || !(prog as any).currentApprovedBaseline?.snapshot) {
        items.push({ area: "PROGRAMME", type: "WARNING", title: "No approved programme baseline", detail: "Completion readiness cannot fully assess approved programme activities without an approved baseline." , to: `/projects/${projectId}/programme`});
      } else {
        programme.approved = true;
        const snapshot: any = (prog as any).currentApprovedBaseline.snapshot;
        const acts: any[] = Array.isArray(snapshot.activities) ? snapshot.activities : [];
        programme.totalActivities = acts.length;
        const execs = await (prisma as any).activityExecution.findMany({ where: { programmeId: prog.id } }).catch(()=>[]);
        const by = new Map(execs.map((e:any)=>[e.stableActivityId,e]));
        for (const a of acts) {
          const ex:any = by.get(String(a.sourceActivityId||a.id));
          if (ex?.status === "COMPLETED") programme.completed++; else if (ex?.status === "IN_PROGRESS") programme.inProgress++; else programme.notStarted++;
          const pf = a.plannedFinish ? new Date(a.plannedFinish) : (a.finishDate ? new Date(a.finishDate) : null);
          if (pf && startOfDay(pf) < startOfDay() && ex?.status !== "COMPLETED") { programme.delayed++; items.push({ area: "PROGRAMME", type: "BLOCKER", title: `Approved programme activity overdue/incomplete: ${a.name||a.sourceActivityId||a.id}`, detail: `Planned finish ${startOfDay(pf).toISOString().slice(0,10)}; status ${ex?.status||"NOT_STARTED"}`, to: `/projects/${projectId}/programme` }); }
          else if (ex?.status === "IN_PROGRESS") items.push({ area: "PROGRAMME", type: "WARNING", title: `Activity still in progress: ${a.name||a.sourceActivityId||a.id}`, detail: `${ex.percentComplete||0}% complete`, to: `/projects/${projectId}/programme` });
        }
        if (acts.length) programme.percent = Math.round((programme.completed / acts.length) * 100);
        if (programme.completed === acts.length && acts.length > 0) items.push({ area: "PROGRAMME", type: "WARNING", title: "All approved programme activities marked complete", detail: "This does not by itself make the project complete; inspections, defects, handover, contractual and payment conditions must still be assessed." , to: `/projects/${projectId}/programme`});
      }
    } catch {}

    // 2) Outstanding site issues and corrective actions
    try {
      const issues = await (prisma as any).siteIssue.findMany({ where: { projectId, status: { in: ["OPEN","IN_PROGRESS","BLOCKED"] } }, select: { id:true,title:true,status:true,priority:true,visibility:true,targetResolutionDate:true } }).catch(()=>[]);
      for (const i of issues) items.push({ area: "SITE_ISSUES", type: ["CRITICAL","HIGH"].includes(i.priority)||i.status==="BLOCKED"?"BLOCKER":"WARNING", title: `Outstanding site issue: ${i.title}`, detail: `${i.status} / ${i.priority}`, to: `/projects/${projectId}/site-operations/issues`, recordId: i.id });
      const inspections = await (prisma as any).siteInspection.findMany({ where: { projectId, OR: [{ outcome: "PENDING" }, { outcome: "FAIL" }, { outcome: "CONDITIONAL" }] }, include: { CorrectiveActions: true } }).catch(()=>[]);
      for (const ins of inspections) {
        items.push({ area: "INSPECTIONS", type: ins.outcome==="FAIL"||ins.outcome==="PENDING"?"BLOCKER":"WARNING", title: `Inspection outstanding: ${ins.inspectionType}`, detail: `Outcome ${ins.outcome}`, to: `/projects/${projectId}/site-operations/inspections`, recordId: ins.id });
        for (const ca of ins.CorrectiveActions||[]) if (!["VERIFIED","CLOSED"].includes(ca.status)) items.push({ area: "CORRECTIVE_ACTIONS", type: "BLOCKER", title: `Corrective action outstanding`, detail: `${ca.status}: ${String(ca.description||"").slice(0,120)}`, to: `/projects/${projectId}/site-operations/inspections`, recordId: ca.id });
      }
    } catch {}

    // 3) Required completion evidence/documents (handover items tracked separately; also highlight missing shared evidence heuristics)
    const handover = await (prisma as any).handoverItem.findMany({ where: { projectId }, select: { id:true,category:true,title:true,status:true,required:true,dueDate:true } }).catch(()=>[]);
    for (const h of handover) if (h.required && !["ACCEPTED","NOT_APPLICABLE"].includes(h.status)) items.push({ area: "HANDOVER", type: h.status==="REJECTED"||h.status==="REQUIRED"?"BLOCKER":"WARNING", title: `Handover item not accepted: ${h.title}`, detail: `${h.category} · ${h.status}`, to: `/projects/${projectId}/completion-handover`, recordId: h.id });
    if (!handover.length) items.push({ area: "HANDOVER", type: "WARNING", title: "No handover checklist items recorded", detail: "Record required handover documents/items (as-builts, O&M, warranties, keys, training, outstanding work) before final completion decisions.", to: `/projects/${projectId}/completion-handover` });

    // 4) Outstanding contractual instructions, variations and EOT decisions
    try {
      const comms = await (prisma as any).projectCommunication.findMany({ where: { projectId, OR: [{ status: { in: ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"] } }, { category: "INSTRUCTION", requiresAcknowledgement: true, status: { in: ["SUBMITTED","AWAITING_RESPONSE","RESPONDED","REOPENED"] } }] }, select: { id:true,reference:true,subject:true,category:true,status:true,requiresAcknowledgement:true } }).catch(()=>[]);
      for (const c of comms) items.push({ area: "CONTRACTUAL", type: c.category==="INSTRUCTION"?"BLOCKER":"WARNING", title: `Outstanding ${c.category.toLowerCase()}: ${c.reference}`, detail: `${c.subject} (${c.status}${c.requiresAcknowledgement?"; acknowledgement required":""})`, to: `/projects/${projectId}/communications/${c.id}`, recordId: c.id });
      const vars = await (prisma as any).contractAdminVariation.findMany({ where: { projectId, status: { in: ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"] } }, select: { id:true,reference:true,title:true,status:true } }).catch(()=>[]);
      for (const v of vars) items.push({ area: "CONTRACTUAL", type: "WARNING", title: `Variation decision outstanding: ${v.reference}`, detail: `${v.title} (${v.status})`, to: `/projects/${projectId}/contract-admin/variations/${v.id}`, recordId: v.id });
      const eots = await (prisma as any).extensionOfTimeApplication.findMany({ where: { projectId, status: { in: ["SUBMITTED","UNDER_REVIEW","CLARIFICATION_REQUESTED"] } }, select: { id:true,reference:true,title:true,status:true } }).catch(()=>[]);
      for (const e of eots) items.push({ area: "CONTRACTUAL", type: "WARNING", title: `EOT decision outstanding: ${e.reference}`, detail: `${e.title} (${e.status})`, to: `/projects/${projectId}/contract-admin/eot/${e.id}`, recordId: e.id });
    } catch {}

    // 5) Outstanding materials/delivery issues
    try {
      const deliveries = await prisma.procurementDelivery.findMany({ where: { ProcurementRequest: { projectId } } as any, select: { id:true,procurementRequestId:true,receivedConfirmed:true,shortageNotes:true,damageNotes:true } }).catch(()=>[] as any[]);
      for (const d of deliveries) {
        if (!d.receivedConfirmed) items.push({ area: "MATERIALS", type: "WARNING", title: "Delivery awaiting confirmation", detail: "A procurement delivery is not confirmed received.", to: `/projects/${projectId}/site-operations/materials`, recordId: d.procurementRequestId });
        if (d.shortageNotes || d.damageNotes) items.push({ area: "MATERIALS", type: "BLOCKER", title: "Material shortage/damage unresolved", detail: String(d.shortageNotes||d.damageNotes).slice(0,120), to: `/projects/${projectId}/site-operations/materials`, recordId: d.id });
      }
    } catch {}

    // Defects
    const defects = await (prisma as any).projectDefect.findMany({ where: { projectId }, select: { id:true,reference:true,description:true,status:true,severity:true,agreedRectificationDate:true,visibility:true } }).catch(()=>[]);
    for (const d of defects) if (["OPEN","RECTIFIED","REOPENED"].includes(d.status)) items.push({ area: "DEFECTS", type: d.status==="RECTIFIED"?"WARNING":"BLOCKER", title: `Defect not closed: ${d.reference}`, detail: `${d.status}/${d.severity} - ${String(d.description||"").slice(0,100)}`, to: `/projects/${projectId}/completion-handover`, recordId: d.id });

    // Completion/payment relationship (expose only; never auto-approve/release/change)
    const agreement = project.PaymentAgreement || await prisma.paymentAgreement.findUnique({ where: { projectId } }).catch(()=>null);
    let completionLinkedPayment: any = null;
    if (agreement) {
      const ms = await prisma.milestone.findMany({ where: { projectId }, select: { id:true,name:true,status:true } as any, take: 100 }).catch(()=>[] as any[]);
      const candidates = ms.filter((m:any)=>/completion|handover|practical|final/i.test(String(m.name||"")));
      completionLinkedPayment = {
        hasPaymentAgreement: true,
        contractValueMinor: (agreement as any).contractValueMinor,
        currency: (agreement as any).currency,
        linkedMilestoneCandidates: candidates,
        note: "If a contract/payment agreement defines a completion-linked milestone, its existing authorized approval workflow is required. Completion acceptance does not release escrow, approve payment requests, or change payment milestones automatically.",
      };
      if (candidates.length) items.push({ area: "PAYMENT", type: "WARNING", title: "Completion-linked payment milestone(s) may exist", detail: `Review milestone(s): ${candidates.map((c:any)=>c.name).join(", ")}. Use existing authorized payment workflow; no automatic release/approval/milestone change.`, to: `/projects/${projectId}` });
    }

    const applications = await (prisma as any).completionApplication.findMany({ where: { projectId }, orderBy: { createdAt: "desc" }, include: { History: { orderBy: { createdAt: "desc" }, take: 8 }, EvidenceLinks: true } }).catch(()=>[]);
    const blockers = items.filter(i=>i.type==="BLOCKER");
    const warnings = items.filter(i=>i.type==="WARNING");
    return {
      projectId, projectName: project.name, lifecycleStatus: project.lifecycleStatus,
      summary: {
        blockers: blockers.length, warnings: warnings.length,
        canMarkComplete: false, // explicit authorized completion decision required; readiness never auto-completes
        note: "Project is not marked complete by readiness. Practical completion, final completion, and defects closure are distinct explicit authorized decisions.",
      },
      programme, handoverSummary: { total: handover.length, requiredOpen: handover.filter((h:any)=>h.required && !["ACCEPTED","NOT_APPLICABLE"].includes(h.status)).length, accepted: handover.filter((h:any)=>h.status==="ACCEPTED").length },
      defectSummary: { total: defects.length, open: defects.filter((d:any)=>["OPEN","RECTIFIED","REOPENED"].includes(d.status)).length, verifiedClosed: defects.filter((d:any)=>d.status==="VERIFIED_CLOSED").length },
      completionLinkedPayment,
      blockers, warnings,
      applications,
      generatedAt: new Date().toISOString(),
    };
  },
};
