import { GAMES, type GameType, type GameView } from "../games";
import type { Game } from "../schema";
import { InvalidMove, type Players, type Rules } from "./base";
import { constellationBoxes, novaFlip, starfallFour, ticTacToe, twinStars } from "./boards";
import { cosmicCards, knowMe, mindMeld, rockPaperScissors, secretWord, thisOrThat } from "./secrets";
import { doodleGuess, truthOrDare } from "./turns";

export { InvalidMove } from "./base";

const RULES: Record<GameType, Rules<any>> = {
  "know-me": knowMe,
  "doodle-guess": doodleGuess,
  "this-or-that": thisOrThat,
  "mind-meld": mindMeld,
  "truth-or-dare": truthOrDare,
  "secret-word": secretWord,
  "starfall-four": starfallFour,
  "constellation-boxes": constellationBoxes,
  "twin-stars": twinStars,
  "nova-flip": novaFlip,
  "tic-tac-toe": ticTacToe,
  "rock-paper-scissors": rockPaperScissors,
  "cosmic-cards": cosmicCards,
};

export type PlayableGame = Pick<Game, "id" | "gameType" | "player1Id" | "player2Id" | "status" | "gameState" | "winnerId" | "currentTurn">;
type GameUpdate = Pick<Game, "gameState" | "status" | "winnerId" | "currentTurn">;

const playersOf = (game: PlayableGame, me: string): Players => ({
  me, other: game.player1Id === me ? game.player2Id : game.player1Id, first: game.player1Id,
});

export const initialState = (type: GameType, player1Id: string, player2Id: string): any =>
  RULES[type].start(player1Id, player2Id);

/** Who starts, or null when both play at the same time. */
export const firstTurn = (type: GameType, player1Id: string) => (RULES[type].waitsFor ? null : player1Id);

export function applyMove(game: PlayableGame, playerId: string, move: unknown): GameUpdate {
  if (game.status !== "active") throw new InvalidMove("This game is over");
  const rules = RULES[game.gameType as GameType];
  const hasTurns = !rules.waitsFor;
  if (hasTurns && game.currentTurn !== playerId) throw new InvalidMove("It's not your turn");
  const players = playersOf(game, playerId);
  const { state, over = false, winner = null, next = players.other } = rules.play(game.gameState, players, move);
  return {
    gameState: state,
    status: over ? "finished" : "active",
    winnerId: over ? winner : null,
    currentTurn: over || !hasTurns ? null : next,
  };
}

/** Whether the game waits for this player. */
export function canPlay(game: PlayableGame, playerId: string): boolean {
  if (game.status !== "active") return false;
  const { waitsFor } = RULES[game.gameType as GameType];
  return waitsFor ? waitsFor(game.gameState, playerId) : game.currentTurn === playerId;
}

/** Hides what a player must not see, such as the other one's cards and secret choices. */
export function viewGame(game: PlayableGame, viewerId: string, opponent: GameView["opponent"]): GameView {
  const gameType = game.gameType as GameType;
  const over = game.status !== "active";
  return {
    id: game.id,
    gameType,
    status: game.status as GameView["status"],
    myTurn: canPlay(game, viewerId),
    theirTurn: canPlay(game, opponent.id),
    result:
      !over ? null
      : game.winnerId ? (game.winnerId === viewerId ? "won" : "lost")
      : GAMES[gameType].together ? "together"
      : "draw",
    opponent,
    state: RULES[gameType].view(game.gameState, playersOf(game, viewerId), over),
  };
}
