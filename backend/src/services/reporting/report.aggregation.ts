import { prisma } from "../../repositories/prisma";
import type { PublicUser } from "../../types";
import type { Indicator, ReportSection, SourceRef } from "./report.types";
import { isContractorInternal } from "./report.access";
import { financeService } from "../finance.service";
import { actionCentreService } from "../action-centre/action-centre.service";
import { completionReadinessService } from "../completion-handover/readiness.service";

const ind = (i: Indicator): Indicator => i;
const src = (s: SourceRef): SourceRef => s;
function daysBetween(a?:Date|null,b?:Date|null){ if(!a||!b) return null; return Math.round((b.getTime()-a.getTime())/86400000); }

export async function buildProjectPerformanceReport(actor: PublicUser, project: any, opts: { audience: "PROJECT_PERFORMANCE"|"CLIENT_PROJECT"; start?:Date|null; end?:Date|null; asOf?:Date }) {
  const internal = opts.audience === "PROJECT_PERFORMANCE" && isContractorInternal(actor, project);
  const asOf = opts.asOf || new Date();
  const projectId = project.id;
  const baseSource = [src({ type:"project", id:projectId, projectId, label:project.name, path:`/projects/${projectId}` })];

  const programme = await prisma.projectProgramme.findFirst({ where:{ projectId }, include:{ currentApprovedBaseline:true, baselines:{ orderBy:{ createdAt:"desc" }, take:5 } } as any }).catch(()=>null) as any;
  const baseline = programme?.currentApprovedBaseline || programme?.baselines?.[0] || null;
  const snapshot:any = baseline?.snapshot || {};
  const acts:any[] = Array.isArray(snapshot.activities)?snapshot.activities:[];
  const execs = programme ? await (prisma as any).activityExecution.findMany({ where:{ programmeId: programme.id } }).catch(()=>[]) : [];
  const exBy = new Map(execs.map((e:any)=>[String(e.stableActivityId), e]));
  let reported=0,completed=0,overdue=0,critical=0,plannedFinishMax:Date|null=null,actualFinishMax:Date|null=null; const criticalItems:any[]=[]; const overdueItems:any[]=[];
  for (const a of acts) {
    const id=String(a.sourceActivityId||a.id); const ex:any=exBy.get(id); const pct=Math.max(0,Math.min(100,Number(ex?.percentComplete||0)));
    const finish=a.plannedFinish||a.finishDate||a.scheduledFinish; const finDate=finish?new Date(finish):null;
    if (finDate && (!plannedFinishMax || finDate>plannedFinishMax)) plannedFinishMax=finDate;
    const af = ex?.actualFinishDate ? new Date(ex.actualFinishDate) : null; if (af && (!actualFinishMax || af>actualFinishMax)) actualFinishMax=af;
    reported += pct; if ((ex?.status||"NOT_STARTED")==="COMPLETED" || pct>=100) completed++;
    if (finDate && finDate < asOf && !((ex?.status||"")==="COMPLETED"||pct>=100)) { overdue++; overdueItems.push({ type:"OVERDUE_ACTIVITY", id, name:a.name, plannedFinish:finDate.toISOString(), status:ex?.status||"NOT_STARTED", percentComplete:pct, path:`/projects/${projectId}/programme` }); }
    const isCritical = !!(a.isCritical || a.critical || a.totalFloat===0 || a.totalFloat===0.0);
    if (isCritical) { critical++; criticalItems.push({ type:"CRITICAL_ACTIVITY", id, name:a.name, plannedFinish:finDate?.toISOString()||null, status:ex?.status||"NOT_STARTED", percentComplete:pct, path:`/projects/${projectId}/programme` }); }
  }
  const avgReported = acts.length ? Math.round(reported/acts.length) : null;
  const scheduleVarianceDays = plannedFinishMax && actualFinishMax ? daysBetween(plannedFinishMax, actualFinishMax) : null;
  const hasCriticalFlags = acts.some((a:any)=>a.isCritical!==undefined || a.critical!==undefined || a.totalFloat!==undefined);
  const programmeSection: ReportSection = {
    key:"programme", title:"Programme baseline, schedule variance and progress",
    summary:"Planned progress is derived from the approved programme baseline; reported physical progress comes from ActivityExecution records. Forecast/actual contractual completion is not inferred from reported physical progress.",
    indicators:[
      ind({ key:"approved_baseline", label:"Approved programme baseline", value: !!baseline, status: baseline?"ok":"warning", meaning:"Approved baseline used for planned-vs-actual comparison; revision history remains authoritative in programme records.", source:"ProjectProgramme.currentApprovedBaseline / ProgrammeBaseline" }),
      ind({ key:"baseline_activities", label:"Baseline activities", value: acts.length, status: acts.length?"ok":"unavailable", meaning:"Activities in approved baseline snapshot.", source:"ProgrammeBaseline.snapshot.activities" }),
      ind({ key:"reported_physical_progress_avg", label:"Reported physical progress (average)", value: avgReported, unit:"%", status: avgReported==null?"unavailable":"ok", meaning:"Average percent complete from authoritative execution records; distinct from contractual completion/payment approval.", source:"ActivityExecution.percentComplete/status" }),
      ind({ key:"completed_activities", label:"Completed activities (execution)", value: completed, status:"ok", meaning:"Activities complete by execution status/percent.", source:"ActivityExecution" }),
      ind({ key:"schedule_variance_days", label:"Schedule variance (baseline finish vs latest actual finish)", value: scheduleVarianceDays, unit:"days", status: scheduleVarianceDays==null?"unavailable":scheduleVarianceDays>0?"critical":scheduleVarianceDays<0?"ok":"warning", meaning:"Positive means latest actual completion date is after baseline planned completion among recorded actual finishes; unavailable when actual/baseline finish dates are insufficient.", source:"ProgrammeBaseline planned finish + ActivityExecution.actualFinishDate" }),
      ind({ key:"overdue_activities", label:"Overdue activities", value: overdue, status: overdue?"critical":"ok", meaning:"Baseline activities with planned finish before reporting date and not execution-complete.", source:"ProgrammeBaseline snapshot + ActivityExecution" }),
      ind({ key:"critical_activities", label:"Critical activities", value: hasCriticalFlags ? critical : null, status: !hasCriticalFlags?"unavailable":critical?"warning":"ok", meaning: hasCriticalFlags?"Activities marked critical/zero-float in baseline/schedule snapshot.":"Critical-path flags not exposed by available baseline snapshot; shown as unavailable rather than invented.", source:"ProgrammeBaseline/Scheduling snapshot" }),
    ], items:[...overdueItems.slice(0,20), ...criticalItems.slice(0,20)],
    sourceRefs:[...baseSource, ...(baseline?[src({type:"programme_baseline",id:baseline.id,projectId,label:`Baseline ${baseline.id}`,path:`/projects/${projectId}/programme`})]:[]), ...(programme?[src({type:"programme",id:programme.id,projectId,path:`/projects/${projectId}/programme`})]:[])],
    unavailableReason: !programme ? "No programme records available." : !baseline ? "Programme exists but no approved baseline snapshot available." : null,
  };

  const diaryWhere:any = { projectId }; if (!internal) diaryWhere.visibility = "SHARED_WITH_CLIENT";
  if (opts.start||opts.end) diaryWhere.reportDate = { ...(opts.start?{gte:opts.start}:{}), ...(opts.end?{lte:opts.end}:{}) };
  const diaries = await (prisma as any).siteDiary.findMany({ where: diaryWhere, orderBy:{ reportDate:"desc" }, take: 30, select:{ id:true,reportDate:true,summary:true,status:true,visibility:true,isFinalized:true } }).catch(()=>[]);
  const issueWhere:any = { projectId }; if (!internal) issueWhere.visibility = "SHARED_WITH_CLIENT";
  const openIssues = await (prisma as any).siteIssue.count({ where:{ ...issueWhere, status:{ in:["OPEN","IN_PROGRESS","BLOCKED"] } } }).catch(()=>0);
  const inspWhere:any = { projectId }; if (!internal) inspWhere.visibility = "SHARED_WITH_CLIENT";
  const inspections = await (prisma as any).siteInspection.findMany({ where: inspWhere, include:{ CorrectiveActions:true }, orderBy:{ inspectionDate:"desc" }, take: 50 }).catch(()=>[]);
  const correctiveOpen = inspections.flatMap((i:any)=>(i.CorrectiveActions||[])).filter((c:any)=>!["VERIFIED","CLOSED"].includes(c.status)).length;
  const recentProgress = programme ? await (prisma as any).activityProgressUpdate.findMany({ where: { programmeId: programme.id, ...(opts.start||opts.end?{reportedAt:{...(opts.start?{gte:opts.start}:{}),...(opts.end?{lte:opts.end}:{})}}:{}) }, orderBy: { reportedAt: "desc" }, take: 15, select:{ id:true,stableActivityId:true,percentComplete:true,status:true,progressNote:true,reportedAt:true } }).catch(()=>[]) : [];
  const siteSection: ReportSection = { key:"site", title:"Site progress, inspections, issues and corrective actions", indicators:[
    ind({ key:"progress_updates", label:"Progress updates in scope", value: recentProgress.length, status:"ok", meaning:"Activity progress updates (reported physical progress history) from execution records.", source:"ActivityProgressUpdate" }),
    ind({ key:"site_diaries", label: internal?"Site diaries":"Shared site diaries", value: diaries.length, status:"ok", meaning: internal?"Diary records visible to contractor/admin.":"Client-visible shared diary summaries.", source:"SiteDiary" }),
    ind({ key:"open_site_issues", label:"Open site issues", value: openIssues, status: openIssues?"warning":"ok", meaning:"Visible issues in OPEN/IN_PROGRESS/BLOCKED.", source:"SiteIssue" }),
    ind({ key:"open_corrective_actions", label:"Open corrective actions", value: correctiveOpen, status: correctiveOpen?"warning":"ok", meaning:"Corrective actions not VERIFIED/CLOSED.", source:"SiteInspection.CorrectiveActions" }),
  ], items:[...recentProgress.slice(0,8).map((u:any)=>({type:"PROGRESS_UPDATE",...u,path:`/projects/${projectId}/programme`})), ...diaries.slice(0,8).map((d:any)=>({type:"SITE_DIARY",id:d.id,date:d.reportDate,status:d.status,summary:d.summary,visibility:d.visibility,path:`/projects/${projectId}/site-operations/diary`}))], sourceRefs:[src({type:"site_operations",projectId,path:`/projects/${projectId}/site-operations`})] };

  const deliveries = await (prisma as any).procurementDelivery.findMany({ where:{ ProcurementRequest:{ projectId } }, include:{ ProcurementRequest:{ select:{ id:true,status:true,supplierName:true } } } as any, orderBy:{ deliveredAt:"desc" }, take: 100 }).catch(()=>[]);
  const shortages = deliveries.filter((d:any)=>d.shortageNotes||d.damageNotes||!d.receivedConfirmed).length;
  const procurementSection: ReportSection = { key:"procurement", title:"Procurement delivery and material shortages", indicators:[
    ind({ key:"deliveries", label:"Delivery records", value: deliveries.length, status:"ok", meaning:"Procurement delivery records.", source:"ProcurementDelivery/ProcurementRequest" }),
    ind({ key:"delivery_issues", label:"Shortage/damage/unconfirmed deliveries", value: shortages, status: shortages?"warning":"ok", meaning:"Deliveries needing receipt confirmation or with shortage/damage notes.", source:"ProcurementDelivery" }),
  ], items: deliveries.filter((d:any)=>d.shortageNotes||d.damageNotes||!d.receivedConfirmed).slice(0,15).map((d:any)=>({type:"MATERIAL_DELIVERY",id:d.id,status:d.receivedConfirmed?"RECEIVED":"ISSUE/UNCONFIRMED",supplier:d.ProcurementRequest?.supplierName,detail:d.shortageNotes||d.damageNotes||"Receipt not confirmed",path:`/projects/${projectId}/site-operations/materials`})), sourceRefs:[src({type:"procurement",projectId,path:`/projects/${projectId}/procurement`})] };

  let workforceSection: ReportSection | null = null;
  if (internal) {
    const attendance = await (prisma as any).attendance.findMany({ where:{ projectId, ...(opts.start||opts.end?{date:{...(opts.start?{gte:opts.start}:{}),...(opts.end?{lte:opts.end}:{})}}:{}) } }).catch(()=>[]);
    workforceSection = { key:"workforce", title:"Workforce attendance summaries (authorized contractor view)", indicators:[
      ind({ key:"attendance_records", label:"Attendance records", value: attendance.length, status:"ok", meaning:"Authorized attendance records in scope. Internal workforce notes/details remain contractor-private.", source:"Attendance" }),
      ind({ key:"present", label:"Present", value: attendance.filter((a:any)=>String(a.status).toUpperCase()==="PRESENT").length, status:"ok", meaning:"Records marked present.", source:"Attendance.status" }),
    ], sourceRefs:[src({type:"workforce",projectId,path:`/projects/${projectId}/workforce`})] };
  }

  let financeSection: ReportSection | null = null;
  if (internal) {
    try {
      const fin = await financeService.getProjectFinanceOverview(actor, projectId);
      financeSection = { key:"finance", title:"Approved budget, actual expenditure and commitments (contractor-private)", summary:"Money is integer minor units. Actual expenditure = ACTIVE expenses (CORRECTED/VOID excluded). Outstanding commitments = genuine ORDERED/DELIVERED purchase amounts not already represented by ACTIVE expenses; represented portions are not double-counted.", indicators:[
        ind({ key:"approved_budget_minor", label:"Approved budget", value: fin.approvedBudgetMinor, unit:`${fin.currency} minor`, status: fin.approvedBudgetMinor==null?"unavailable":"ok", meaning:"Approved/official BOQ total in minor units.", source:"financeService.getProjectFinanceOverview (BOQ totalMinor)" }),
        ind({ key:"actual_expenses_minor", label:"Actual expenditure", value: fin.actualExpensesMinor, unit:`${fin.currency} minor`, status:"ok", meaning:"ACTIVE project expenses only.", source:"ProjectExpense ACTIVE / financeService" }),
        ind({ key:"outstanding_commitments_minor", label:"Outstanding procurement commitments", value: fin.outstandingProcurementCommitmentsMinor, unit:`${fin.currency} minor`, status:"ok", meaning:"Genuine ORDERED/DELIVERED commitments not represented by ACTIVE expenses.", source:"Procurement+expense linkage / financeService" }),
        ind({ key:"total_consumed_reserved_minor", label:"Total consumed/reserved", value: fin.totalConsumedOrReservedMinor, unit:`${fin.currency} minor`, status: fin.overBudget?"critical":"ok", meaning:"Actual ACTIVE expenses + outstanding genuine commitments, without double-counting represented amounts.", source:"financeService.getProjectFinanceOverview" }),
      ], sourceRefs:[src({type:"finance",projectId,path:`/projects/${projectId}/finance`})] };
    } catch (e:any) {
      financeSection = { key:"finance", title:"Approved budget, actual expenditure and commitments (contractor-private)", unavailableReason:`Finance data unavailable: ${String(e?.message||e)}`, indicators:[ind({key:"finance_unavailable",label:"Finance overview",value:null,status:"unavailable",meaning:"Authoritative finance overview unavailable.",source:"financeService.getProjectFinanceOverview"})] };
    }
  }

  const vars = await (prisma as any).contractAdminVariation.findMany({ where:{ projectId }, select:{ id:true,reference:true,status:true,approvedCostMinor:true,title:true } }).catch(()=>[]);
  const eots = await (prisma as any).extensionOfTimeApplication.findMany({ where:{ projectId }, select:{ id:true,reference:true,status:true,approvedDays:true,title:true } }).catch(()=>[]);
  const contractSection: ReportSection = { key:"contract_admin", title:"Contractual variations and EOT decisions", indicators:[
    ind({ key:"variations", label:"Variations", value: vars.length, status:"ok", meaning:"Contract variation records and statuses.", source:"ContractAdminVariation" }),
    ind({ key:"approved_variations", label:"Approved variations", value: vars.filter((v:any)=>String(v.status).includes("APPROV")).length, status:"ok", meaning:"Variations with approved status.", source:"ContractAdminVariation.status" }),
    ind({ key:"eots", label:"EOT applications", value: eots.length, status:"ok", meaning:"EOT application records and statuses.", source:"ExtensionOfTimeApplication" }),
  ], items:[...vars.slice(0,15).map((v:any)=>({type:"VARIATION",id:v.id,reference:v.reference,status:v.status,title:v.title,approvedCostMinor:v.approvedCostMinor,path:`/projects/${projectId}/contract-admin/variations/${v.id}`})), ...eots.slice(0,15).map((e:any)=>({type:"EOT",id:e.id,reference:e.reference,status:e.status,title:e.title,approvedDays:e.approvedDays,path:`/projects/${projectId}/contract-admin/eot/${e.id}`}))], sourceRefs:[src({type:"contract_admin",projectId,path:`/projects/${projectId}/contract-admin`})] };

  const payments = await prisma.paymentInstruction.findMany({ where:{ projectId }, select:{ id:true,status:true,amountMinor:true,currency:true,createdAt:true,milestoneId:true } }).catch(()=>[] as any[]);
  const milestones = await prisma.milestone.findMany({ where:{ projectId }, select:{ id:true,name:true,status:true } }).catch(()=>[] as any[]);
  const paymentsSection: ReportSection = { key:"payments", title:"Contractual milestones, payment requests and payment history", summary:"Payment state reflects milestone/payment instruction records. Reported physical progress never infers payment approval.", indicators:[
    ind({ key:"milestones", label:"Milestones", value: milestones.length, status:"ok", meaning:"Project milestone records and statuses.", source:"Milestone" }),
    ind({ key:"payment_instructions", label:"Payment requests/instructions", value: payments.length, status:"ok", meaning:"PaymentInstruction records representing payment requests/history states.", source:"PaymentInstruction" }),
    ind({ key:"confirmed_payments", label:"Provider-confirmed payments", value: payments.filter((p:any)=>p.status==="PROVIDER_CONFIRMED").length, status:"ok", meaning:"Instructions confirmed by provider/reconciliation flow.", source:"PaymentInstruction.status" }),
  ], items:[...milestones.slice(0,10).map((m:any)=>({type:"MILESTONE",id:m.id,name:m.name,status:m.status,path:`/projects/${projectId}/payments`})), ...payments.slice(0,15).map((p:any)=>({type:"PAYMENT",id:p.id,status:p.status,amountMinor:p.amountMinor,currency:p.currency,milestoneId:p.milestoneId,path:`/projects/${projectId}/payments`}))], sourceRefs:[src({type:"payments",projectId,path:`/projects/${projectId}/payments`})] };

  let readiness:any = null; try { readiness = await completionReadinessService.get(actor, projectId); } catch {}
  const visibleDefects = await (prisma as any).projectDefect.findMany({ where:{ projectId, ...(internal?{}:{ visibility:"SHARED_WITH_CLIENT" }) }, select:{ id:true,reference:true,status:true,liabilityDecision:true,claimType:true } }).catch(()=>[]);
  const warranties = await (prisma as any).warrantyItem.findMany({ where:{ projectId }, select:{ id:true,assetOrItem:true,status:true,expiryDate:true } }).catch(()=>[]);
  const dlp = await (prisma as any).defectsLiabilityPeriod.findMany({ where:{ projectId }, orderBy:{ updatedAt:"desc" }, take:1 }).catch(()=>[]);
  const completionSection: ReportSection = { key:"completion_handover", title:"Completion, handover readiness, defects and warranties", summary:"Completion and payment consequences are explicit authorized decisions. Readiness indicators never auto-complete the project.", indicators:[
    ind({ key:"readiness_blockers", label:"Readiness blockers", value: readiness?.summary?.blockers ?? null, status: readiness==null?"unavailable":(readiness?.summary?.blockers||0)>0?"critical":"ok", meaning:"Blockers from authoritative completion readiness assessment.", source:"completionReadinessService.get" }),
    ind({ key:"outstanding_defects", label:"Outstanding defects/claims", value: visibleDefects.filter((d:any)=>!["VERIFIED_CLOSED","REJECTED"].includes(d.status)).length, status: visibleDefects.some((d:any)=>!["VERIFIED_CLOSED","REJECTED"].includes(d.status))?"warning":"ok", meaning:"Visible defect claims not fully closed/rejected.", source:"ProjectDefect" }),
    ind({ key:"warranties", label:"Warranty records", value: warranties.length, status:"ok", meaning:"Warranty register records; provider/supplier liability remains distinct from contractor DLP.", source:"WarrantyItem" }),
    ind({ key:"dlp_status", label:"DLP status", value: dlp[0]?.status || null, status: dlp[0]?"ok":"unavailable", meaning:"Defects liability period status (requires explicit contractual confirmation where indicated).", source:"DefectsLiabilityPeriod" }),
  ], items:[...(readiness?.blockers||[]).slice(0,10).map((b:any)=>({type:"READINESS_BLOCKER",...b})), ...visibleDefects.filter((d:any)=>!["VERIFIED_CLOSED","REJECTED"].includes(d.status)).slice(0,10).map((d:any)=>({type:"DEFECT",id:d.id,reference:d.reference,status:d.status,claimType:d.claimType,liabilityDecision:d.liabilityDecision,path:`/projects/${projectId}/post-handover`}))], sourceRefs:[src({type:"completion_handover",projectId,path:`/projects/${projectId}/completion-handover`}), src({type:"post_handover",projectId,path:`/projects/${projectId}/post-handover`})] };

  let actionsSection: ReportSection = { key:"actions", title:"Outstanding Action Centre items", indicators:[], items:[], sourceRefs:[src({type:"action_centre",projectId})] };
  try {
    const ac = await actionCentreService.portfolio(actor, projectId);
    actionsSection = { ...actionsSection, indicators:[ind({ key:"action_items", label:"Action Centre items", value: ac.summary?.total ?? 0, status: (ac.summary?.overdue||0)>0?"critical":(ac.summary?.total||0)>0?"warning":"ok", meaning:"Current outstanding actions from persisted records, authorization-filtered.", source:"actionCentreService.portfolio" })], items: (ac.actions||[]).slice(0,25) };
  } catch (e:any) { actionsSection.unavailableReason = `Action Centre unavailable: ${String(e?.message||e)}`; }

  const sections = [programmeSection, siteSection, procurementSection, ...(workforceSection?[workforceSection]:[]), ...(financeSection?[financeSection]:[]), contractSection, paymentsSection, completionSection, actionsSection];
  return {
    projectId, projectName: project.name, lifecycleStatus: project.lifecycleStatus, audience: opts.audience,
    reportingPeriod: { start: opts.start?.toISOString()||null, end: opts.end?.toISOString()||null, asOf: asOf.toISOString(), label: (opts as any).label || null },
    generatedAt: asOf.toISOString(),
    disclaimers: [
      "Planned progress (approved baseline), reported physical progress (execution records), forecast/actual dates, contractual changes, financial commitments, and actual payments are distinct indicators.",
      "Reported physical progress does not imply contractual completion or payment approval.",
      "Final completion is an explicit authorized decision and is never auto-granted.",
      "DLP expiry, defect closure, and warranty outcomes do not automatically release retention/escrow or change payment/contract entitlements.",
      internal ? "Contractor-private/internal information included; do not expose to clients except via explicitly generated client-safe snapshots." : "Client-safe view: contractor-private expenses, supplier negotiations, internal workforce notes, internal-only diaries/issues, private commercial assessments, and internal commentary are excluded by backend queries.",
    ], sections, sourceRefs: sections.flatMap(s=>s.sourceRefs||[]),
  };
}
