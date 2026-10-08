import { describe, expect, it } from "vitest";
import { prisma } from "../src/repositories/prisma";
import { hashPassword } from "../src/utils/password";

describe("debug notification fk 2", () => {
  it("should create notification with milestoneId", async () => {
    const user = await prisma.user.create({
      data: { email: `u-${Date.now()}@test.com`, passwordHash: await hashPassword("password"), fullName: "U", role: "CLIENT" },
    });
    const contractor = await prisma.contractor.create({ data: { userId: user.id, legalName: "T" } });
    const project = await prisma.project.create({ data: { clientId: user.id, contractorId: contractor.id, name: "P" } });
    const milestone = await prisma.milestone.create({ data: { projectId: project.id, name: "M" } });

    console.log("milestone:", milestone.id);

    const notif = await prisma.notification.create({
      data: {
        recipientUserId: user.id,
        type: "MILESTONE_VERIFIED",
        title: "T",
        message: "M",
        projectId: project.id,
        milestoneId: milestone.id,
      },
    });
    console.log("notification:", notif.id);
  });
});
