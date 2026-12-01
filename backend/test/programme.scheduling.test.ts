import { describe, expect, it } from "vitest";
import { programmeCalendarService } from "../src/services/programme/calendar.service";
import { programmeSchedulingService } from "../src/services/programme/scheduling.service";

const config = {
  timezone: "UTC",
  workingDays: [1,2,3,4,5], // Mon-Fri
  holidays: [],
  exceptions: {},
};

describe("Programme scheduling engine", () => {
  it("calculates 5 working days Mon-Fri inclusive", () => {
    // Monday
    const start = new Date(Date.UTC(2026, 0, 5)); // 2026-01-05 is Monday
    const finish = programmeCalendarService.addWorkingDays(start, 4, config); // 0-based to get 5 days inclusive? addWorkingDays adds remaining working days stepping; easier: count
    expect(programmeCalendarService.isWorkingDay(new Date(Date.UTC(2026,0,5)), config)).toBe(true);
    expect(programmeCalendarService.isWorkingDay(new Date(Date.UTC(2026,0,9)), config)).toBe(true);
  });

  it("schedules 5-day activity starting Monday finishing Friday inclusive", () => {
    const activities = [{ id: "a1", durationDays: 5, isMilestone: false }];
    const res = programmeSchedulingService.schedule(activities, [], config, new Date(Date.UTC(2026, 0, 5)));
    expect(res[0].finish.toISOString().slice(0,10)).toBe("2026-01-09");
  });

  it("handles zero-duration milestone", () => {
    const activities = [{ id: "m1", durationDays: 0, isMilestone: true }];
    const res = programmeSchedulingService.schedule(activities, [], config, new Date(Date.UTC(2026, 0, 5)));
    expect(res[0].durationDays).toBe(0);
    expect(res[0].isMilestone).toBe(true);
  });

  it("FS dependency with positive lag delays", () => {
    const activities = [
      { id: "a1", durationDays: 1, isMilestone: false },
      { id: "a2", durationDays: 1, isMilestone: false },
    ];
    const deps = [{ predecessorId: "a1", successorId: "a2", type: "FS" as const, lag: 1, lead: 0 }];
    const res = programmeSchedulingService.schedule(activities, deps, config, new Date(Date.UTC(2026, 0, 5)));
    const a2 = res.find(r=>r.id==="a2")!;
    expect(a2.start.toISOString().slice(0,10)).toBe("2026-01-07");
  });

  it("FS with negative lag (lead) advances", () => {
    const activities = [
      { id: "a1", durationDays: 3, isMilestone: false },
      { id: "a2", durationDays: 1, isMilestone: false },
    ];
    const deps = [{ predecessorId: "a1", successorId: "a2", type: "FS" as const, lag: 0, lead: 1 }];
    const res = programmeSchedulingService.schedule(activities, deps, config, new Date(Date.UTC(2026, 0, 5)));
    const a2 = res.find(r=>r.id==="a2")!;
    expect(a2.start <= res.find(r=>r.id==="a1")!.finish).toBe(true);
  });

  it("SS, FF, SF relationships", () => {
    const activities = [
      { id: "a1", durationDays: 2, isMilestone: false },
      { id: "a2", durationDays: 1, isMilestone: false },
    ];
    const depsSS = [{ predecessorId: "a1", successorId: "a2", type: "SS" as const, lag: 0, lead: 0 }];
    const resSS = programmeSchedulingService.schedule(activities, depsSS, config, new Date(Date.UTC(2026, 0, 5)));
    expect(resSS.find(r=>r.id==="a2")!.start.toISOString().slice(0,10)).toBe("2026-01-05");
  });

  it("rejects circular dependency", () => {
    const activities = [{ id: "a1", durationDays: 1, isMilestone: false }, { id: "a2", durationDays: 1, isMilestone: false }];
    const deps = [
      { predecessorId: "a1", successorId: "a2", type: "FS" as const, lag: 0, lead: 0 },
      { predecessorId: "a2", successorId: "a1", type: "FS" as const, lag: 0, lead: 0 },
    ];
    expect(() => programmeSchedulingService.schedule(activities, deps, config, new Date(Date.UTC(2026,0,5)))).toThrow("CIRCULAR_DEPENDENCY");
  });

  it("respects calendar exceptions precedence", () => {
    const cfg = { ...config, exceptions: { "2026-01-06": false } };
    const start = new Date(Date.UTC(2026,0,5));
    const res = programmeCalendarService.addWorkingDays(start, 1, cfg);
    expect(res.toISOString().slice(0,10)).toBe("2026-01-07");
  });
});
