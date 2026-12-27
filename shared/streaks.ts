const DAY_MS = 24 * 60 * 60 * 1000;

const formats = new Map<string, Intl.DateTimeFormat>();

export function isTimezone(name: string): boolean {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: name });
    return true;
  } catch {
    return false;
  }
}

/** The calendar day at that moment in that time zone, such as "2026-12-27". */
export function dayOf(date: Date, timezone = "UTC"): string {
  let format = formats.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    });
    formats.set(timezone, format);
  }
  return format.format(date);
}

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / DAY_MS;

export const addDays = (day: string, days: number) =>
  new Date((dayNumber(day) + days) * DAY_MS).toISOString().slice(0, 10);

/** How many calendar days lie between two moments. */
export const daysBetween = (from: Date, to: Date, timezone = "UTC") =>
  dayNumber(dayOf(to, timezone)) - dayNumber(dayOf(from, timezone));

/** The streak after something happened at `now`. A missed day starts it again. */
export function nextStreak(streak: number, last: Date | null, now: Date, timezone = "UTC"): number {
  if (!last || streak <= 0) return 1;
  const days = daysBetween(last, now, timezone);
  if (days <= 0) return streak;
  return days === 1 ? streak + 1 : 1;
}

/** The streak to display: zero once a whole day has been missed. */
export function visibleStreak(streak: number, last: Date | null, now: Date, timezone = "UTC"): number {
  if (!last) return 0;
  return daysBetween(last, now, timezone) <= 1 ? streak : 0;
}
