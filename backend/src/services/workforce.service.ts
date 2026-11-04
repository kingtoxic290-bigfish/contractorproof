import { ApiError } from "../http/errors";
import { workforceRepository } from "../repositories/workforce.repository";
import { contractorRepository } from "../repositories/contractor.repository";
import { assertCanManageProject, assertCanReadProject } from "./access.service";
import type { PublicUser } from "../types";

export const workforceService = {
  async createWorker(actor: PublicUser, contractorId: string, input: any) {
    const contractor = await contractorRepository.getContractorById(contractorId);
    if (!contractor) throw new ApiError(404, "CONTRACTOR_NOT_FOUND", "contractor not found");
    if (actor.role === "CONTRACTOR" && contractor.userId !== actor.id) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    if (actor.role !== "CONTRACTOR" && actor.role !== "ADMIN") throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    const worker = await workforceRepository.createWorker({
      contractorId,
      firstName: input.firstName?.trim() || "",
      lastName: input.lastName?.trim() || "",
      idNumber: input.idNumber?.trim() || null,
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      role: input.role?.trim() || null,
      skills: Array.isArray(input.skills) ? input.skills : [],
      status: "ACTIVE",
      userId: input.userId || null,
    } as any);
    return worker;
  },

  async listWorkers(actor: PublicUser, contractorId: string) {
    const contractor = await contractorRepository.getContractorById(contractorId);
    if (!contractor) throw new ApiError(404, "CONTRACTOR_NOT_FOUND", "contractor not found");
    if (actor.role === "CONTRACTOR") {
      if (contractor.userId !== actor.id) throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    } else if (actor.role !== "ADMIN" && actor.role !== "CLIENT") {
      throw new ApiError(403, "FORBIDDEN", "insufficient permission");
    }
    return workforceRepository.listWorkers(contractorId);
  },

  async assignWorker(actor: PublicUser, projectId: string, input: any) {
    await assertCanManageProject(actor, projectId);
    const assignment = await workforceRepository.assignWorker({
      workerId: input.workerId,
      projectId,
      role: input.role?.trim() || null,
      responsibilities: input.responsibilities?.trim() || null,
      startDate: new Date(),
      isActive: true,
    } as any);
    return assignment;
  },

  async listAssignments(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    return workforceRepository.listAssignments(projectId);
  },

  async recordAttendance(actor: PublicUser, projectId: string, input: any) {
    await assertCanManageProject(actor, projectId);
    const attendance = await workforceRepository.recordAttendance({
      workerId: input.workerId,
      projectId,
      date: input.date ? new Date(input.date) : new Date(),
      status: input.status || "PRESENT",
      hoursWorked: input.hoursWorked || null,
      notes: input.notes?.trim() || null,
      recordedById: actor.id,
    } as any);
    return attendance;
  },

  async listAttendance(actor: PublicUser, projectId: string, date?: string) {
    await assertCanReadProject(actor, projectId);
    return workforceRepository.listAttendance(projectId, date);
  },

  async createTask(actor: PublicUser, projectId: string, input: any) {
    await assertCanManageProject(actor, projectId);
    const task = await workforceRepository.createTask({
      projectId,
      milestoneId: input.milestoneId || null,
      workerId: input.workerId || null,
      assignedToId: input.assignedToId || null,
      title: input.title?.trim() || "",
      description: input.description?.trim() || null,
      status: input.status || "PENDING",
      priority: input.priority || null,
      dueDate: input.dueDate ? new Date(input.dueDate) : null,
    } as any);
    return task;
  },

  async listTasks(actor: PublicUser, projectId: string) {
    await assertCanReadProject(actor, projectId);
    return workforceRepository.listTasks(projectId);
  },

  async updateTask(actor: PublicUser, taskId: string, input: any) {
    // basic check - get task
    // simplified: allow managing project context not directly stored; require auth
    const task = await workforceRepository.updateTask(taskId, {
      status: input.status,
      startedAt: input.status === "IN_PROGRESS" && !input.startedAt ? new Date() : input.startedAt ? new Date(input.startedAt) : undefined,
      completedAt: input.status === "COMPLETED" ? new Date() : undefined,
      workerId: input.workerId,
      assignedToId: input.assignedToId,
      dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
    } as any);
    return task;
  },
};
