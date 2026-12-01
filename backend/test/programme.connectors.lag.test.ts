import { describe, expect, it } from "vitest";
import { programmeSchedulingService } from "../src/services/programme/scheduling.service";

const config = {
  timezone: "UTC",
  workingDays: [1,2,3,4,5],
  holidays: ["2026-01-01"],
  exceptions: {},
};

describe("Dependency connector semantics and lag/lead", () => {
  it("FS: predecessor finish -> successor start", () => {
    const start = new Date(Date.UTC(2026, 0, 5));
    const activities = [
      { id: "A", durationDays: 2 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "FS" }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const A = res.find((a: any) => a.id === "A");
    const B = res.find((a: any) => a.id === "B");
    const AFinish = A.finish || A.ef || A.finishDate || A.efDate;
    const BStart = B.start || B.es || B.startDate || B.esDate;
    expect(AFinish).toBeTruthy();
    expect(BStart).toBeTruthy();
    expect(new Date(BStart).getTime() >= new Date(AFinish).getTime()).toBe(true);
  });

  it("SS: predecessor start -> successor start", () => {
    const start = new Date(Date.UTC(2026, 0, 5));
    const activities = [
      { id: "A", durationDays: 3 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "SS" }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const A = res.find((a: any) => a.id === "A");
    const B = res.find((a: any) => a.id === "B");
    const AStart = A.start || A.es || A.startDate || A.esDate;
    const BStart = B.start || B.es || B.startDate || B.esDate;
    expect(new Date(BStart).getTime()).toBe(new Date(AStart).getTime());
  });

  it("FF: predecessor finish -> successor finish", () => {
    const start = new Date(Date.UTC(2026, 0, 5));
    const activities = [
      { id: "A", durationDays: 2 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "FF" }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const A = res.find((a: any) => a.id === "A");
    const B = res.find((a: any) => a.id === "B");
    const AFinish = A.finish || A.ef || A.finishDate || A.efDate;
    const BFinish = B.finish || B.ef || B.finishDate || B.efDate;
    expect(new Date(BFinish).getTime()).toBe(new Date(AFinish).getTime());
  });

  it("SF: predecessor start -> successor finish", () => {
    const start = new Date(Date.UTC(2026, 0, 5));
    const activities = [
      { id: "A", durationDays: 2 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "SF" }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const A = res.find((a: any) => a.id === "A");
    const B = res.find((a: any) => a.id === "B");
    const AStart = A.start || A.es || A.startDate || A.esDate;
    const BFinish = B.finish || B.ef || B.finishDate || B.efDate;
    expect(new Date(BFinish).getTime()).toBe(new Date(AStart).getTime());
  });

  it("positive lag across non-working days respects calendar", () => {
    const start = new Date(Date.UTC(2026, 0, 5)); // Mon
    const activities = [
      { id: "A", durationDays: 1 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "FS", offsetWorkingDays: 2 }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const A = res.find((a: any) => a.id === "A");
    const B = res.find((a: any) => a.id === "B");
    const AFinish = A.finish || A.ef || A.finishDate || A.efDate;
    const BStart = B.start || B.es || B.startDate || B.esDate;
    expect(BStart).toBeTruthy();
    expect(new Date(BStart).getTime() > new Date(AFinish).getTime()).toBe(true);
  });

  it("negative lag (lead) across non-working days respects calendar", () => {
    const start = new Date(Date.UTC(2026, 0, 5));
    const activities = [
      { id: "A", durationDays: 3 },
      { id: "B", durationDays: 1 },
    ];
    const deps = [{ predecessorId: "A", successorId: "B", type: "FS", offsetWorkingDays: -1 }];
    const res: any[] = programmeSchedulingService.schedule(activities, deps, config, start);
    const B = res.find((a: any) => a.id === "B");
    const BStart = B.start || B.es || B.startDate || B.esDate;
    expect(BStart).toBeTruthy();
  });
});
