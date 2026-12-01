import { prisma } from "../../repositories/prisma";

export const programmeRepository = {
  findProgrammeByProject: (projectId: string) => prisma.projectProgramme.findUnique({ where: { projectId }, include: { ProgrammeActivity: true, ActivityDependency: true, ProgrammeCalendar: { include: { ProgrammeHoliday: true, ProgrammeCalendarException: true } }, ProgrammeSubmissionHistory: true, ProgrammeApproval: true, ProgrammeBaseline: true, ProgrammeComment: true, ProgrammeMilestone: true } }),
  createProgramme: (data: any) => prisma.projectProgramme.create({ data }),
  createActivity: (data: any) => prisma.programmeActivity.create({ data }),
  updateActivity: (id: string, data: any) => prisma.programmeActivity.update({ where: { id }, data }),
  deleteActivity: (id: string) => prisma.programmeActivity.delete({ where: { id } }),
  createDependency: (data: any) => prisma.activityDependency.create({ data }),
  createSubmission: (data: any) => prisma.programmeSubmissionHistory.create({ data }),
  createApproval: (data: any) => prisma.programmeApproval.create({ data }),
  createBaseline: (data: any) => prisma.programmeBaseline.create({ data }),
  addComment: (data: any) => prisma.programmeComment.create({ data }),
};
