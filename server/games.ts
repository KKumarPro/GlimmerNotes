import {
  RPS_CHOICES,
  type GameType,
  type GameView,
  type Mark,
  type PlayingCard,
  type RoundPlay,
  type RpsChoice,
} from "@shared/games";
import type { Game } from "@shared/schema";

/** A move the rules do not allow. The message is shown to the player. */
export class InvalidMove extends Error {}

interface TicTacToeState {
  board: (Mark | null)[];
}

interface RoundsState {
  round: number;
  scores: Record<string, number>;
  plays: Record<string, RoundPlay>;
  hands: Record<string, PlayingCard[]>;
  lastRound: { plays: Record<string, RoundPlay>; winnerId: string | null } | null;
}

export type GameState = TicTacToeState | RoundsState;
type GameUpdate = Pick<Game, "gameState" | "status" | "winnerId" | "currentTurn">;

const HAND_SIZE = 3;
const TARGET_SCORE = { "rock-paper-scissors": 3, "cosmic-cards": 5 } as const;
const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];
const BEATS: Record<RpsChoice, RpsChoice> = { rock: "scissors", paper: "rock", scissors: "paper" };

function drawCard(): PlayingCard {
  const suits = ["♠", "♥", "♦", "♣"] as const;
  return {
    suit: suits[Math.floor(Math.random() * suits.length)],
    value: 2 + Math.floor(Math.random() * 13),
  };
}

export function initialState(type: GameType, player1Id: string, player2Id: string): GameState {
  if (type === "tic-tac-toe") return { board: Array(9).fill(null) };
  const hand = () => (type === "cosmic-cards" ? Array.from({ length: HAND_SIZE }, drawCard) : []);
  return {
    round: 1,
    scores: { [player1Id]: 0, [player2Id]: 0 },
    plays: {},
    hands: { [player1Id]: hand(), [player2Id]: hand() },
    lastRound: null,
  };
}

function playTicTacToe(game: Game, playerId: string, opponentId: string, move: unknown): GameUpdate {
  if (game.currentTurn !== playerId) throw new InvalidMove("It's not your turn");
  const board = [...(game.gameState as TicTacToeState).board];
  const cell = Number(move);
  if (!Number.isInteger(cell) || cell < 0 || cell > 8) throw new InvalidMove("That's not a square");
  if (board[cell]) throw new InvalidMove("That square is taken");

  const mark: Mark = playerId === game.player1Id ? "X" : "O";
  board[cell] = mark;
  const won = LINES.some((line) => line.every((i) => board[i] === mark));
  const over = won || board.every(Boolean);
  return {
    gameState: { board },
    status: over ? "finished" : "active",
    winnerId: won ? playerId : null,
    currentTurn: over ? null : opponentId,
  };
}

function beats(a: RoundPlay, b: RoundPlay): boolean {
  if (typeof a === "string" && typeof b === "string") return BEATS[a] === b;
  return (a as PlayingCard).value > (b as PlayingCard).value;
}

function playRound(game: Game, playerId: string, opponentId: string, move: unknown): GameUpdate {
  const type = game.gameType as keyof typeof TARGET_SCORE;
  const state = structuredClone(game.gameState) as RoundsState;
  if (state.plays[playerId]) throw new InvalidMove("Waiting for your opponent to choose");

  if (type === "rock-paper-scissors") {
    if (!RPS_CHOICES.includes(move as RpsChoice)) throw new InvalidMove("Choose rock, paper or scissors");
    state.plays[playerId] = move as RpsChoice;
  } else {
    const index = Number(move);
    if (!Number.isInteger(index) || !state.hands[playerId][index]) {
      throw new InvalidMove("That card isn't in your hand");
    }
    state.plays[playerId] = state.hands[playerId][index];
    state.hands[playerId].splice(index, 1, drawCard());
  }

  let winnerId: string | null = null;
  const theirs = state.plays[opponentId];
  if (theirs) {
    const mine = state.plays[playerId];
    const roundWinner = beats(mine, theirs) ? playerId : beats(theirs, mine) ? opponentId : null;
    if (roundWinner) {
      state.scores[roundWinner] += 1;
      if (state.scores[roundWinner] >= TARGET_SCORE[type]) winnerId = roundWinner;
    }
    state.lastRound = { plays: state.plays, winnerId: roundWinner };
    state.plays = {};
    if (!winnerId) state.round += 1;
  }
  return {
    gameState: state,
    status: winnerId ? "finished" : "active",
    winnerId,
    currentTurn: null,
  };
}

export function applyMove(game: Game, playerId: string, move: unknown): GameUpdate {
  if (game.status !== "active") throw new InvalidMove("This game is over");
  const opponentId = game.player1Id === playerId ? game.player2Id : game.player1Id;
  return game.gameType === "tic-tac-toe"
    ? playTicTacToe(game, playerId, opponentId, move)
    : playRound(game, playerId, opponentId, move);
}

/** Hides what a player must not see: the opponent's hand and pending choice. */
export function viewGame(game: Game, viewerId: string, opponent: GameView["opponent"]): GameView {
  const result =
    game.status === "active" ? null
    : game.winnerId === viewerId ? "won"
    : game.winnerId ? "lost"
    : "draw";
  const base = {
    id: game.id,
    gameType: game.gameType as GameType,
    status: game.status as GameView["status"],
    result,
    opponent,
  } as const;

  if (game.gameType === "tic-tac-toe") {
    return {
      ...base,
      myTurn: game.status === "active" && game.currentTurn === viewerId,
      state: {
        type: "tic-tac-toe",
        board: (game.gameState as TicTacToeState).board,
        myMark: game.player1Id === viewerId ? "X" : "O",
      },
    };
  }

  const type = game.gameType as keyof typeof TARGET_SCORE;
  const state = game.gameState as RoundsState;
  const last = state.lastRound;
  return {
    ...base,
    myTurn: game.status === "active" && !state.plays[viewerId],
    state: {
      type,
      round: state.round,
      target: TARGET_SCORE[type],
      myScore: state.scores[viewerId],
      opponentScore: state.scores[opponent.id],
      hasPlayed: !!state.plays[viewerId],
      opponentHasPlayed: !!state.plays[opponent.id],
      hand: state.hands[viewerId],
      lastRound: last && {
        mine: last.plays[viewerId],
        theirs: last.plays[opponent.id],
        result: last.winnerId === viewerId ? "won" : last.winnerId ? "lost" : "draw",
      },
    },
  };
}
