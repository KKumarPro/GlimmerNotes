import assert from "node:assert/strict";
import { test } from "node:test";
import type { TicTacToeView, RoundsView } from "@shared/games";
import type { Game, Pet } from "@shared/schema";
import { nextStreak, visibleStreak } from "@shared/streaks";
import { InvalidMove, applyMove, initialState, viewGame } from "../server/games";
import { petStage } from "@shared/pets";
import { careFor, petFacts } from "../server/pets";
import { hashPassword, verifyPassword } from "../server/passwords";

const day = (d: number, hour = 12) => new Date(Date.UTC(2026, 0, d, hour));

test("streaks count consecutive calendar days", () => {
  assert.equal(nextStreak(0, day(1), day(1)), 1);
  assert.equal(nextStreak(3, day(1, 1), day(1, 23)), 3);
  assert.equal(nextStreak(3, day(1, 23), day(2, 1)), 4);
  assert.equal(nextStreak(3, day(1), day(3)), 1);
  assert.equal(visibleStreak(3, day(1), day(2)), 3);
  assert.equal(visibleStreak(3, day(1), day(3)), 0);
});

function newGame(gameType: "tic-tac-toe" | "rock-paper-scissors" | "cosmic-cards"): Game {
  return {
    id: "g", gameType, player1Id: "a", player2Id: "b", status: "active", winnerId: null,
    currentTurn: gameType === "tic-tac-toe" ? "a" : null, createdAt: new Date(),
    gameState: initialState(gameType, "a", "b"),
  };
}
const move = (game: Game, player: string, value: unknown): Game => ({ ...game, ...applyMove(game, player, value) });
const opponent = (id: string) => ({ id, username: id, displayName: null });

test("tic-tac-toe enforces turns and finds the winner", () => {
  let game = newGame("tic-tac-toe");
  assert.throws(() => move(game, "b", 0), InvalidMove);
  game = move(game, "a", 0);
  assert.throws(() => move(game, "b", 0), InvalidMove);
  assert.throws(() => move(game, "b", 9), InvalidMove);
  for (const [player, cell] of [["b", 3], ["a", 1], ["b", 4], ["a", 2]] as const) game = move(game, player, cell);
  assert.equal(game.status, "finished");
  assert.equal(viewGame(game, "a", opponent("b")).result, "won");
  assert.equal(viewGame(game, "b", opponent("a")).result, "lost");
  assert.equal((viewGame(game, "b", opponent("a")).state as TicTacToeView).myMark, "O");
  assert.throws(() => move(game, "b", 5), InvalidMove);
});

test("tic-tac-toe ends in a draw on a full board", () => {
  let game = newGame("tic-tac-toe");
  [0, 1, 2, 4, 3, 5, 7, 6, 8].forEach((cell, i) => { game = move(game, i % 2 ? "b" : "a", cell); });
  assert.equal(game.status, "finished");
  assert.equal(viewGame(game, "a", opponent("b")).result, "draw");
});

test("rock-paper-scissors hides a choice until both have played", () => {
  let game = move(newGame("rock-paper-scissors"), "a", "rock");
  const seen = viewGame(game, "b", opponent("a"));
  assert.equal((seen.state as RoundsView).opponentHasPlayed, true);
  assert.ok(!JSON.stringify(seen).includes('"rock"'));
  assert.throws(() => move(game, "a", "paper"), InvalidMove);
  game = move(game, "b", "scissors");
  assert.equal((viewGame(game, "a", opponent("b")).state as RoundsView).myScore, 1);
  for (let i = 0; i < 2; i++) game = move(move(game, "a", "rock"), "b", "scissors");
  assert.equal(game.winnerId, "a");
});

test("cosmic cards never reveals the opponent's hand", () => {
  const game = newGame("cosmic-cards");
  const view = viewGame(game, "a", opponent("b")).state as RoundsView;
  const hands = (game.gameState as any).hands;
  assert.deepEqual(view.hand, hands.a);
  assert.ok(!("hands" in view));
  assert.throws(() => move(game, "a", 3), InvalidMove);
  let played = game;
  for (let i = 0; i < 200 && played.status === "active"; i++) played = move(move(played, "a", 0), "b", 0);
  assert.equal(played.status, "finished");
});

test("a full bond levels the pet up", () => {
  const pet = { level: 1, bond: 96, energy: 5, happiness: 95 } as Pet;
  const after = careFor(pet, "play");
  assert.equal(after.level, 2);
  assert.equal(after.bond, 30);
  assert.equal(after.energy, 0);
  assert.equal(after.happiness, 100);
});

test("a pet grows at levels 3 and 6", () => {
  assert.deepEqual([1, 2, 3, 5, 6, 40].map(petStage), [0, 0, 1, 1, 2, 2]);
});

test("the assistant knows what a pet looks like now and next", () => {
  const pet = { id: "p", name: "Nova", species: "Nuvari", level: 4, coCarerId: null } as Pet;
  const facts = petFacts(pet);
  assert.deepEqual([facts.species, facts.form, facts.nextForm, facts.shared], ["Nuvari", "Bloom", "Radiant at level 6", false]);
  assert.equal(petFacts({ ...pet, level: 9 }).nextForm, "none, fully grown");
});

test("passwords: Argon2id, plus the old scrypt format", async () => {
  const stored = await hashPassword("correct horse");
  assert.match(stored, /^\$argon2id\$/);
  assert.equal(await verifyPassword("correct horse", stored), true);
  assert.equal(await verifyPassword("wrong", stored), false);

  const { scryptSync } = await import("node:crypto");
  const legacy = `${scryptSync("old one", "salt", 64).toString("hex")}.salt`;
  assert.equal(await verifyPassword("old one", legacy), true);
  assert.equal(await verifyPassword("wrong", legacy), false);
});
