import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";
import { projectNotificationService, notifyPostHandoverEvent } from "../project-notification.service";

type Urgency = "OVERDUE" | "DUE_TODAY" | "UPCOMING" | "AWAITING_RESPONSE";
export type PostHandoverActionItem = { id:string; projectId:string; projectName:string; type:string; urgency:Urgency; title:string; detail?:string; dueDate?:string|null; status?:string|null; to:string; recordId?:string; private?:boolean };
function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x; }
function urgencyForDue(due: Date | null | undefined, today = startOfDay()): Urgency | null {
  if (!due) return null; const dd = startOfDay(new Date(due));
  if (dd.getTime() < today.getTime()) return "OVERDUE"; if (dd.getTime() === today.getTime()) return "DUE_TODAY"; if (dd.getTime() <= addDays(today, 7).getTime()) return "UPCOMING"; return null;
}
function isAssignedContractor(project:any, actor:PublicUser){ return actor.role==="CONTRACTOR" && project?.Contractor?.userId===actor.id; }

export async function postHandoverActionCentreActions(projects: any[], actor: PublicUser, opts?: { emitNotifications?: boolean }): Promise<PostHandoverActionItem[]> {
  const items: PostHandoverActionItem[] = []; const today = startOfDay();
  for (const p of projects as any[]) {
    const projectName = p.name || "Project"; const internal = actor.role==="ADMIN" || isAssignedContractor(p, actor); const to = `/projects/${p.id}/post-handover`;
    // Defect claims / post-handover statuses
    const defects = await (prisma as any).projectDefect.findMany({ where: { projectId: p.id, status: { in: ["OPEN","ACKNOWLEDGED","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","DISPUTED","REOPENED"] } }, select: { id:true,reference:true,status:true,description:true,agreedResponseDate:true,agreedRectificationDate:true,reportedAt:true,acknowledgedAt:true,visibility:true,liabilityDecision:true } }).catch(()=>[] as any[]);
    for (const d of defects) {
      if (d.visibility === "INTERNAL" && !internal) continue;
      if (d.status === "OPEN" && !d.acknowledgedAt) {
        const ackDue = d.agreedResponseDate ? new Date(d.agreedResponseDate) : addDays(new Date(d.reportedAt || today), 2);
        const urg = urgencyForDue(ackDue, today) || "AWAITING_RESPONSE";
        items.push({ id:`dlp-ack-${d.id}`, projectId:p.id, projectName, type:"DLP_CLAIM_ACK_OVERDUE", urgency:urg, title:`Claim awaiting acknowledgment: ${d.reference}`, detail:String(d.description||"").slice(0,120), dueDate: ackDue.toISOString(), status:d.status, to, recordId:d.id, private:d.visibility==="INTERNAL" });
        if (urg==="OVERDUE" || urg==="DUE_TODAY") if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"DLP_CLAIM_ACK_OVERDUE", title:`Claim acknowledgment due: ${d.reference}`, message:"A post-handover claim requires contractor acknowledgment/inspection. No contract or payment changes occur automatically.", targetType:"project_defect", targetId:d.id, dedupeBase:`dlp-ack:${d.id}:${urg}:${startOfDay(today).toISOString().slice(0,10)}`, recipientRoles:"CONTRACTOR_ONLY" }); } catch {}
      }
      if (["INSPECTED","ACKNOWLEDGED","OPEN","REOPENED","UNDER_RECTIFICATION"].includes(d.status) && d.agreedRectificationDate) {
        const urg = urgencyForDue(new Date(d.agreedRectificationDate), today);
        if (urg) {
          const type = d.status==="UNDER_RECTIFICATION" || d.agreedRectificationDate ? "DLP_RECTIFICATION_DUE" : "DLP_INSPECTION_DUE";
          items.push({ id:`dlp-rect-${d.id}`, projectId:p.id, projectName, type, urgency:urg, title:`Rectification ${urg==="OVERDUE"?"overdue":"due"}: ${d.reference}`, detail:String(d.description||"").slice(0,120), dueDate:new Date(d.agreedRectificationDate).toISOString(), status:d.status, to, recordId:d.id, private:d.visibility==="INTERNAL" });
          if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"DLP_RECTIFICATION_DUE", title:`Defect rectification ${urg.toLowerCase().replace(/_/g," ")}: ${d.reference}`, message:"Rectification remains evidence-based and does not auto-change payment, escrow, retention, or contract value.", targetType:"project_defect", targetId:d.id, dedupeBase:`dlp-rect:${d.id}:${urg}:${startOfDay(today).toISOString().slice(0,10)}` }); } catch {}
        }
      }
      if (d.status === "RECTIFIED") items.push({ id:`dlp-verify-${d.id}`, projectId:p.id, projectName, type:"DLP_CLIENT_VERIFICATION_OUTSTANDING", urgency:"AWAITING_RESPONSE", title:`Client verification outstanding: ${d.reference}`, detail:"Rectification marked; client/admin verification required before closure.", status:d.status, to, recordId:d.id, private:d.visibility==="INTERNAL" });
      if (d.status === "REOPENED") items.push({ id:`dlp-reopen-${d.id}`, projectId:p.id, projectName, type:"DLP_CLAIM_REOPENED", urgency:"AWAITING_RESPONSE", title:`Defect claim reopened: ${d.reference}`, status:d.status, to, recordId:d.id, private:d.visibility==="INTERNAL" });
      if (d.status === "DISPUTED" || d.liabilityDecision === "DISPUTED") items.push({ id:`dlp-dispute-${d.id}`, projectId:p.id, projectName, type:"DLP_CLAIM_DISPUTED", urgency:"AWAITING_RESPONSE", title:`Defect claim disputed: ${d.reference}`, status:d.status, to, recordId:d.id, private:d.visibility==="INTERNAL" });
    }
    // DLP expiry / final completion readiness
    const periods = await (prisma as any).defectsLiabilityPeriod.findMany({ where: { projectId: p.id }, orderBy: { updatedAt:"desc" }, take: 5 }).catch(()=>[] as any[]);
    const activePeriod = periods[0];
    if (activePeriod?.endDate) {
      const d = Math.ceil((startOfDay(new Date(activePeriod.endDate)).getTime() - today.getTime())/(24*60*60*1000));
      if (d >= 0 && d <= 30) {
        items.push({ id:`dlp-expiry-${activePeriod.id}`, projectId:p.id, projectName, type:"DLP_PERIOD_EXPIRING", urgency:d<=0?"DUE_TODAY":"UPCOMING", title:`Defects liability period approaching expiry`, detail:`Ends ${new Date(activePeriod.endDate).toISOString().slice(0,10)}. Expiry requires explicit authorized review; no automatic retention/escrow release or final completion.`, dueDate:new Date(activePeriod.endDate).toISOString(), status:activePeriod.status, to, recordId:activePeriod.id });
        if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"DLP_PERIOD_EXPIRING", title:"Defects liability period approaching expiry", message:"DLP end date is approaching. Final completion/retention effects require explicit authorized contractual decisions; nothing is automatic.", targetType:"defects_liability_period", targetId:activePeriod.id, dedupeBase:`dlp-exp:${activePeriod.id}:${startOfDay(today).toISOString().slice(0,10)}` }); } catch {}
      }
    }
    // Final completion readiness (evidence only)
    const practicalAccepted = await (prisma as any).completionApplication.count({ where:{ projectId:p.id, type:"PRACTICAL_COMPLETION", status:"ACCEPTED" } }).catch(()=>0);
    const unresolved = defects.filter((d:any)=>!["VERIFIED_CLOSED","REJECTED"].includes(d.status)).length;
    if (practicalAccepted > 0 && unresolved === 0 && activePeriod && (activePeriod.status==="EXPIRED" || activePeriod.status==="COMPLETED")) {
      items.push({ id:`dlp-final-ready-${p.id}`, projectId:p.id, projectName, type:"DLP_FINAL_COMPLETION_READY", urgency:"AWAITING_RESPONSE", title:"Final completion review may be ready (evidence only)", detail:"Practical completion accepted, tracked claims resolved, and DLP ended/confirmed. Final completion remains an explicit authorized decision and is never auto-granted.", to, recordId:activePeriod.id });
      if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"DLP_FINAL_COMPLETION_READY", title:"Final completion review readiness (evidence only)", message:"Tracked records suggest final completion review may be possible. Final completion is never auto-granted and requires explicit authorized decision.", targetType:"project", targetId:p.id, dedupeBase:`dlp-final-ready:${p.id}:${startOfDay(today).toISOString().slice(0,10)}` }); } catch {}
    }
    // Warranties expiring / claims awaiting response
    const warranties = await (prisma as any).warrantyItem.findMany({ where: { projectId: p.id }, select:{ id:true,assetOrItem:true,expiryDate:true,status:true,Claims:{ where:{ status:{ in:["SUBMITTED","ACKNOWLEDGED","IN_PROGRESS"] } }, select:{ id:true,status:true,reference:true,createdAt:true,respondedAt:true } } } }).catch(()=>[] as any[]);
    for (const w of warranties) {
      if (w.expiryDate) {
        const d = Math.ceil((startOfDay(new Date(w.expiryDate)).getTime()-today.getTime())/(24*60*60*1000));
        if (d >= 0 && d <= 60) {
          items.push({ id:`w-exp-${w.id}`, projectId:p.id, projectName, type:"WARRANTY_EXPIRING", urgency:d<=7?"DUE_TODAY":"UPCOMING", title:`Warranty nearing expiry: ${w.assetOrItem}`, detail:`Expires ${new Date(w.expiryDate).toISOString().slice(0,10)}. Warranty/provider liability remains distinct from contractor DLP liability.`, dueDate:new Date(w.expiryDate).toISOString(), status:w.status, to, recordId:w.id });
          if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"WARRANTY_EXPIRING", title:`Warranty nearing expiry: ${w.assetOrItem}`, message:"A warranty expiry is approaching. Supplier/provider warranty remains distinct from contractor liability and no payment/contract change is automatic.", targetType:"warranty_item", targetId:w.id, dedupeBase:`w-exp:${w.id}:${startOfDay(today).toISOString().slice(0,10)}` }); } catch {}
        }
      }
      for (const c of (w.Claims||[])) {
        const daysOpen = Math.floor((today.getTime() - startOfDay(new Date(c.createdAt)).getTime())/(24*60*60*1000));
        if (c.status === "SUBMITTED" || (!c.respondedAt && daysOpen >= 3)) {
          const urg = daysOpen>=7?"OVERDUE":"AWAITING_RESPONSE" as Urgency;
          items.push({ id:`wc-await-${c.id}`, projectId:p.id, projectName, type:"WARRANTY_CLAIM_AWAITING_RESPONSE", urgency:urg, title:`Warranty claim awaiting response: ${c.reference}`, detail:`${w.assetOrItem}. Provider/supplier response tracking only; no automatic financial/contract effect.`, status:c.status, to, recordId:c.id });
          if (opts?.emitNotifications !== false) try { await notifyPostHandoverEvent({ projectId:p.id, actorUserId: actor.id, type:"WARRANTY_CLAIM_AWAITING_RESPONSE", title:`Warranty claim awaiting response: ${c.reference}`, message:"A warranty claim is awaiting provider/supplier response. Warranty/provider liability remains distinct from contractor liability; no automatic contract/payment effect.", targetType:"warranty_claim", targetId:c.id, dedupeBase:`wc-await:${c.id}:${urg}:${startOfDay(today).toISOString().slice(0,10)}` }); } catch {}
        }
      }
    }
  }
  return items;
}
