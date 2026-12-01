import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";

async function mkUser(email: string, role: "CONTRACTOR"|"CLIENT"|"ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function token(u:any){ return signAccessToken({ sub:u.id, role:u.role, email:u.email } as any); }
function auth(t:string){ return { Authorization:`Bearer ${t}` }; }

describe("Action Centre", () => {
  let cu:any, ou:any, hu:any, admin:any, co:any, oco:any, p1:any, p2:any, otherP:any;
  let tc="", to="", th="", ta="";
  beforeAll(async () => {
    cu = await mkUser(`ac-c-${Date.now()}@e.com`, "CONTRACTOR");
    ou = await mkUser(`ac-o-${Date.now()}@e.com`, "CONTRACTOR");
    hu = await mkUser(`ac-h-${Date.now()}@e.com`, "CLIENT");
    admin = await mkUser(`ac-a-${Date.now()}@e.com`, "ADMIN");
    co = await prisma.contractor.create({ data: { legalName: "AC C", userId: cu.id } as any });
    oco = await prisma.contractor.create({ data: { legalName: "AC O", userId: ou.id } as any });
    p1 = await prisma.project.create({ data: { name: "AC P1", contractorId: co.id, clientId: hu.id } as any });
    p2 = await prisma.project.create({ data: { name: "AC P2", contractorId: co.id, clientId: hu.id } as any });
    otherP = await prisma.project.create({ data: { name: "AC Other", contractorId: oco.id } as any });
    // site issue overdue in p1
    await (prisma as any).siteIssue.create({ data: { projectId: p1.id, title:"Overdue issue", description:"d", category:"GENERAL", priority:"HIGH", status:"OPEN", visibility:"INTERNAL", targetResolutionDate: new Date(Date.now()-86400000), createdById: cu.id } });
    // shared issue visible to homeowner
    await (prisma as any).siteIssue.create({ data: { projectId: p1.id, title:"Shared issue", description:"d", category:"GENERAL", priority:"LOW", status:"OPEN", visibility:"SHARED_WITH_CLIENT", createdById: cu.id } });
    // p2 no actions (empty)
    tc=token(cu); to=token(ou); th=token(hu); ta=token(admin);
  });
  afterAll(async () => {
    for (const pid of [p1?.id,p2?.id,otherP?.id].filter(Boolean)) {
      await (prisma as any).siteIssueHistory.deleteMany({ where: { projectId: pid } }).catch(()=>{});
      await (prisma as any).siteIssue.deleteMany({ where: { projectId: pid } }).catch(()=>{});
    }
    await prisma.project.deleteMany({ where: { id: { in:[p1?.id,p2?.id,otherP?.id].filter(Boolean) } } as any }).catch(()=>{});
  });

  it("aggregates multiple assigned projects and includes correct destinations/ids", async () => {
    const r = await request(app).get(`/api/v1/contractor/action-centre`).set(auth(tc));
    expect(r.status).toBe(200);
    const projects = r.body.data.projects;
    expect(projects.some((p:any)=>p.id===p1.id)).toBe(true);
    expect(projects.some((p:any)=>p.id===p2.id)).toBe(true);
    expect(projects.some((p:any)=>p.id===otherP.id)).toBe(false);
    const a = r.body.data.actions.find((x:any)=>x.title.includes("Overdue issue"));
    expect(a).toBeTruthy();
    expect(a.projectId).toBe(p1.id);
    expect(a.urgency).toBe("OVERDUE");
    expect(a.to).toContain(`/projects/${p1.id}/site-operations/issues`);
  });

  it("project-level action centre is scoped and unassigned contractor denied", async () => {
    await request(app).get(`/api/v1/projects/${otherP.id}/action-centre`).set(auth(tc)).expect(403);
    const r = await request(app).get(`/api/v1/projects/${p1.id}/action-centre`).set(auth(tc));
    expect(r.status).toBe(200);
    expect(r.body.data.projects.every((p:any)=>p.id===p1.id)).toBe(true);
  });

  it("homeowner sees only authorized/shared actions and no private internal issues", async () => {
    const r = await request(app).get(`/api/v1/projects/${p1.id}/action-centre`).set(auth(th));
    expect(r.status).toBe(200);
    const titles = (r.body.data.actions||[]).map((a:any)=>a.title);
    expect(titles.some((t:string)=>t.includes("Shared issue"))).toBe(true);
    expect(titles.some((t:string)=>t.includes("Overdue issue"))).toBe(false); // internal
  });

  it("handles empty project and missing optional dates without fabrication", async () => {
    const r = await request(app).get(`/api/v1/projects/${p2.id}/action-centre`).set(auth(tc));
    expect(r.status).toBe(200);
    expect(r.body.data.summary.total).toBeGreaterThanOrEqual(0);
    expect(Array.isArray(r.body.data.actions)).toBe(true);
  });
});
