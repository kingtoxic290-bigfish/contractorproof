import { describe, expect, it } from "vitest";
import { programmeSchedulingService } from "../src/services/programme/scheduling.service";
import { programmeAuthorizationPolicy } from "../src/services/programme/programme.authorization";
import type { ActivityInput, DependencyInput, CalendarConfig } from "../src/services/programme/scheduling.types";

const MON = 1, TUE = 2, WED = 3, THU = 4, FRI = 5;

const d = (y: number, m: number, day: number) => new Date(Date.UTC(y, m - 1, day));
const iso = (date: Date) => date.toISOString().slice(0, 10);

const projectCal: CalendarConfig = {
  timezone: "UTC",
  workingDays: [MON, TUE, WED, THU, FRI],
  holidays: [],
  exceptions: {},
};

const sched = (acts: ActivityInput[], deps: DependencyInput[] = [], config: CalendarConfig = projectCal, start = d(2026, 1, 5)) =>
  programmeSchedulingService.schedule(acts, deps, config, start);

const find = (res: any[], id: string) => res.find((r) => r.id === id)!;

describe("Phase 1B - scheduling engine", () => {
  describe("dependency types", () => {
    it("FS: successor starts the working day after predecessor finishes", () => {
      const res = sched([
        { id: "a1", durationDays: 2, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      // a1: Mon Jan5 - Tue Jan6 ; a2 starts Wed Jan7
      expect(iso(find(res, "a1").finish)).toBe("2026-01-06");
      expect(iso(find(res, "a2").start)).toBe("2026-01-07");
      expect(iso(find(res, "a2").finish)).toBe("2026-01-07");
    });

    it("SS: successor starts when predecessor starts", () => {
      const res = sched([
        { id: "a1", durationDays: 2, isMilestone: false },
        { id: "a2", durationDays: 3, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "SS", offsetWorkingDays: 0 }]);
      expect(iso(find(res, "a2").start)).toBe("2026-01-05");
      // a2: Jan5-Jan7 (Mon-Wed)
      expect(iso(find(res, "a2").finish)).toBe("2026-01-07");
    });

    it("FF: successor finishes when predecessor finishes", () => {
      const res = sched([
        { id: "a1", durationDays: 5, isMilestone: false },
        { id: "a2", durationDays: 2, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FF", offsetWorkingDays: 0 }]);
      // a1: Jan5-Jan9 ; a2 finishes Jan9, starts Jan8
      expect(iso(find(res, "a1").finish)).toBe("2026-01-09");
      expect(iso(find(res, "a2").finish)).toBe("2026-01-09");
      expect(iso(find(res, "a2").start)).toBe("2026-01-08");
    });

    it("SF: successor finishes when predecessor starts", () => {
      const res = sched([
        { id: "a1", durationDays: 3, isMilestone: false },
        { id: "a2", durationDays: 2, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "SF", offsetWorkingDays: 0 }]);
      // a1 starts Jan5 ; a2 finishes Jan5 (Jan4-Jan5, Jan4 Sun non-working so starts Fri Jan2)
      expect(iso(find(res, "a1").start)).toBe("2026-01-05");
      expect(iso(find(res, "a2").finish)).toBe("2026-01-05");
    });
  });

  describe("lag and lead", () => {
    it("FS positive lag delays successor by lag working days", () => {
      const res = sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", lag: 2, lead: 0 }]);
      // a1 finishes Mon Jan5 ; +2 working days lag -> start Mon Jan8 (Jan6,Jan7 lag, Jan8 start)
      expect(iso(find(res, "a2").start)).toBe("2026-01-08");
    });

    it("FS lead (negative offset) lets successor start at predecessor finish", () => {
      const res = sched([
        { id: "a1", durationDays: 3, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", lag: 0, lead: 1 }]);
      const a1 = find(res, "a1"); const a2 = find(res, "a2");
      // a1: Jan5-Jan7 ; offset -1 -> a2 starts on a1 finish Jan7
      expect(iso(a2.start)).toBe("2026-01-07");
      expect(a2.start <= a1.finish).toBe(true);
    });

    it("lag and lead together is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", lag: 1, lead: 1 }])).toThrow("CONFLICTING_OFFSET");
    });
  });

  describe("chains and parallel paths", () => {
    it("multiple FS chain accumulates duration", () => {
      const res = sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
        { id: "a3", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a2", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
      ]);
      expect(iso(find(res, "a1").start)).toBe("2026-01-05");
      expect(iso(find(res, "a2").start)).toBe("2026-01-06");
      expect(iso(find(res, "a3").start)).toBe("2026-01-07");
      expect(iso(find(res, "a3").finish)).toBe("2026-01-07");
    });

    it("parallel successor paths: convergence driven by longest path", () => {
      const res = sched([
        { id: "a1", durationDays: 5, isMilestone: false },
        { id: "a2", durationDays: 3, isMilestone: false },
        { id: "a3", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a2", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
      ]);
      // a1 Jan5-Jan9, a2 Jan5-Jan7 ; a3 starts after a1 (longest) -> Mon Jan12
      expect(iso(find(res, "a3").start)).toBe("2026-01-12");
      expect(iso(find(res, "a3").finish)).toBe("2026-01-12");
    });

    it("independent parallel paths keep separate floats", () => {
      const res = sched([
        { id: "p1", durationDays: 2, isMilestone: false },
        { id: "p2", durationDays: 5, isMilestone: false },
      ], []);
      // no successors: LF = project end = max EF = Jan9 (p2)
      const r1 = find(res, "p1"); const r2 = find(res, "p2");
      expect(iso(r1.finish)).toBe("2026-01-06");
      expect(iso(r2.finish)).toBe("2026-01-09");
      expect(r2.totalFloat).toBe(0);
      // p1 can slip to Jan9 (project end): LS = Jan8? dur2 LS = addWorkingDays(Jan9,-1)=Jan8 ; TF = wd(Jan5,Jan8)-1 = 4-1=3
      expect(r1.totalFloat).toBe(3);
    });
  });

  describe("calendar exceptions and holidays", () => {
    it("holiday is non-working and shifts duration", () => {
      const cal = { ...projectCal, holidays: ["2026-01-06"] };
      const res = sched([
        { id: "a1", durationDays: 2, isMilestone: false },
      ], [], cal);
      // Jan5 Mon, Jan6 holiday -> finish Tue moves to Wed Jan7
      expect(iso(find(res, "a1").finish)).toBe("2026-01-07");
    });

    it("exception overrides weekday (non-working Tuesday)", () => {
      const cal = { ...projectCal, exceptions: { "2026-01-06": false } };
      const res = sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }], cal);
      // a1 finishes Jan5 ; a2 FS start = next working day after Jan5 skipping Jan6 -> Jan7
      expect(iso(find(res, "a2").start)).toBe("2026-01-07");
    });

    it("exception can make a weekend day working", () => {
      const cal = { ...projectCal, exceptions: { "2026-01-10": true } }; // Saturday
      const res = sched([
        { id: "a1", durationDays: 5, isMilestone: false }, // Jan5-Jan9
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }], cal);
      // a1 finishes Fri Jan9 ; FS +1 working day -> Sat Jan10 is working via exception
      expect(iso(find(res, "a2").start)).toBe("2026-01-10");
    });
  });

  describe("activity-specific calendars", () => {
    const weekendCal: CalendarConfig = {
      timezone: "UTC",
      workingDays: [MON, TUE, WED, THU, FRI, 6], // Mon-Sat
      holidays: [],
      exceptions: {},
    };
    const tuesdayOffCal: CalendarConfig = {
      timezone: "UTC",
      workingDays: [MON, TUE, WED, THU, FRI],
      holidays: [],
      exceptions: { "2026-01-06": false },
    };

    it("activity uses a different calendar than the project calendar", () => {
      const config: any = { default: projectCal, calendars: { calWeekend: weekendCal } };
      const res = programmeSchedulingService.schedule([
        { id: "a1", durationDays: 2, isMilestone: false }, // project cal: Jan5-Jan6
        { id: "a2", durationDays: 1, isMilestone: false, calendarId: "calWeekend" },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }], config, d(2026, 1, 5));
      // a1 finishes Tue Jan6 ; a2 (weekend cal) FS start = next working day in weekend cal = Wed Jan7
      expect(iso(find(res, "a2").start)).toBe("2026-01-07");
    });

    it("duration is calculated on the activity's own calendar", () => {
      const config: any = { default: projectCal, calendars: { calOff: tuesdayOffCal } };
      const res = programmeSchedulingService.schedule([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 2, isMilestone: false, calendarId: "calOff" },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }], config, d(2026, 1, 5));
      // a1 finishes Mon Jan5 ; a2 FS start = next working day in tuesdayOffCal skipping Tue Jan6 -> Wed Jan7
      // dur 2 on tuesdayOffCal: Jan7, Jan8 -> finish Jan8
      expect(iso(find(res, "a2").start)).toBe("2026-01-07");
      expect(iso(find(res, "a2").finish)).toBe("2026-01-08");
    });

    it("float and criticality respect different calendars", () => {
      const config: any = { default: projectCal, calendars: { calWeekend: weekendCal } };
      const res = programmeSchedulingService.schedule([
        { id: "a1", durationDays: 5, isMilestone: false }, // project cal Jan5-Jan9
        { id: "a2", durationDays: 1, isMilestone: false, calendarId: "calWeekend" },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }], config, d(2026, 1, 5));
      // a2 starts Sat Jan10 (working in weekend cal), finishes Jan10 = project end -> critical
      expect(iso(find(res, "a2").start)).toBe("2026-01-10");
      expect(find(res, "a2").isCritical).toBe(true);
      // a1: LF pulled back to Fri Jan9 (project cal) = its EF -> TF = 0, critical (project end is Sat Jan10 driven by a2)
      expect(find(res, "a1").totalFloat).toBe(0);
      expect(find(res, "a1").isCritical).toBe(true);
    });
  });

  describe("WBS and summary tasks", () => {
    it("summary start/finish/duration roll up from descendants", () => {
      const res = sched([
        { id: "S", durationDays: 0, isMilestone: false, parentId: null },
        { id: "c1", durationDays: 5, isMilestone: false, parentId: "S" },
        { id: "c2", durationDays: 3, isMilestone: false, parentId: "S" },
      ], []);
      const S = find(res, "S");
      expect(S.isSummary).toBe(true);
      // c1 Jan5-Jan9, c2 Jan5-Jan7 -> S: Jan5-Jan9
      expect(iso(S.es)).toBe("2026-01-05");
      expect(iso(S.ef)).toBe("2026-01-09");
      expect(iso(S.start)).toBe("2026-01-05");
      expect(iso(S.finish)).toBe("2026-01-09");
      expect(S.durationDays).toBe(5); // working days Jan5..Jan9
      expect(find(res, "c1").isSummary).toBe(false);
      expect(find(res, "c2").isSummary).toBe(false);
    });

    it("nested summary rolls up from leaf descendants only", () => {
      const res = sched([
        { id: "S", durationDays: 0, isMilestone: false, parentId: null },
        { id: "M", durationDays: 0, isMilestone: false, parentId: "S" },
        { id: "L", durationDays: 5, isMilestone: false, parentId: "M" },
        { id: "c2", durationDays: 3, isMilestone: false, parentId: "S" },
      ], []);
      const S = find(res, "S"); const M = find(res, "M");
      expect(iso(S.es)).toBe("2026-01-05");
      expect(iso(S.ef)).toBe("2026-01-09");
      expect(S.durationDays).toBe(5);
      expect(iso(M.es)).toBe("2026-01-05");
      expect(iso(M.ef)).toBe("2026-01-09");
      expect(M.durationDays).toBe(5);
    });

    it("summary progress is duration-weighted over leaves, no double counting", () => {
      const res = sched([
        { id: "S", durationDays: 0, isMilestone: false, parentId: null },
        { id: "M", durationDays: 0, isMilestone: false, parentId: "S" },
        { id: "L", durationDays: 5, isMilestone: false, parentId: "M", progressPercent: 100 },
        { id: "c2", durationDays: 3, isMilestone: false, parentId: "S", progressPercent: 50 },
      ], []);
      const S = find(res, "S"); const M = find(res, "M");
      // M: only leaf L -> 100
      expect(M.summaryProgress).toBe(100);
      // S: leaves L(5d@100) + c2(3d@50) = (500+150)/8 = 81.25
      expect(S.summaryProgress).toBeCloseTo(81.25);
    });

    it("summary respects its own predecessor as a start floor", () => {
      const res = sched([
        { id: "p", durationDays: 2, isMilestone: false },
        { id: "S", durationDays: 0, isMilestone: false, parentId: null },
        { id: "c1", durationDays: 5, isMilestone: false, parentId: "S" },
      ], [
        { predecessorId: "p", successorId: "S", type: "FS", offsetWorkingDays: 0 },
      ]);
      // p: Jan5-Jan6 ; S dep floor = Jan7 ; child c1 starts Jan5 -> S ES = max(Jan7, Jan5)=Jan7
      const S = find(res, "S");
      expect(iso(S.es)).toBe("2026-01-07");
      expect(iso(S.ef)).toBe("2026-01-09"); // c1 Jan5-Jan9, S finish = max child finish = Jan9
    });

    it("circular parent-child hierarchy is rejected", () => {
      expect(() => sched([
        { id: "a", durationDays: 1, isMilestone: false, parentId: "b" },
        { id: "b", durationDays: 1, isMilestone: false, parentId: "a" },
      ], [])).toThrow("CIRCULAR_HIERARCHY");
    });

    it("self-parent is rejected", () => {
      expect(() => sched([
        { id: "a", durationDays: 1, isMilestone: false, parentId: "a" },
      ], [])).toThrow("CIRCULAR_HIERARCHY");
    });
  });

  describe("manual scheduling constraints", () => {
    it("MSO fixes start and finish regardless of dependencies", () => {
      const res = sched([
        { id: "p", durationDays: 10, isMilestone: false },
        { id: "m", durationDays: 2, isMilestone: false, constraintType: "MSO", constraintDate: d(2026, 1, 12) },
      ], [{ predecessorId: "p", successorId: "m", type: "FS", offsetWorkingDays: 0 }]);
      // p: Jan5-Jan16 ; m is MSO Jan12 -> start Jan12 (NOT pushed to after p)
      expect(iso(find(res, "m").start)).toBe("2026-01-12");
      expect(iso(find(res, "m").finish)).toBe("2026-01-13");
      expect(find(res, "m").totalFloat).toBe(0);
      expect(find(res, "m").isCritical).toBe(true);
    });

    it("MFO fixes finish; start derived by duration", () => {
      const res = sched([
        { id: "m", durationDays: 3, isMilestone: false, constraintType: "MFO", constraintDate: d(2026, 1, 16) },
      ], []);
      expect(iso(find(res, "m").finish)).toBe("2026-01-16");
      expect(iso(find(res, "m").start)).toBe("2026-01-14");
      expect(find(res, "m").totalFloat).toBe(0);
    });

    it("SNET floors the start", () => {
      const res = sched([
        { id: "a", durationDays: 2, isMilestone: false, constraintType: "SNET", constraintDate: d(2026, 1, 12) },
      ], []);
      expect(iso(find(res, "a").start)).toBe("2026-01-12");
      expect(iso(find(res, "a").finish)).toBe("2026-01-13");
    });

    it("SNLT does not pull an early start later; flags violation when network starts late", () => {
      const res = sched([
        { id: "a1", durationDays: 10, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false, constraintType: "SNLT", constraintDate: d(2026, 1, 7) },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      // a1 Jan5-Jan16 ; a2 network start Jan19 > SNLT Jan7 -> violation, start Jan19
      expect(iso(find(res, "a2").start)).toBe("2026-01-19");
      expect(find(res, "a2").constraintViolation).toBe("SNLT_VIOLATED");
    });

    it("FNET floors the finish", () => {
      const res = sched([
        { id: "a", durationDays: 2, isMilestone: false, constraintType: "FNET", constraintDate: d(2026, 1, 12) },
      ], []);
      // finish must be >= Jan12 -> start Jan9 (Jan9-Jan12, weekend in between)
      expect(iso(find(res, "a").start)).toBe("2026-01-09");
      expect(iso(find(res, "a").finish)).toBe("2026-01-12");
    });

    it("FLNT ceilings the finish and flags violation", () => {
      // set FLNT on a1 via separate call
      const res2 = sched([
        { id: "a1", durationDays: 3, isMilestone: false, constraintType: "FLNT", constraintDate: d(2026, 1, 6) },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      // a1 EF Jan7 > FLNT Jan6 -> violation
      expect(iso(find(res2, "a1").finish)).toBe("2026-01-07");
      expect(find(res2, "a1").constraintViolation).toBe("FLNT_VIOLATED");
      expect(find(res2, "a1").totalFloat).toBe(-1);
      expect(find(res2, "a1").isCritical).toBe(true);
    });

    it("ALAP schedules as late as possible without delaying project", () => {
      const res = sched([
        { id: "a1", durationDays: 5, isMilestone: false }, // drives project end Jan9
        { id: "a2", durationDays: 3, isMilestone: false, constraintType: "ALAP" },
      ], []);
      const a2 = find(res, "a2");
      // project end Jan9 ; a2 LS = Jan7, scheduled Jan7-Jan9 ; TF = wd(Jan5,Jan7)-1 = 2
      expect(iso(a2.start)).toBe("2026-01-07");
      expect(iso(a2.finish)).toBe("2026-01-09");
      expect(a2.totalFloat).toBe(2);
      expect(a2.isCritical).toBe(false);
    });

    it("ASAP is the default when no constraint is set", () => {
      const res = sched([
        { id: "a", durationDays: 2, isMilestone: false },
      ], []);
      expect(iso(find(res, "a").start)).toBe("2026-01-05");
      expect(find(res, "a").constraintType).toBeNull();
    });

    it("constraint type without date is rejected", () => {
      expect(() => sched([
        { id: "a", durationDays: 2, isMilestone: false, constraintType: "SNET" },
      ], [])).toThrow("CONSTRAINT_DATE_REQUIRED");
    });

    it("unknown constraint type is rejected", () => {
      expect(() => sched([
        { id: "a", durationDays: 2, isMilestone: false, constraintType: "FOO", constraintDate: d(2026, 1, 5) },
      ], [])).toThrow("INVALID_CONSTRAINT");
    });
  });

  describe("float and critical path", () => {
    it("total float on a simple chain is zero for all (single critical path)", () => {
      const res = sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
        { id: "a3", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a2", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
      ]);
      for (const id of ["a1", "a2", "a3"]) {
        expect(find(res, id).totalFloat).toBe(0);
        expect(find(res, id).isCritical).toBe(true);
      }
    });

    it("multiple critical paths are both flagged", () => {
      const res = sched([
        { id: "a1", durationDays: 5, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
        { id: "b1", durationDays: 5, isMilestone: false },
        { id: "b2", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "b1", successorId: "b2", type: "FS", offsetWorkingDays: 0 },
      ]);
      // both paths Jan5-Jan9 then Jan12 ; project end Jan12 ; a2 and b2 critical
      expect(iso(find(res, "a2").finish)).toBe("2026-01-12");
      expect(iso(find(res, "b2").finish)).toBe("2026-01-12");
      expect(find(res, "a2").isCritical).toBe(true);
      expect(find(res, "b2").isCritical).toBe(true);
      expect(iso(find(res, "a1").finish)).toBe("2026-01-09");
    });

    it("terminal activity with no successors: LF = project end; a lone activity drives project end so TF=0", () => {
      const res = sched([
        { id: "t", durationDays: 5, isMilestone: false },
      ], []);
      const t = find(res, "t");
      expect(iso(t.finish)).toBe("2026-01-09");
      expect(t.totalFloat).toBe(0);
      expect(t.freeFloat).toBe(0);
      expect(t.isCritical).toBe(true);
    });

    it("terminal activity in parallel with a longer path: TF > 0, not critical", () => {
      const res = sched([
        { id: "t", durationDays: 2, isMilestone: false },
        { id: "long", durationDays: 5, isMilestone: false },
      ], []);
      const t = find(res, "t");
      // project end driven by long = Jan9 ; t finishes Jan6, LS = Jan8 -> TF = wd(Jan5,Jan8)-1 = 3
      expect(iso(t.finish)).toBe("2026-01-06");
      expect(t.totalFloat).toBe(3);
      expect(t.isCritical).toBe(false);
      expect(find(res, "long").isCritical).toBe(true);
    });

    it("free float: activity can slip until successor's ES-bound latest finish", () => {
      const res = sched([
        { id: "a1", durationDays: 2, isMilestone: false },   // Jan5-Jan6
        { id: "b1", durationDays: 5, isMilestone: false },   // Jan5-Jan9 (parallel)
        { id: "a2", durationDays: 1, isMilestone: false, constraintType: "SNET", constraintDate: d(2026, 1, 15) },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", lag: 3, lead: 0 },
      ]);
      // a2 ES = max(FS from a1 = Jan12, SNET Jan15) = Jan15 ; project end Jan15
      // a1 LF = addWorkingDays(Jan15, -(3+1)=-4) = Jan9 ; LS=Jan8 ; TF=wd(Jan5,Jan8)-1=3
      // FF = wd(EF a1=Jan6, addWorkingDays(Jan15,-4)=Jan9)-1 = wd(Jan6,Jan9)-1 = 3
      const a1 = find(res, "a1");
      expect(iso(find(res, "a2").start)).toBe("2026-01-15");
      expect(find(res, "a2").isCritical).toBe(true);
      expect(a1.totalFloat).toBe(3);
      expect(a1.freeFloat).toBe(3);
      expect(a1.isCritical).toBe(false);
    });

    it("negative float from constraint conflict marks critical", () => {
      const res = sched([
        { id: "a1", durationDays: 3, isMilestone: false, constraintType: "FLNT", constraintDate: d(2026, 1, 6) },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      expect(find(res, "a1").totalFloat).toBe(-1);
      expect(find(res, "a1").isCritical).toBe(true);
    });
  });

  describe("validation", () => {
    it("self dependency is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a1", type: "FS", offsetWorkingDays: 0 }])).toThrow("SELF_DEPENDENCY");
    });

    it("circular dependency is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a2", successorId: "a1", type: "FS", offsetWorkingDays: 0 },
      ])).toThrow("CIRCULAR_DEPENDENCY");
    });

    it("invalid activity reference is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "missing", type: "FS", offsetWorkingDays: 0 }])).toThrow("INVALID_ACTIVITY_REFERENCE");
    });

    it("duplicate dependency is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: 1, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 },
      ])).toThrow("DUPLICATE_DEPENDENCY");
    });

    it("invalid duration is rejected", () => {
      expect(() => sched([
        { id: "a1", durationDays: -1, isMilestone: false },
      ], [])).toThrow("INVALID_DURATION");
    });

    it("invalid parent reference is rejected", () => {
      expect(() => sched([
        { id: "a", durationDays: 1, isMilestone: false, parentId: "ghost" },
      ], [])).toThrow("INVALID_PARENT_REFERENCE");
    });
  });

  describe("recalculation after changes", () => {
    it("changing duration reschedules dependents", () => {
      const first = sched([
        { id: "a1", durationDays: 2, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      expect(iso(find(first, "a2").start)).toBe("2026-01-07");

      const second = sched([
        { id: "a1", durationDays: 5, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
      ], [{ predecessorId: "a1", successorId: "a2", type: "FS", offsetWorkingDays: 0 }]);
      // a1 Jan5-Jan9 ; a2 starts Jan12
      expect(iso(find(second, "a2").start)).toBe("2026-01-12");
    });

    it("changing a dependency reschedules", () => {
      const acts = [
        { id: "a1", durationDays: 2, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
        { id: "a3", durationDays: 1, isMilestone: false },
      ];
      const first = sched(acts, [{ predecessorId: "a1", successorId: "a3", type: "FS", offsetWorkingDays: 0 }]);
      // a3 FS a1: a1 Jan5-Jan6 -> a3 Jan7
      expect(iso(find(first, "a3").start)).toBe("2026-01-07");

      // change a1 to dur5
      const third = sched([
        { id: "a1", durationDays: 5, isMilestone: false },
        { id: "a2", durationDays: 1, isMilestone: false },
        { id: "a3", durationDays: 1, isMilestone: false },
      ], [
        { predecessorId: "a2", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
        { predecessorId: "a1", successorId: "a3", type: "FS", offsetWorkingDays: 0 },
      ]);
      expect(iso(find(third, "a3").start)).toBe("2026-01-12");
    });
  });
});

describe("Phase 1B - authorization and baseline isolation", () => {
  it("approved programmes are immutable for direct edits", () => {
    expect(programmeAuthorizationPolicy.approvedImmutable({ programmeStatus: "APPROVED" })).toBe(true);
    expect(programmeAuthorizationPolicy.approvedImmutable({ programmeStatus: "DRAFT" })).toBe(false);
    expect(programmeAuthorizationPolicy.approvedImmutable({ programmeStatus: "SUBMITTED" })).toBe(false);
  });

  it("template isolation: contractor only sees own templates", () => {
    const owner = { role: "CONTRACTOR", contractorId: "c1", userId: "u1" };
    const other = { role: "CONTRACTOR", contractorId: "c2", userId: "u2" };
    expect(programmeAuthorizationPolicy.templateIsolated("c1", owner)).toBe(true);
    expect(programmeAuthorizationPolicy.templateIsolated("c1", other)).toBe(false);
    expect(programmeAuthorizationPolicy.templateIsolated("c1", { role: "ADMIN", userId: "u3" })).toBe(false);
  });

  it("client cannot edit activities", () => {
    const client = { role: "CLIENT", userId: "u1", contractorId: null };
    const ctx = { projectId: "p1", assignedContractorId: "c1", homeownerId: "u1", clientId: "u1", programmeStatus: "DRAFT" };
    expect(programmeAuthorizationPolicy.canEditActivities(client, ctx)).toBe(false);
  });
});
