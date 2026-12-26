export const GAME_TYPES = ["tic-tac-toe", "rock-paper-scissors", "cosmic-cards"] as const;
export type GameType = (typeof GAME_TYPES)[number];

export const GAME_LABELS: Record<GameType, string> = {
  "tic-tac-toe": "Cosmic Tic-Tac-Toe",
  "rock-paper-scissors": "Stellar Rock-Paper-Scissors",
  "cosmic-cards": "Cosmic Cards",
};

export const RPS_CHOICES = ["rock", "paper", "scissors"] as const;
export type RpsChoice = (typeof RPS_CHOICES)[number];

export interface PlayingCard {
  suit: "♠" | "♥" | "♦" | "♣";
  value: number; // 2-14, where 11-14 are J, Q, K, A
}

export type Mark = "X" | "O";
export type RoundPlay = RpsChoice | PlayingCard;

export interface TicTacToeView {
  type: "tic-tac-toe";
  board: (Mark | null)[];
  myMark: Mark;
}

/** Both players choose in secret, then the round is revealed. */
export interface RoundsView {
  type: "rock-paper-scissors" | "cosmic-cards";
  round: number;
  target: number;
  myScore: number;
  opponentScore: number;
  hasPlayed: boolean;
  opponentHasPlayed: boolean;
  hand: PlayingCard[];
  lastRound: { mine: RoundPlay; theirs: RoundPlay; result: "won" | "lost" | "draw" } | null;
}

/** What one player is allowed to see of a game. */
export interface GameView {
  id: string;
  gameType: GameType;
  status: "active" | "finished" | "abandoned";
  myTurn: boolean;
  result: "won" | "lost" | "draw" | null;
  opponent: { id: string; username: string; displayName: string | null };
  state: TicTacToeView | RoundsView;
}
