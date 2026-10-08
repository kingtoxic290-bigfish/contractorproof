import { describe, expect, it } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";
import { createNotification } from "../src/repositories/notification.repository";

describe("debug notification inside transaction", () => {
  it("should create notification with milestone inside transaction", async () => {
    const user = await prisma.user.create({
      data: { email: `u-${Date.now()}@test.com`, passwordHash: await hashPassword("password"), fullName: "U", role: "CLIENT" },
    });
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    const project = await prisma.project.create({ data: { clientId: user.id, contractorId: contractor.id, name: "P" } });
    const milestone = await prisma.milestone.create({ data: { projectId: project.id, name: "M" } });

    console.log("milestone:", milestone.id);

    await prisma.$transaction(async (tx) => {
      const updated = await tx.milestone.update({
        where: { id: milestone.id },
        data: { status: "VERIFIED" },
      });
      console.log("updated milestone:", updated.id);

      // Use global prisma instance inside transaction
      const notif = await createNotification({
        recipientUserId: user.id,
        type: "MILESTONE_VERIFIED",
        title: "T",
        message: "M",
        projectId: project.id,
        milestoneId: milestone.id,
      });
      console.log("notification:", notif.id);
    });

    const notifications = await prisma.notification.findMany({ where: { milestoneId: milestone.id } });
    console.log("notifications in DB:", notifications.length);
    expect(notifications).toHaveLength(1);
  });
});
