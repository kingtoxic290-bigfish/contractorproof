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

describe("Site operations evidence & publishing", () => {
  let cu:any, hu:any, ou:any, contractor:any, otherContractor:any, project:any, otherProject:any, milestone:any, otherMilestone:any, evidence:any, otherEvidence:any;
  let tc="", th="", to="";
  beforeAll(async () => {
    cu = await mkUser(`soe-c-${Date.now()}@e.com`, "CONTRACTOR");
    hu = await mkUser(`soe-h-${Date.now()}@e.com`, "CLIENT");
    ou = await mkUser(`soe-o-${Date.now()}@e.com`, "CONTRACTOR");
    contractor = await prisma.contractor.create({ data: { legalName: "SOE C", userId: cu.id } as any });
    otherContractor = await prisma.contractor.create({ data: { legalName: "SOE O", userId: ou.id } as any });
    project = await prisma.project.create({ data: { name: "SOE P", contractorId: contractor.id, clientId: hu.id } as any });
    otherProject = await prisma.project.create({ data: { name: "SOE OP", contractorId: otherContractor.id } as any });
    milestone = await prisma.milestone.create({ data: { projectId: project.id, name: "M1" } as any });
    otherMilestone = await prisma.milestone.create({ data: { projectId: otherProject.id, name: "M2" } as any });
    evidence = await prisma.evidence.create({ data: { milestoneId: milestone.id, uploadedById: cu.id, fileName:"a.jpg", storageKey:"k1", mimeType:"image/jpeg", sizeBytes:1, sha256:"a".repeat(64) } as any });
    otherEvidence = await prisma.evidence.create({ data: { milestoneId: otherMilestone.id, uploadedById: ou.id, fileName:"b.jpg", storageKey:"k2", mimeType:"image/jpeg", sizeBytes:1, sha256:"b".repeat(64) } as any });
    tc=token(cu); th=token(hu); to=token(ou);
  });
  afterAll(async () => {
    await (prisma as any).siteDiaryEvidence.deleteMany({ where: { Diary: { projectId: project?.id } } }).catch(()=>{});
    await (prisma as any).siteDiary.deleteMany({ where: { projectId: project?.id } }).catch(()=>{});
    await prisma.evidence.deleteMany({ where: { id: { in:[evidence?.id, otherEvidence?.id].filter(Boolean) } } as any }).catch(()=>{});
    await prisma.milestone.deleteMany({ where: { id: { in:[milestone?.id, otherMilestone?.id].filter(Boolean) } } as any }).catch(()=>{});
    await prisma.project.deleteMany({ where: { id: { in:[project?.id, otherProject?.id].filter(Boolean) } } as any }).catch(()=>{});
  });

  it("rejects cross-project evidence attachment", async () => {
    const r = await request(app).post(`/api/v1/projects/${project.id}/site-diaries`).set(auth(tc)).send({ reportDate:"2026-01-20", summary:"x", evidenceLinks:[{ evidenceId: otherEvidence.id }] });
    expect(r.status).toBe(400);
  });

  it("attaches project evidence and homeowner sees only published/shared controlled report", async () => {
    const c = await request(app).post(`/api/v1/projects/${project.id}/site-diaries`).set(auth(tc)).send({ reportDate:"2026-01-21", summary:"internal", delays:"private delay", visibility:"INTERNAL", evidenceLinks:[{ evidenceId: evidence.id, fileName:"a.jpg" }] });
    expect(c.status).toBe(201);
    const id = c.body.data.diary.id;
    await request(app).post(`/api/v1/site-diaries/${id}/finalize`).set(auth(tc)).expect(200);
    // internal hidden
    await request(app).get(`/api/v1/site-diaries/${id}/report`).set(auth(th)).expect(403);
    await request(app).post(`/api/v1/site-diaries/${id}/publish`).set(auth(tc)).expect(200);
    const rep = await request(app).get(`/api/v1/site-diaries/${id}/report`).set(auth(th));
    expect(rep.status).toBe(200);
    expect(rep.body.data.report.delays).toBeNull(); // private notes hidden in controlled report
    expect((rep.body.data.report.evidenceLinks||[]).length).toBe(1);
  });

  it("evidence library is project-scoped and rejects unauthorized access", async () => {
    await request(app).get(`/api/v1/projects/${project.id}/site-operations/evidence-library`).set(auth(to)).expect(403);
    const ok = await request(app).get(`/api/v1/projects/${project.id}/site-operations/evidence-library`).set(auth(tc));
    expect(ok.status).toBe(200);
    expect(Array.isArray(ok.body.data.items)).toBe(true);
  });
});
