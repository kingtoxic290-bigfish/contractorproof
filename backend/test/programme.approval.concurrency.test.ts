import { afterEach, describe, expect, it } from "vitest";
import request from "supertest";
import { app } from "../src/app";
import { prisma } from "../src/repositories/prisma";
import { registerContractor, registerClient, cleanupQaUsers } from "./qa/fixtures";
import { randomUUID } from "crypto";

describe("Programme approval concurrency and rollback", () => {
  afterEach(cleanupQaUsers);

  it("two simultaneous approval attempts create only one approval and one baseline", async () => {
    const contractor = await registerContractor("PC Contractor");
    const homeowner = await registerClient("PC Homeowner");

    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, clientId: homeowner.userId, name: "PA Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date()  } as any,
    });

    await request(app)
      .post("/api/v1/programme")
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const prog = await prisma.projectProgramme.findUnique({ where: { projectId: project.id } });
    expect(prog).toBeTruthy();

    await request(app)
      .post(`/api/v1/programme/${prog!.id}/submit`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const p1 = request(app)
      .post(`/api/v1/programme/${prog!.id}/approve`)
      .set("Authorization", `Bearer ${homeowner.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });
    const p2 = request(app)
      .post(`/api/v1/programme/${prog!.id}/approve`)
      .set("Authorization", `Bearer ${homeowner.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const [r1, r2] = await Promise.all([p1, p2]);
    const statuses = [r1.status, r2.status];
    // only one should succeed, other should fail
    const successes = statuses.filter((s) => s === 200).length;
    expect(successes).toBe(1);

    const approvals = await prisma.programmeApproval.findMany({ where: { programmeId: prog!.id, decision: "APPROVED" } });
    expect(approvals.length).toBe(1);
    const baselines = await prisma.programmeBaseline.findMany({ where: { programmeId: prog!.id } });
    expect(baselines.length).toBe(1);

    const finalProg = await prisma.projectProgramme.findUnique({ where: { id: prog!.id } });
    expect(finalProg?.status).toBe("APPROVED");
  });

  it("baseline creation failure rolls back approval transaction", async () => {
    const contractor = await registerContractor("RB Contractor");
    const homeowner = await registerClient("RB Homeowner");

    const project = await prisma.project.create({
      data: { id: randomUUID(), contractorId: contractor.contractorId, name: "RB Project", contractStartDate: new Date('2026-01-01'), updatedAt: new Date()  } as any,
    });

    await request(app)
      .post("/api/v1/programme")
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const prog = await prisma.projectProgramme.findUnique({ where: { projectId: project.id } });
    expect(prog).toBeTruthy();

    await request(app)
      .post(`/api/v1/programme/${prog!.id}/submit`)
      .set("Authorization", `Bearer ${contractor.token}`)
      .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });

    const origTransaction = (prisma as any).$transaction;
    (prisma as any).$transaction = async function (fn: any) {
      return origTransaction.call(prisma, async (tx: any) => {
        const origTxCreate = tx.programmeBaseline?.create;
        if (tx.programmeBaseline) {
          tx.programmeBaseline.create = async function () {
            throw new Error("BASELINE_FAIL");
          };
        }
        try {
          const result = await fn(tx);
          return result;
        } finally {
          if (tx.programmeBaseline && origTxCreate) {
            tx.programmeBaseline.create = origTxCreate;
          }
        }
      });
    };
    try {
      const res = await request(app)
        .post(`/api/v1/programme/${prog!.id}/approve`)
        .set("Authorization", `Bearer ${homeowner.token}`)
        .send({ projectId: project.id, assignedContractorId: contractor.contractorId, homeownerId: homeowner.userId });
      expect(res.status).not.toBe(200);
    } finally {
      (prisma as any).$transaction = origTransaction;
    }

    const approvals = await prisma.programmeApproval.findMany({ where: { programmeId: prog!.id } });
    expect(approvals.length).toBe(0);
    const baselines = await prisma.programmeBaseline.findMany({ where: { programmeId: prog!.id } });
    expect(baselines.length).toBe(0);
    const finalProg = await prisma.projectProgramme.findUnique({ where: { id: prog!.id } });
    expect(finalProg?.status).not.toBe("APPROVED");
  });
});
