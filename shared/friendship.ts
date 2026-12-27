/** Friendships grow through what two people do together. */
export const FRIENDSHIP_POINTS = { message: 1, care: 2, streak: 5, memory: 10, game: 15 } as const;

/** So that nobody can fill the score with a hundred quick messages. */
export const POINTS_PER_DAY = 60;

export const FRIENDSHIP_LEVELS = [
  { name: "New Stars", points: 0 },
  { name: "Good Friends", points: 60 },
  { name: "Close Friends", points: 200 },
  { name: "Best Friends", points: 500 },
  { name: "Soulmates", points: 1200 },
] as const;

export function friendshipLevel(points: number) {
  const index = FRIENDSHIP_LEVELS.reduce((found, { points: from }, i) => (points >= from ? i : found), 0);
  const next = FRIENDSHIP_LEVELS[index + 1];
  const from = FRIENDSHIP_LEVELS[index].points;
  return {
    name: FRIENDSHIP_LEVELS[index].name,
    level: index + 1,
    next: next ?? null,
    /** How far it is to the next level, from 0 to 100. */
    progress: next ? Math.floor(((points - from) / (next.points - from)) * 100) : 100,
  };
}

/** How many of `points` still count today. */
export const pointsLeftToday = (earnedToday: number, points: number) =>
  Math.max(0, Math.min(points, POINTS_PER_DAY - earnedToday));
