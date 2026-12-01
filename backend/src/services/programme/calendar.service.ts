function tzParts(date: Date, tz: string) {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  });
  const parts = fmt.formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { y: get("year"), m: get("month"), d: get("day"), weekday: get("weekday") };
}

const WEEKDAY_INDEX: Record<string, number> = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
};

export const programmeCalendarService = {
  localDateKey(date: Date, tz: string): string {
    const p = tzParts(date, tz);
    return `${p.y}-${p.m}-${p.d}`;
  },

  localDayOfWeek(date: Date, tz: string): number {
    return WEEKDAY_INDEX[tzParts(date, tz).weekday] ?? 0;
  },

  isWorkingDay(date: Date, config: { timezone: string; workingDays: number[]; holidays: string[]; exceptions: Record<string, boolean> }): boolean {
    const key = this.localDateKey(date, config.timezone);
    if (Object.prototype.hasOwnProperty.call(config.exceptions, key)) {
      return config.exceptions[key];
    }
    if (config.holidays.includes(key)) return false;
    const dow = this.localDayOfWeek(date, config.timezone);
    return config.workingDays.includes(dow);
  },

  _config: null as any,
  addWorkingDays(date: Date, days: number, config?: any): Date {
    if (!config) config = this._config;
    const result = new Date(date.getTime());
    if (days === 0) return result;
    const step = days > 0 ? 1 : -1;
    let remaining = Math.abs(days);
    while (remaining > 0) {
      result.setUTCDate(result.getUTCDate() + step);
      if (this.isWorkingDay(result, config)) remaining--;
    }
    return result;
  },

  countWorkingDays(start: Date, finish: Date, config: { timezone: string; workingDays: number[]; holidays: string[]; exceptions: Record<string, boolean> }): number {
    let count = 0;
    const cur = new Date(start.getTime());
    while (cur.getTime() <= finish.getTime()) {
      if (this.isWorkingDay(cur, config)) count++;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return count;
  },
};
