import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export const workforceRepository = {
  async createWorker(data: Prisma.WorkerUncheckedCreateInput) {
    return prisma.worker.create({ data });
  },

  async listWorkers(contractorId: string) {
    return prisma.worker.findMany({ where: { contractorId }, orderBy: { createdAt: "asc" } });
  },

  async findWorker(id: string) {
    return prisma.worker.findUnique({ where: { id } });
  },

  async assignWorker(data: Prisma.WorkerAssignmentUncheckedCreateInput) {
    return prisma.workerAssignment.create({ data });
  },

  async listAssignments(projectId: string) {
    return prisma.workerAssignment.findMany({ where: { projectId }, include: { Worker: true }, orderBy: { createdAt: "asc" } });
  },

  async recordAttendance(data: Prisma.AttendanceUncheckedCreateInput) {
    return prisma.attendance.upsert({
      where: { workerId_projectId_date: { workerId: data.workerId as string, projectId: data.projectId as string, date: new Date(data.date as any) } },
      create: data,
      update: { status: data.status, hoursWorked: data.hoursWorked, notes: data.notes, recordedById: data.recordedById },
    });
  },

  async listAttendance(projectId: string, date?: string) {
    return prisma.attendance.findMany({
      where: { projectId, ...(date ? { date: new Date(date) } : {}) },
      include: { Worker: true },
      orderBy: [{ date: "desc" }, { workerId: "asc" }],
    });
  },

  async createTask(data: Prisma.WorkTaskUncheckedCreateInput) {
    return prisma.workTask.create({ data });
  },

  async listTasks(projectId: string) {
    return prisma.workTask.findMany({ where: { projectId }, include: { Worker: true, User: true }, orderBy: { createdAt: "desc" } });
  },

  async updateTask(id: string, data: Prisma.WorkTaskUncheckedUpdateInput) {
    return prisma.workTask.update({ where: { id }, data });
  },
};
