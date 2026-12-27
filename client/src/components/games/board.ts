import type { GameStateView } from "@shared/games";

export interface BoardProps<State = GameStateView> {
  state: State;
  /** What to call the two players. On one's own screen, "me" is "You". */
  names: { me: string; them: string };
  canPlay: boolean;
  onMove: (move: unknown) => void;
}

export const tile = "game-tile flex items-center justify-center disabled:cursor-default";
