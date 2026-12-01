import { prisma } from "../../repositories/prisma";
import { ApiError } from "../../http/errors";
import type { PublicUser } from "../../types";
import { assertCanReadProject, projectListWhere } from "../access.service";
import { getAuthorizedProject, listAuthorizedProjects, isContractorInternal, assertReportSnapshotRead } from "./report.access";
import { buildProjectPerformanceReport } from "./report.aggregation";

function parseDate(v:any): Date|null { if(!v) return null; const d=new Date(String(v)); return Number.isNaN(d.getTime())?null:d; }
function periodRange(input:any): { start:Date|null; end:Date|null; label:string } {
  const preset = String(input?.preset||"").toUpperCase();
  let end = parseDate(input?.end) || new Date(); end.setHours(23,59,59,999);
  let start = parseDate(input?.start);
  if (!start && preset==="WEEKLY") { start = new Date(end); start.setDate(start.getDate()-6); start.setHours(0,0,0,0); }
  else if (!start && preset==="MONTHLY") { start = new Date(end); start.setDate(start.getDate()-29); start.setHours(0,0,0,0); }
  else if (start) start.setHours(0,0,0,0);
  return { start, end, label: preset|| (start||end?"CUSTOM":"AS_OF") };
}

export const reportService = {
  async contractorPortfolio(actor: PublicUser, input: any = {}) {
    if (actor.role !== "CONTRACTOR" && actor.role !== "ADMIN") throw new ApiError(403, "FORBIDDEN", "contractor/admin only");
    const range = periodRange(input);
    const projects = await listAuthorizedProjects(actor, { status: input.status||null, projectId: input.projectId||null, dateFrom: range.start, dateTo: range.end });
    const ids = projects.map((p:any)=>p.id);
    if (!ids.length) return { audience:"CONTRACTOR_PORTFOLIO", reportingPeriod: range, projects:[], totals:{ projects:0 }, generatedAt:new Date().toISOString(), notes:["No authorized projects found."] };
    const reports = [];
    for (const p of projects) {
      // Contractor portfolio uses project-performance audience but still enforces project isolation; finance/workforce only for managing contractor/admin inside aggregation.
      const r = await buildProjectPerformanceReport(actor, p, { audience:"PROJECT_PERFORMANCE", start: range.start, end: range.end });
      const byKey = Object.fromEntries(r.sections.map((s:any)=>[s.key,s]));
      reports.push({
        projectId: p.id, projectName: p.name, lifecycleStatus: p.lifecycleStatus,
        programme: byKey.programme?.indicators||[], site: byKey.site?.indicators||[], procurement: byKey.procurement?.indicators||[], contractAdmin: byKey.contract_admin?.indicators||[],
        payments: byKey.payments?.indicators||[], completion: byKey.completion_handover?.indicators||[], actions: byKey.actions?.indicators||[], finance: byKey.finance?.indicators||null,
        path: `/projects/${p.id}/reports`,
      });
    }
    return { audience:"CONTRACTOR_PORTFOLIO", reportingPeriod:{ start: range.start?.toISOString()||null, end: range.end?.toISOString()||null, label: range.label }, projects: reports, totals:{ projects: reports.length }, generatedAt:new Date().toISOString(), disclaimers:["Portfolio values are calculated from authoritative persisted records per project; project-level authorization is enforced. Contractor-private finance/workforce are included only for authorized contractor/admin views.", "Reported physical progress does not imply contractual completion or payment approval."] };
  },

  async projectPerformance(actor: PublicUser, projectId: string, input: any = {}) {
    const project = await getAuthorizedProject(actor, projectId);
    const range = periodRange(input);
    // Clients receive client-safe scope even if they call project route through read access.
    const audience = (actor.role === "CLIENT" && !isContractorInternal(actor, project)) || input.audience === "CLIENT_PROJECT" ? "CLIENT_PROJECT" : "PROJECT_PERFORMANCE";
    return buildProjectPerformanceReport(actor, project, { audience, start: range.start, end: range.end });
  },

  async listSnapshots(actor: PublicUser, projectId: string) {
    const project = await getAuthorizedProject(actor, projectId);
    const internal = isContractorInternal(actor, project);
    const where:any = { projectId, ...(internal ? {} : { visibility:"SHARED_WITH_CLIENT", status:"SHARED" }) };
    const rows = await (prisma as any).projectReportSnapshot.findMany({ where, orderBy:{ createdAt:"desc" }, take: 100, select:{ id:true,projectId:true,scope:true,periodStart:true,periodEnd:true,reportingAsOf:true,title:true,status:true,visibility:true,generatedById:true,sharedAt:true,version:true,supersedesId:true,createdAt:true } }).catch(()=>[]);
    return rows;
  },

  async createSnapshot(actor: PublicUser, projectId: string, input: any = {}) {
    const project = await getAuthorizedProject(actor, projectId);
    const internal = isContractorInternal(actor, project);
    if (!internal) throw new ApiError(403, "FORBIDDEN", "only contractor/admin may generate report snapshots");
    const range = periodRange(input);
    const scope = input.scope === "CLIENT_PROGRESS" ? "CLIENT_PROGRESS" : "PROJECT_PERFORMANCE";
    const audience = scope === "CLIENT_PROGRESS" ? "CLIENT_PROJECT" : "PROJECT_PERFORMANCE";
    const calculated = await buildProjectPerformanceReport(actor, project, { audience, start: range.start, end: range.end, asOf: new Date() });
    // Make client snapshot safe by construction.
    const visibility = scope === "CLIENT_PROGRESS" ? "SHARED_WITH_CLIENT" : (input.visibility === "SHARED_WITH_CLIENT" ? "SHARED_WITH_CLIENT" : "INTERNAL");
    const status = visibility === "SHARED_WITH_CLIENT" && scope === "CLIENT_PROGRESS" && input.shareNow ? "SHARED" : "GENERATED";
    const row = await (prisma as any).projectReportSnapshot.create({ data: {
      projectId, scope, periodStart: range.start, periodEnd: range.end, reportingAsOf: new Date(), title: input.title || (scope==="CLIENT_PROGRESS"?"Client progress report":"Project performance report"),
      status, visibility, generatedById: actor.id, sharedAt: status==="SHARED"?new Date():null, sharedById: status==="SHARED"?actor.id:null,
      version: 1, sourceRefs: { projectId, generatedAt: calculated.generatedAt, sectionSourceRefs: calculated.sourceRefs, reportVersion: 1 }, calculated,
      notes: input.notes || null,
    }});
    return row;
  },

  async getSnapshot(actor: PublicUser, projectId: string, snapshotId: string) {
    const project = await getAuthorizedProject(actor, projectId);
    const row = await (prisma as any).projectReportSnapshot.findUnique({ where:{ id: snapshotId } }).catch(()=>null);
    if (!row || row.projectId !== projectId) throw new ApiError(404, "NOT_FOUND", "report snapshot not found");
    assertReportSnapshotRead(actor, project, row);
    return row;
  },

  async shareSnapshot(actor: PublicUser, projectId: string, snapshotId: string) {
    const project = await getAuthorizedProject(actor, projectId);
    if (!isContractorInternal(actor, project)) throw new ApiError(403, "FORBIDDEN", "only contractor/admin may share report snapshots");
    const row = await this.getSnapshot(actor, projectId, snapshotId);
    if (row.scope !== "CLIENT_PROGRESS") throw new ApiError(400, "INVALID_SCOPE", "only client-progress snapshots may be shared with client participants");
    return (prisma as any).projectReportSnapshot.update({ where:{ id: snapshotId }, data:{ status:"SHARED", visibility:"SHARED_WITH_CLIENT", sharedAt: new Date(), sharedById: actor.id } });
  },
};
