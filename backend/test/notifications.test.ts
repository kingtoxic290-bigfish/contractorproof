import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";
import { signAccessToken } from "../src/utils/jwt";
import { notificationService } from "../src/services/notification.service";

const createdUserIds: string[] = [];
const createdNotificationIds: string[] = [];

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
}

async function cleanup(): Promise<void> {
  const userIds = [...createdUserIds];
  createdUserIds.length = 0;
  if (userIds.length === 0) {
    return;
  }

  await prisma.notification.deleteMany({ where: { recipientUserId: { in: userIds } } });

  const contractors = await prisma.contractor.findMany({
    where: { userId: { in: userIds } },
    select: { id: true },
  });
  const contractorIds = contractors.map((c) => c.id);
  if (contractorIds.length > 0) {
    const projects = await prisma.project.findMany({
      where: { contractorId: { in: contractorIds } },
      select: { id: true },
    });
    const projectIds = projects.map((p) => p.id);
    if (projectIds.length > 0) {
      await prisma.milestone.deleteMany({ where: { projectId: { in: projectIds } } });
      await prisma.project.deleteMany({ where: { id: { in: projectIds } } });
    }
    await prisma.contractor.deleteMany({ where: { userId: { in: userIds } } });
  }

  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
}

async function createUser(role: "CONTRACTOR" | "CLIENT" | "ADMIN" = "CONTRACTOR") {
  const email = uniqueEmail(role.toLowerCase());
  const user = await prisma.user.create({
    data: {
      email,
      passwordHash: await hashPassword("password123"),
      fullName: `${role} User`,
      role,
    },
  });
  createdUserIds.push(user.id);
  return {
    id: user.id,
    email: user.email,
    token: signAccessToken({ sub: user.id, email: user.email, role: user.role }),
  };
}

describe("notifications API", () => {
  afterEach(async () => {
    await cleanup();
  });

  it("returns 401 for unauthenticated list", async () => {
    const response = await request(app).get("/api/v1/notifications");
    expect(response.status).toBe(401);
  });

  it("returns 401 for unauthenticated unread count", async () => {
    const response = await request(app).get("/api/v1/notifications/unread-count");
    expect(response.status).toBe(401);
  });

  it("lists own notifications", async () => {
    const owner = await createUser("CONTRACTOR");
    const other = await createUser("CLIENT");

    await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Invitation",
      message: "You are invited",
    });
    await notificationService.create({
      recipientUserId: other.id,
      type: "PROJECT_INVITATION",
      title: "Other",
      message: "Other notification",
    });

    const response = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.notifications).toHaveLength(1);
    expect(response.body.data.notifications[0].title).toBe("Invitation");
    expect(response.body.data.pagination.total).toBe(1);
  });

  it("returns unread count", async () => {
    const owner = await createUser("CONTRACTOR");

    await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Unread 1",
      message: "Unread",
    });
    await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Unread 2",
      message: "Unread",
    });

    const response = await request(app)
      .get("/api/v1/notifications/unread-count")
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.count).toBe(2);
  });

  it("marks own notification as read", async () => {
    const owner = await createUser("CONTRACTOR");

    const notification = await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Read me",
      message: "Read",
    });

    const response = await request(app)
      .patch(`/api/v1/notifications/${notification.id}/read`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.notification.readAt).not.toBeNull();
  });

  it("returns 404 when marking another user's notification as read", async () => {
    const owner = await createUser("CONTRACTOR");
    const other = await createUser("CLIENT");

    const notification = await notificationService.create({
      recipientUserId: other.id,
      type: "PROJECT_INVITATION",
      title: "Not yours",
      message: "Not yours",
    });

    const response = await request(app)
      .patch(`/api/v1/notifications/${notification.id}/read`)
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.status).toBe(404);
  });

  it("marks all as read for current user only", async () => {
    const owner = await createUser("CONTRACTOR");
    const other = await createUser("CLIENT");

    const ownerNotification = await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Owner 1",
      message: "Owner",
    });
    const otherNotification = await notificationService.create({
      recipientUserId: other.id,
      type: "PROJECT_INVITATION",
      title: "Other 1",
      message: "Other",
    });

    const response = await request(app)
      .patch("/api/v1/notifications/read-all")
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.status).toBe(200);
    expect(response.body.data.updated).toBe(1);

    const ownerRow = await prisma.notification.findUnique({ where: { id: ownerNotification.id } });
    const otherRow = await prisma.notification.findUnique({ where: { id: otherNotification.id } });
    expect(ownerRow?.readAt).not.toBeNull();
    expect(otherRow?.readAt).toBeNull();
  });

  it("supports project and milestone references", async () => {
    const owner = await createUser("CONTRACTOR");

    const contractor = await prisma.contractor.create({
      data: { userId: owner.id, legalName: "Test Contractor" },
    });

    const project = await prisma.project.create({
      data: { contractorId: contractor.id, name: "Test Project" },
    });
    const milestone = await prisma.milestone.create({
      data: { projectId: project.id, name: "Test Milestone" },
    });

    const notification = await notificationService.create({
      recipientUserId: owner.id,
      type: "MILESTONE_VERIFIED",
      title: "Verified",
      message: "Milestone verified",
      projectId: project.id,
      milestoneId: milestone.id,
    });

    expect(notification.projectId).toBe(project.id);
    expect(notification.milestoneId).toBe(milestone.id);
  });

  it("rejects invalid references", async () => {
    const owner = await createUser("CONTRACTOR");

    await expect(
      notificationService.create({
        recipientUserId: owner.id,
        type: "MILESTONE_VERIFIED",
        title: "Bad",
        message: "Bad",
        projectId: "non-existent",
      }),
    ).rejects.toThrow("project not found");
  });

  it("returns notifications newest first", async () => {
    const owner = await createUser("CONTRACTOR");

    await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "Old",
      message: "Old",
    });
    await notificationService.create({
      recipientUserId: owner.id,
      type: "PROJECT_INVITATION",
      title: "New",
      message: "New",
    });

    const response = await request(app)
      .get("/api/v1/notifications")
      .set("Authorization", `Bearer ${owner.token}`);

    expect(response.body.data.notifications[0].title).toBe("New");
    expect(response.body.data.notifications[1].title).toBe("Old");
  });

  it("supports pagination", async () => {
    const owner = await createUser("CONTRACTOR");

    for (let i = 0; i < 5; i++) {
      await notificationService.create({
        recipientUserId: owner.id,
        type: "PROJECT_INVITATION",
        title: `N${i}`,
        message: "Msg",
      });
    }

    const page1 = await request(app)
      .get("/api/v1/notifications?limit=2")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(page1.body.data.notifications).toHaveLength(2);
    expect(page1.body.data.pagination.page).toBe(1);
    expect(page1.body.data.pagination.total).toBe(5);
    expect(page1.body.data.pagination.totalPages).toBe(3);

    const page2 = await request(app)
      .get("/api/v1/notifications?limit=2&page=2")
      .set("Authorization", `Bearer ${owner.token}`);
    expect(page2.body.data.notifications).toHaveLength(2);
    expect(page2.body.data.pagination.page).toBe(2);
  });
});
