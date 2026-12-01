import request from "supertest";
import { beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { signAccessToken } from "../src/utils/jwt";
import { createNotification } from "../src/repositories/notification.repository";
import { projectNotificationService } from "../src/services/project-notification.service";

async function mkUser(email: string, role: "CONTRACTOR"|"CLIENT"|"ADMIN") {
  return prisma.user.create({ data: { email, passwordHash: "hash", role, fullName: email } as any });
}
function token(u:any){ return signAccessToken({ sub:u.id, role:u.role, email:u.email } as any); }
function auth(t:string){ return { Authorization:`Bearer ${t}` }; }

describe("notification inbox integration", () => {
  let cu:any, hu:any, ou:any, co:any, oco:any, p:any, op:any;
  beforeEach(async () => {
    cu=await mkUser(`ni-c-${Date.now()}-${Math.random()}@e.com`,"CONTRACTOR");
    hu=await mkUser(`ni-h-${Date.now()}-${Math.random()}@e.com`,"CLIENT");
    ou=await mkUser(`ni-o-${Date.now()}-${Math.random()}@e.com`,"CONTRACTOR");
    co=await prisma.contractor.create({ data:{ legalName:"NIC", userId:cu.id } as any });
    oco=await prisma.contractor.create({ data:{ legalName:"NIO", userId:ou.id } as any });
    p=await prisma.project.create({ data:{ name:"Notif P", contractorId:co.id, clientId:hu.id } as any });
    op=await prisma.project.create({ data:{ name:"Notif OP", contractorId:oco.id } as any });
  });

  it("dedupes retried events by dedupeKey per recipient and keeps in-app notification", async () => {
    const base = `dedupe:${p.id}:${Date.now()}`;
    const n1 = await createNotification({ recipientUserId: hu.id, type: "COMMUNICATION_ADDRESS", title: "A", message: "B", projectId: p.id, dedupeKey: `${base}:${hu.id}`, category: "COMMUNICATION", targetPath: `/projects/${p.id}/communications/x` } as any);
    const n2 = await createNotification({ recipientUserId: hu.id, type: "COMMUNICATION_ADDRESS", title: "A", message: "B", projectId: p.id, dedupeKey: `${base}:${hu.id}`, category: "COMMUNICATION", targetPath: `/projects/${p.id}/communications/x` } as any);
    expect(n2.id).toBe(n1.id);
    const count = await prisma.notification.count({ where: { recipientUserId: hu.id, dedupeKey: `${base}:${hu.id}` } });
    expect(count).toBe(1);
  });

  it("list filters read state/category/project and unread count reflect own notifications only", async () => {
    await createNotification({ recipientUserId: hu.id, type: "COMMUNICATION_RESPONSE", title: "R", message: "M", projectId: p.id, category: "COMMUNICATION" } as any);
    await createNotification({ recipientUserId: hu.id, type: "SITE_ISSUE_SHARED", title: "S", message: "M", projectId: p.id, category: "SITE_OPERATIONS" } as any);
    await createNotification({ recipientUserId: ou.id, type: "COMMUNICATION_RESPONSE", title: "X", message: "M", projectId: op.id, category: "COMMUNICATION" } as any);
    const list = await request(app).get(`/api/v1/notifications?projectId=${p.id}&category=COMMUNICATION&read=unread`).set(auth(token(hu)));
    expect(list.status).toBe(200);
    expect(list.body.data.notifications.length).toBe(1);
    expect(list.body.data.notifications[0].projectId).toBe(p.id);
    const unread = await request(app).get(`/api/v1/notifications/unread-count`).set(auth(token(hu)));
    expect(unread.body.data.count).toBeGreaterThanOrEqual(2);
  });

  it("never notifies homeowner for internal-only site issues and does not leak private previews", async () => {
    await projectNotificationService.notifySiteIssue({ id: "issue-int", projectId: p.id, visibility: "INTERNAL", status: "OPEN" } as any, "SHARED", cu.id);
    const toHome = await prisma.notification.findMany({ where: { recipientUserId: hu.id, type: "SITE_ISSUE_SHARED" as any } });
    expect(toHome.length).toBe(0);
  });

  it("shared site issue can notify homeowner with generic/non-private message", async () => {
    const issue = await (prisma as any).siteIssue.create({ data: { projectId: p.id, title:"Secret internal title should not leak in generic copy", description:"d", category:"GENERAL", priority:"LOW", status:"OPEN", visibility:"SHARED_WITH_CLIENT", createdById: cu.id } });
    await projectNotificationService.notifySiteIssue(issue, "SHARED", cu.id);
    const toHome = await prisma.notification.findMany({ where: { recipientUserId: hu.id, targetId: issue.id } });
    expect(toHome.length).toBeGreaterThanOrEqual(1);
    // privacy: title/description not included in stored notification message
    expect(String(toHome[0].message)).not.toContain("Secret internal title");
  });
});
