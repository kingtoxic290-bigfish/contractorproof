import { prisma } from "../../repositories/prisma";

export const programmeRevisionRepository = {
  async findProgrammeById(programmeId: string) {
    const prog = await prisma.projectProgramme.findUnique({
      where: { id: programmeId },
      include: {
        Project: true,
        ProgrammeBaseline: { orderBy: { createdAt: "desc" } },
      },
    });
    if (!prog) return null;
    const currentBaseline = prog.ProgrammeBaseline?.find((b: any) => b.id === prog.currentApprovedBaselineId) || null;
    return { ...prog, currentApprovedBaseline: currentBaseline };
  },
  async findBaselineById(baselineId: string) {
    return prisma.programmeBaseline.findUnique({
      where: { id: baselineId },
    });
  },
  async getNextRevisionNumber(programmeId: string) {
    const last = await prisma.programmeRevision.findFirst({
      where: { programmeId },
      orderBy: { revisionNumber: "desc" },
    });
    return (last?.revisionNumber || 0) + 1;
  },
  async createRevision(data: any) {
    return prisma.programmeRevision.create({ data });
  },
  async findRevisionById(id: string) {
    return prisma.programmeRevision.findUnique({
      where: { id },
      include: {
        ProjectProgramme: { include: { Project: true } },
        ProgrammeBaseline: true,
        ProgrammeRevisionActivity: true,
        ProgrammeRevisionDependency: true,
        ProgrammeRevisionCalendar: { include: { ProgrammeRevisionHoliday: true, ProgrammeRevisionException: true } },
        ProgrammeRevisionMilestone: true,
        ProgrammeRevisionEvent: true,
      },
    });
  },
  async findRevisionWithFull(id: string) {
    return prisma.programmeRevision.findUnique({
      where: { id },
      include: {
        ProjectProgramme: { include: { Project: true, ProgrammeBaseline: { orderBy: { createdAt: "desc" } } } },
        ProgrammeBaseline: true,
        ProgrammeRevisionActivity: { orderBy: { id: "asc" } },
        ProgrammeRevisionDependency: true,
        ProgrammeRevisionCalendar: { include: { ProgrammeRevisionHoliday: true, ProgrammeRevisionException: true } },
        ProgrammeRevisionMilestone: true,
        ProgrammeRevisionEvent: { orderBy: { createdAt: "asc" } },
      },
    });
  },
  async updateRevision(id: string, data: any) {
    return prisma.programmeRevision.update({ where: { id }, data });
  },
  async deleteRevisionActivities(revisionId: string) {
    await prisma.programmeRevisionActivity.deleteMany({ where: { revisionId } });
  },
  async deleteRevisionDependencies(revisionId: string) {
    await prisma.programmeRevisionDependency.deleteMany({ where: { revisionId } });
  },
  async deleteRevisionCalendar(revisionId: string) {
    const cal = await prisma.programmeRevisionCalendar.findUnique({ where: { revisionId } });
    if (cal) {
      await prisma.programmeRevisionHoliday.deleteMany({ where: { calendarId: cal.id } });
      await prisma.programmeRevisionException.deleteMany({ where: { calendarId: cal.id } });
      await prisma.programmeRevisionCalendar.delete({ where: { id: cal.id } });
    }
  },
  async deleteRevisionMilestones(revisionId: string) {
    await prisma.programmeRevisionMilestone.deleteMany({ where: { revisionId } });
  },
  async createRevisionActivityMany(data: any[]) {
    if (data.length === 0) return [];
    return prisma.programmeRevisionActivity.createMany({ data });
  },
  async createRevisionDependencyMany(data: any[]) {
    if (data.length === 0) return [];
    return prisma.programmeRevisionDependency.createMany({ data });
  },
  async createRevisionCalendar(data: any) {
    return prisma.programmeRevisionCalendar.create({ data });
  },
  async createRevisionHolidayMany(data: any[]) {
    if (data.length === 0) return [];
    return prisma.programmeRevisionHoliday.createMany({ data });
  },
  async createRevisionExceptionMany(data: any[]) {
    if (data.length === 0) return [];
    return prisma.programmeRevisionException.createMany({ data });
  },
  async createRevisionMilestoneMany(data: any[]) {
    if (data.length === 0) return [];
    return prisma.programmeRevisionMilestone.createMany({ data });
  },
  async createRevisionEvent(data: any) {
    return prisma.programmeRevisionEvent.create({ data });
  },
  async findRevisionActivityById(id: string) {
    return prisma.programmeRevisionActivity.findUnique({ where: { id }, include: { ProgrammeRevision: true } });
  },
};
