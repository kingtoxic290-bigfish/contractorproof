import { prisma } from "../../repositories/prisma";
import { notifyPostHandoverEvent } from "../project-notification.service";
import { runDurableJob } from "../ops/job-runner.service";

function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0,0,0,0); return x; }
function addDays(d: Date, n: number) { const x = new Date(d); x.setDate(x.getDate()+n); return x; }

export async function runPostHandoverNotificationSweep(now = new Date()) {
  const today = startOfDay(now); const dayKey = today.toISOString().slice(0,10);
  const projects = await (prisma as any).project.findMany({ select:{ id:true,name:true }, take: 2000 }).catch(()=>[] as any[]);
  let notifications=0, errors=0;
  for (const p of projects) {
    try {
      const defects = await (prisma as any).projectDefect.findMany({ where:{ projectId:p.id, status:{ in:["OPEN","ACKNOWLEDGED","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","DISPUTED","REOPENED"] } }, select:{ id:true,reference:true,status:true,agreedResponseDate:true,agreedRectificationDate:true,reportedAt:true,acknowledgedAt:true,visibility:true } }).catch(()=>[]);
      for (const d of defects) {
        if (d.status==="OPEN" && !d.acknowledgedAt) {
          const ackDue = d.agreedResponseDate ? startOfDay(new Date(d.agreedResponseDate)) : startOfDay(addDays(new Date(d.reportedAt||today),2));
          if (ackDue <= today) { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"DLP_CLAIM_ACK_OVERDUE", title:`Claim acknowledgment due: ${d.reference}`, message:"A post-handover claim requires contractor acknowledgment/inspection. No contract or payment changes occur automatically.", targetType:"project_defect", targetId:d.id, dedupeBase:`dlp-ack:${d.id}:${ackDue<=today&&ackDue<today?"OVERDUE":"DUE"}:${dayKey}`, recipientRoles: d.visibility==="INTERNAL"?"CONTRACTOR_ONLY":"CONTRACTOR_ONLY" }); notifications += (r?.length||0); }
        }
        if (["INSPECTED","ACKNOWLEDGED","OPEN","REOPENED","UNDER_RECTIFICATION"].includes(d.status) && d.agreedRectificationDate) {
          const due = startOfDay(new Date(d.agreedRectificationDate)); if (due <= addDays(today,7)) { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"DLP_RECTIFICATION_DUE", title:`Defect rectification due: ${d.reference}`, message:"Rectification remains evidence-based and does not auto-change payment, escrow, retention, or contract value.", targetType:"project_defect", targetId:d.id, dedupeBase:`dlp-rect:${d.id}:${due<today?"OVERDUE":due.getTime()===today.getTime()?"TODAY":"UPCOMING"}:${dayKey}`, recipientRoles: d.visibility==="INTERNAL"?"CONTRACTOR_ONLY":"ALL_PARTICIPANTS" }); notifications += (r?.length||0); }
        }
        if (d.status==="RECTIFIED") { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"DLP_CLIENT_VERIFICATION_OUTSTANDING", title:`Client verification outstanding: ${d.reference}`, message:"Rectification marked; client/admin verification required before closure. No automatic closure.", targetType:"project_defect", targetId:d.id, dedupeBase:`dlp-verify:${d.id}:${dayKey}`, recipientRoles: d.visibility==="INTERNAL"?"CONTRACTOR_ONLY":"CLIENT_ONLY" }); notifications += (r?.length||0); }
      }
      const periods = await (prisma as any).defectsLiabilityPeriod.findMany({ where:{ projectId:p.id }, orderBy:{ updatedAt:"desc" }, take:3 }).catch(()=>[]);
      const period = periods[0];
      if (period?.endDate) { const days = Math.ceil((startOfDay(new Date(period.endDate)).getTime()-today.getTime())/86400000); if (days>=0 && days<=30) { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"DLP_PERIOD_EXPIRING", title:"Defects liability period approaching expiry", message:"DLP end date is approaching. Final completion/retention effects require explicit authorized contractual decisions; nothing is automatic.", targetType:"defects_liability_period", targetId:period.id, dedupeBase:`dlp-exp:${period.id}:${dayKey}` }); notifications += (r?.length||0); } }
      const warranties = await (prisma as any).warrantyItem.findMany({ where:{ projectId:p.id }, select:{ id:true,assetOrItem:true,expiryDate:true,Claims:{ where:{ status:{ in:["SUBMITTED","ACKNOWLEDGED","IN_PROGRESS"] } }, select:{ id:true,reference:true,createdAt:true,respondedAt:true,status:true } } } }).catch(()=>[]);
      for (const w of warranties) {
        if (w.expiryDate) { const days = Math.ceil((startOfDay(new Date(w.expiryDate)).getTime()-today.getTime())/86400000); if (days>=0 && days<=60) { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"WARRANTY_EXPIRING", title:`Warranty nearing expiry: ${w.assetOrItem}`, message:"A warranty expiry is approaching. Supplier/provider warranty remains distinct from contractor liability and no payment/contract change is automatic.", targetType:"warranty_item", targetId:w.id, dedupeBase:`w-exp:${w.id}:${dayKey}` }); notifications += (r?.length||0); } }
        for (const c of (w.Claims||[])) { const daysOpen = Math.floor((today.getTime()-startOfDay(new Date(c.createdAt)).getTime())/86400000); if (c.status==="SUBMITTED" || (!c.respondedAt && daysOpen>=3)) { const r = await notifyPostHandoverEvent({ projectId:p.id, type:"WARRANTY_CLAIM_AWAITING_RESPONSE", title:`Warranty claim awaiting response: ${c.reference}`, message:"A warranty claim is awaiting provider/supplier response. Warranty/provider liability remains distinct from contractor liability; no automatic contract/payment effect.", targetType:"warranty_claim", targetId:c.id, dedupeBase:`wc-await:${c.id}:${daysOpen>=7?"OVERDUE":"AWAITING"}:${dayKey}` }); notifications += (r?.length||0); } }
      }
    } catch (e) { errors++; console.error("post-handover sweep project failed", p.id, e); }
  }
  return { projectsScanned: projects.length, notificationsAttempted: notifications, errors, sweptAt: now.toISOString(), dayKey };
}

let timer: ReturnType<typeof setInterval> | null = null;
let running=false;

export function stopPostHandoverSweep() {
  if (timer) clearInterval(timer);
  timer = null;
  running=false;
}

export function startPostHandoverSweep(intervalMs = 6 * 60 * 60 * 1000) {
  if (process.env.NODE_ENV === "test" || process.env.DISABLE_BACKGROUND_SWEEPS === "true") return { started: false, reason: "disabled" };
  if (timer) return { started: false, reason: "already-running" };
  const tick = async () => {
    if (running) return; running=true;
    const dayKey = startOfDay(new Date()).toISOString().slice(0, 10);
    try {
      await runDurableJob({
        jobKey: "post_handover_notification_sweep",
        trigger: "scheduler",
        dedupeKey: dayKey, // daily idempotent sweep; notifications also dedupe per target
        leaseMs: 15 * 60 * 1000,
        fn: async () => runPostHandoverNotificationSweep(),
      });
    } catch (e) { console.error("post-handover sweep failed", e); }
    finally { running=false; }
  };
  void tick();
  timer = setInterval(() => { void tick(); }, Math.max(60_000, intervalMs));
  (timer as any)?.unref?.();
  return { started: true, intervalMs };
}
