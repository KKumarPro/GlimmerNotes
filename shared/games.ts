export const GAME_TYPES = [
  "know-me", "doodle-guess", "this-or-that", "mind-meld", "truth-or-dare", "secret-word",
  "starfall-four", "constellation-boxes", "twin-stars", "nova-flip",
  "tic-tac-toe", "rock-paper-scissors", "cosmic-cards",
] as const;
export type GameType = (typeof GAME_TYPES)[number];

interface GameInfo {
  label: string;
  icon: string;
  description: string;
  /** Played as a team, so nobody loses. */
  together?: boolean;
  /** Each player sees something the other must not, so on one device it is passed around. */
  secret?: boolean;
}

export const GAMES: Record<GameType, GameInfo> = {
  "know-me": { label: "How Well Do You Know Me?", icon: "💞", description: "Answer for yourself, guess for them", secret: true },
  "doodle-guess": { label: "Doodle Guess", icon: "🎨", description: "Draw it, and let them guess", together: true, secret: true },
  "this-or-that": { label: "This or That", icon: "💫", description: "Find out how alike you are", together: true, secret: true },
  "mind-meld": { label: "Mind Meld", icon: "🔮", description: "Think of the same word", together: true, secret: true },
  "truth-or-dare": { label: "Truth or Dare", icon: "🌶️", description: "Sweet questions and silly dares", together: true },
  "secret-word": { label: "Secret Word", icon: "🗝️", description: "Hide a word, guess theirs", secret: true },
  "starfall-four": { label: "Starfall Four", icon: "🌠", description: "Drop stars, four in a row wins" },
  "constellation-boxes": { label: "Constellation Boxes", icon: "✨", description: "Join the dots, close the boxes" },
  "twin-stars": { label: "Twin Stars", icon: "👯", description: "Find the matching pairs" },
  "nova-flip": { label: "Nova Flip", icon: "🌗", description: "Trap their discs and flip them" },
  "tic-tac-toe": { label: "Cosmic Tic-Tac-Toe", icon: "⭕", description: "Three in a row wins" },
  "rock-paper-scissors": { label: "Stellar Rock-Paper-Scissors", icon: "✂️", description: "First to three rounds", secret: true },
  "cosmic-cards": { label: "Cosmic Cards", icon: "🃏", description: "High card, first to five", secret: true },
};

export const RPS_CHOICES = ["rock", "paper", "scissors"] as const;
export type RpsChoice = (typeof RPS_CHOICES)[number];

export interface PlayingCard {
  suit: "♠" | "♥" | "♦" | "♣";
  value: number; // 2-14, where 11-14 are J, Q, K, A
}

export type Mark = "X" | "O";
export type Side = "me" | "them";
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

export interface FourView {
  type: "starfall-four";
  /** 6 rows of 7, from the top left. */
  board: (Side | null)[];
  last: number | null;
  line: number[];
}

export interface BoxesView {
  type: "constellation-boxes";
  /** First the 5 rows of 4 lines across, then the 4 rows of 5 lines down. */
  lines: (Side | null)[];
  boxes: (Side | null)[];
  myScore: number;
  opponentScore: number;
}

export interface TwinsView {
  type: "twin-stars";
  /** The picture, for cards that are face up. */
  cards: { face: string | null; owner: Side | null }[];
  myScore: number;
  opponentScore: number;
}

export interface FlipView {
  type: "nova-flip";
  /** 8 rows of 8. */
  board: (Side | null)[];
  /** Where I may play now. */
  allowed: number[];
  last: number | null;
  myScore: number;
  opponentScore: number;
}

/** One half of Secret Word: someone guessing a hidden word. */
export interface WordGuess {
  /** Letters that are still hidden are null. */
  letters: (string | null)[];
  hint: string;
  guessed: string[];
  misses: number;
  done: boolean;
}

export interface SecretWordView {
  type: "secret-word";
  lives: number;
  myWord: string | null;
  opponentReady: boolean;
  /** Me guessing their word, and them guessing mine. */
  mine: WordGuess | null;
  theirs: WordGuess | null;
  /** Their word, once the game is over. */
  answer: string | null;
}

export interface Question { text: string; options: string[] }

export interface KnowMeView {
  type: "know-me";
  round: number;
  rounds: number;
  question: Question | null;
  hasPlayed: boolean;
  opponentHasPlayed: boolean;
  myScore: number;
  opponentScore: number;
  last: { question: Question; mine: number; theirs: number; myGuess: number; theirGuess: number } | null;
}

export interface ThisOrThatView {
  type: "this-or-that";
  round: number;
  rounds: number;
  options: [string, string] | null;
  hasPlayed: boolean;
  opponentHasPlayed: boolean;
  matches: number;
  history: { options: [string, string]; mine: 0 | 1; theirs: 0 | 1 }[];
}

export interface MindMeldView {
  type: "mind-meld";
  round: number;
  rounds: number;
  prompt: string | null;
  hasPlayed: boolean;
  opponentHasPlayed: boolean;
  matches: number;
  history: { prompt: string; mine: string; theirs: string; match: boolean }[];
}

export interface TruthOrDareView {
  type: "truth-or-dare";
  turn: number;
  turns: number;
  /** What the player whose turn it is has to do. */
  current: { kind: "truth" | "dare"; prompt: string } | null;
  history: { by: Side; kind: "truth" | "dare"; prompt: string; answer: string }[];
}

/** x and y in turn, from 0 to 1000. */
export interface Stroke { color: number; width: number; points: number[] }

export interface DoodleView {
  type: "doodle-guess";
  round: number;
  rounds: number;
  role: "draw" | "guess" | "wait";
  /** Only for the one who draws. */
  word: string | null;
  letters: number[];
  drawing: Stroke[] | null;
  wrong: string[];
  tries: number;
  solved: number;
  last: { word: string; drawnBy: Side; drawing: Stroke[]; solved: boolean } | null;
}

export type GameStateView =
  | TicTacToeView | RoundsView | FourView | BoxesView | TwinsView | FlipView | SecretWordView
  | KnowMeView | ThisOrThatView | MindMeldView | TruthOrDareView | DoodleView;

/** What one player is allowed to see of a game. */
export interface GameView {
  id: string;
  gameType: GameType;
  status: "active" | "finished" | "abandoned";
  myTurn: boolean;
  /** Whether the game waits for the other player. In some games it can wait for both. */
  theirTurn: boolean;
  /** "together" is for games that are played as a team. */
  result: "won" | "lost" | "draw" | "together" | null;
  opponent: { id: string; username: string; displayName: string | null; avatar: string | null };
  state: GameStateView;
}
