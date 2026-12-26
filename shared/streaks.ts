const DAY_MS = 24 * 60 * 60 * 1000;

const utcDay = (date: Date) => Math.floor(date.getTime() / DAY_MS);

/** The streak after an interaction at `now`. Days are counted in UTC. */
export function nextStreak(streak: number, last: Date | null, now: Date): number {
  if (!last || streak <= 0) return 1;
  const days = utcDay(now) - utcDay(last);
  if (days <= 0) return streak;
  return days === 1 ? streak + 1 : 1;
}

/** The streak to display: zero once a whole day has been missed. */
export function visibleStreak(streak: number, last: Date | null, now: Date): number {
  if (!last) return 0;
  return utcDay(now) - utcDay(last) <= 1 ? streak : 0;
}
