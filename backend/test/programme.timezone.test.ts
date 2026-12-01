import { describe, it, expect } from "vitest";
import { programmeCalendarService } from "../src/services/programme/calendar.service";

describe("timezone calendar", () => {
  const config = (tz: string) => ({ timezone: tz, workingDays: [1,2,3,4,5], holidays: [], exceptions: {} });
  it("Dar es Salaam working day", () => {
    const d = new Date("2026-02-02T20:00:00Z"); // 23:00 EAT next day? 
    expect(programmeCalendarService.isWorkingDay(d, config("Africa/Dar_es_Salaam"))).toBe(true);
  });
  it("DST transition not shift date", () => {
    const c = config("America/New_York");
    const before = new Date("2026-03-07T12:00:00Z");
    const after = programmeCalendarService.addWorkingDays(before, 1, c);
    expect(after.toISOString().slice(0,10)).not.toBe(before.toISOString().slice(0,10));
  });
  it("leap day", () => {
    const c = config("UTC");
    const d = new Date("2024-02-29T12:00:00Z");
    expect(programmeCalendarService.isWorkingDay(d, c)).toBe(true);
  });
  it("exception precedence", () => {
    const c = { timezone: "UTC", workingDays: [1,2,3,4,5], holidays: [], exceptions: { "2026-01-05": false } };
    const d = new Date("2026-01-05T12:00:00Z");
    expect(programmeCalendarService.isWorkingDay(d, c)).toBe(false);
  });
});
