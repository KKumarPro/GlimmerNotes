import type { GameStateView, Side } from "../games";

/** A move the rules do not allow. The message is shown to the player. */
export class InvalidMove extends Error {}

export interface Players {
  me: string;
  other: string;
  /** Who started the game. */
  first: string;
}

export interface Step<State> {
  state: State;
  over?: boolean;
  /** Empty for a draw, and for games that are played together. */
  winner?: string | null;
  /** Whose turn is next. Without it, the turn passes to the other player. */
  next?: string;
}

/** The rules of one game. They never change the state they are given. */
export interface Rules<State, View extends GameStateView = GameStateView> {
  start(first: string, second: string): State;
  play(state: State, players: Players, move: unknown): Step<State>;
  /** What `me` may see. */
  view(state: State, players: Players, over: boolean): View;
  /** For games without turns: whether the player still has something to do. */
  waitsFor?(state: State, player: string): boolean;
}

export const side = (id: string | null, me: string): Side | null =>
  id === null ? null : id === me ? "me" : "them";

export const cell = (move: unknown, count: number, message: string): number => {
  const index = typeof move === "number" || typeof move === "string" ? Number(move) : NaN;
  if (!Number.isInteger(index) || index < 0 || index >= count) throw new InvalidMove(message);
  return index;
};

export const textOf = (value: unknown, max: number, message: string): string => {
  const text = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
  if (!text || text.length > max) throw new InvalidMove(message);
  return text;
};

export const field = (move: unknown, name: string): unknown =>
  typeof move === "object" && move !== null ? (move as Record<string, unknown>)[name] : undefined;

export function shuffled<T>(items: readonly T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export const pick = <T>(items: readonly T[], count: number) => shuffled(items).slice(0, count);

/** The better score wins. */
export const byScore = (mine: number, theirs: number, { me, other }: Players) =>
  mine === theirs ? null : mine > theirs ? me : other;
