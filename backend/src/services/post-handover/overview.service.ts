import { prisma } from "../../repositories/prisma";
import { assertProjectRead } from "./access";
import type { PublicUser } from "../../types";

function daysUntil(d?: Date|string|null){ if(!d) return null; const dt = new Date(d).getTime(); return Math.ceil((dt - Date.now())/(24*60*60*1000)); }

export const postHandoverOverviewService = {
  async getProject(actor:PublicUser, projectId:string){
    await assertProjectRead(actor, projectId);
    const [periods, defects, warranties, claims, inspections, completionApps, handoverItems] = await Promise.all([
      (prisma as any).defectsLiabilityPeriod.findMany({ where:{ projectId }, include:{ Amendments:{ orderBy:{ authorizedAt:"desc" }, take: 10 } }, orderBy:{ updatedAt:"desc" } }).catch(()=>[]),
      (prisma as any).projectDefect.findMany({ where:{ projectId }, orderBy:{ updatedAt:"desc" }, take: 500 }).catch(()=>[]),
      (prisma as any).warrantyItem.findMany({ where:{ projectId }, include:{ Claims:{ take: 5, orderBy:{ createdAt:"desc" } } }, orderBy:{ expiryDate:"asc" } }).catch(()=>[]),
      (prisma as any).warrantyClaim.findMany({ where:{ projectId }, orderBy:{ updatedAt:"desc" }, take: 200 }).catch(()=>[]),
      (prisma as any).postHandoverInspection.findMany({ where:{ projectId }, orderBy:{ requiredDate:"asc" } }).catch(()=>[]),
      (prisma as any).completionApplication.findMany({ where:{ projectId }, orderBy:{ updatedAt:"desc" }, take: 20 }).catch(()=>[]),
      (prisma as any).handoverItem.findMany({ where:{ projectId }, select:{ id:true,title:true,category:true,status:true,required:true }, orderBy:{ createdAt:"asc" }, take: 500 }).catch(()=>[]),
    ]);
    const now = new Date();
    const openClaims = defects.filter((d:any)=>!["VERIFIED_CLOSED","REJECTED"].includes(d.status));
    const resolvedDefects = defects.filter((d:any)=>d.status==="VERIFIED_CLOSED");
    const expiringWarranties = warranties.filter((w:any)=>{ const d=daysUntil(w.expiryDate); return d!=null && d>=0 && d<=60; });
    const period = periods[0] || null;
    let effectivePeriodStatus = period?.status || null;
    if (period && period.startDate && period.endDate && !["SUSPENDED","COMPLETED","REQUIRES_CONFIRMATION"].includes(period.status)) {
      effectivePeriodStatus = now < new Date(period.startDate) ? "NOT_STARTED" : now > new Date(period.endDate) ? "EXPIRED" : "ACTIVE";
    }
    const practicalAccepted = completionApps.some((a:any)=>a.type==="PRACTICAL_COMPLETION" && a.status==="ACCEPTED");
    const finalAccepted = completionApps.some((a:any)=>a.type==="FINAL_COMPLETION" && a.status==="ACCEPTED");
    // Evidence for final-completion review only; never auto-grant final completion.
    const finalCompletionReadiness = {
      practicalCompletionAccepted: practicalAccepted,
      finalCompletionAccepted: finalAccepted,
      liabilityPeriodStatus: effectivePeriodStatus,
      outstandingClaims: openClaims.length,
      resolvedDefects: resolvedDefects.length,
      expiringWarranties: expiringWarranties.length,
      canAutoGrantFinalCompletion: false,
      note: "Final completion remains an explicit authorized decision. Passing dates or currently closed known defects do not auto-grant final completion.",
      blockers: [
        ...(!practicalAccepted?[{type:"PRACTICAL_COMPLETION", message:"Practical completion acceptance not recorded."}]:[]),
        ...(!period?[{type:"DLP", message:"Defects liability period not recorded."}]:[]),
        ...(period?.requiresConfirmation||effectivePeriodStatus==="REQUIRES_CONFIRMATION"?[{type:"DLP_CONFIRMATION", message:"Defects liability period dates/source require contractual confirmation."}]:[]),
        ...openClaims.filter((d:any)=>["OPEN","ACKNOWLEDGED","INSPECTED","UNDER_RECTIFICATION","RECTIFIED","REOPENED","DISPUTED"].includes(d.status)).map((d:any)=>({type:"DEFECT_CLAIM", id:d.id, reference:d.reference, status:d.status, message:`Claim ${d.reference} not fully closed (${d.status}).`})),
      ],
      warnings: [
        ...(effectivePeriodStatus==="EXPIRED"?[{type:"DLP_EXPIRED", message:"Liability period end date has passed; contractual effect requires authorized review, not automatic closure/release."}]:[]),
        ...expiringWarranties.map((w:any)=>({type:"WARRANTY_EXPIRING", id:w.id, message:`Warranty ${w.assetOrItem} expires ${new Date(w.expiryDate).toLocaleDateString()}.`})),
      ],
    };
    return { projectId, periods, effectivePeriodStatus, defects, warranties, claims, inspections, completionApps, handoverItems, finalCompletionReadiness };
  },

  async contractorPortfolio(actor:PublicUser){
    // Contractor portfolio across assigned projects only; clients remain project-scoped via normal project APIs.
    if (actor.role !== "CONTRACTOR" && actor.role !== "ADMIN") throw new Error("insufficient permission");
    const projectWhere = actor.role === "ADMIN" ? {} : { Contractor: { userId: actor.id } } as any;
    const projects = await prisma.project.findMany({ where: projectWhere, select: { id:true,name:true } as any, take: 200 }).catch(()=>[] as any[]);
    const ids = projects.map((p:any)=>p.id); if (!ids.length) return { projects:[], items:[] };
    const [warranties, defects, periods] = await Promise.all([
      (prisma as any).warrantyItem.findMany({ where:{ projectId:{ in: ids } }, select:{ id:true,projectId:true,assetOrItem:true,status:true,expiryDate:true,warrantyProvider:true,supplier:true }, take: 500 }).catch(()=>[]),
      (prisma as any).projectDefect.findMany({ where:{ projectId:{ in: ids }, status:{ notIn:["VERIFIED_CLOSED","REJECTED"] } }, select:{ id:true,projectId:true,reference:true,status:true,severity:true,agreedRectificationDate:true,claimType:true,liabilityDecision:true }, take: 500 }).catch(()=>[]),
      (prisma as any).defectsLiabilityPeriod.findMany({ where:{ projectId:{ in: ids } }, select:{ id:true,projectId:true,status:true,startDate:true,endDate:true,requiresConfirmation:true }, take: 200 }).catch(()=>[]),
    ]);
    const pname = new Map(projects.map((p:any)=>[p.id,p.name]));
    return {
      projects,
      warranties: warranties.map((w:any)=>({ ...w, projectName:pname.get(w.projectId), daysUntilExpiry: daysUntil(w.expiryDate) })),
      defects: defects.map((d:any)=>({ ...d, projectName:pname.get(d.projectId) })),
      periods: periods.map((p:any)=>({ ...p, projectName:pname.get(p.projectId), daysUntilExpiry: daysUntil(p.endDate) })),
    };
  },
};
