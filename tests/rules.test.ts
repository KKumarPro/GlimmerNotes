import assert from "node:assert/strict";
import { test } from "node:test";
import { GAMES, GAME_TYPES, type DoodleView, type FlipView, type GameType, type KnowMeView, type RoundsView, type SecretWordView, type TicTacToeView, type TwinsView } from "@shared/games";
import { passwordProblem } from "@shared/passwords";
import { friendshipLevel, pointsLeftToday } from "@shared/friendship";
import type { Game, Pet } from "@shared/schema";
import { addDays, dayOf, nextStreak, visibleStreak } from "@shared/streaks";
import { InvalidMove, applyMove, canPlay, firstTurn, initialState, viewGame } from "../server/games";
import { petStage } from "@shared/pets";
import { PetNotReady, agePet, careFor, hatchEgg, newEgg, petFacts, viewPet, warmEgg } from "../server/pets";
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

test("a day follows the person's own clock", () => {
  // 11 pm and 1 am in India are two days, though both are the same day in UTC.
  const [evening, night] = [new Date("2026-01-05T17:30:00Z"), new Date("2026-01-05T19:30:00Z")];
  assert.equal(nextStreak(3, evening, night), 3);
  assert.equal(nextStreak(3, evening, night, "Asia/Kolkata"), 4);
  assert.equal(dayOf(night, "Asia/Kolkata"), "2026-01-06");
  assert.equal(addDays("2026-02-28", 1), "2026-03-01");
});

test("friendships level up, and points per day are limited", () => {
  assert.deepEqual([0, 59, 60, 500, 5000].map((p) => friendshipLevel(p).name), ["New Stars", "New Stars", "Good Friends", "Best Friends", "Soulmates"]);
  assert.equal(friendshipLevel(130).progress, 50);
  assert.equal(friendshipLevel(5000).next, null);
  assert.deepEqual([pointsLeftToday(0, 15), pointsLeftToday(55, 15), pointsLeftToday(60, 1)], [15, 5, 0]);
});

function newGame(gameType: GameType): Game {
  return {
    id: "g", gameType, player1Id: "a", player2Id: "b", status: "active", winnerId: null,
    currentTurn: firstTurn(gameType, "a"), createdAt: new Date(),
    gameState: initialState(gameType, "a", "b"),
  };
}
const move = (game: Game, player: string, value: unknown): Game => ({ ...game, ...applyMove(game, player, value) });
const opponent = (id: string) => ({ id, username: id, displayName: null, avatar: null });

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

test("starfall four: stars drop down and four in a row win", () => {
  let game = newGame("starfall-four");
  for (const [player, column] of [["a", 0], ["b", 1], ["a", 1], ["b", 2], ["a", 2], ["b", 3], ["a", 2], ["b", 3], ["a", 3], ["b", 6], ["a", 3]] as const) {
    game = move(game, player, column);
  }
  assert.equal(game.winnerId, "a");
  let full = newGame("starfall-four");
  for (let i = 0; i < 6; i++) full = move(full, i % 2 ? "b" : "a", 5);
  assert.throws(() => move(full, "a", 5), /full/);
});

test("constellation boxes: closing a box gives another turn", () => {
  let game = newGame("constellation-boxes");
  // The four lines around the first box.
  for (const [player, line] of [["a", 0], ["b", 4], ["a", 20]] as const) game = move(game, player, line);
  game = move(game, "b", 21);
  assert.equal(game.currentTurn, "b");
  assert.equal((viewGame(game, "b", opponent("a")).state as any).myScore, 1);
});

test("twin stars: hidden cards stay hidden, a pair gives another turn", () => {
  let game = newGame("twin-stars");
  const { deck } = game.gameState as any;
  assert.ok((viewGame(game, "a", opponent("b")).state as TwinsView).cards.every((card) => card.face === null));
  const twin = deck.lastIndexOf(deck[0]);
  game = move(move(game, "a", 0), "a", twin);
  assert.equal(game.currentTurn, "a");
  assert.throws(() => move(game, "a", 0), InvalidMove);
});

test("nova flip: discs turn over, and only moves that trap some are allowed", () => {
  const game = newGame("nova-flip");
  const before = viewGame(game, "a", opponent("b")).state as FlipView;
  assert.equal(before.allowed.length, 4);
  assert.throws(() => move(game, "a", 0), InvalidMove);
  const after = viewGame(move(game, "a", before.allowed[0]), "a", opponent("b")).state as FlipView;
  assert.deepEqual([after.myScore, after.opponentScore], [4, 1]);
});

test("secret word: hidden until guessed, and fewer mistakes win", () => {
  let game = newGame("secret-word");
  assert.throws(() => move(game, "a", { word: "no1", hint: "x" }), InvalidMove);
  game = move(game, "a", { word: "Moon", hint: "Shines at night" });
  assert.equal(canPlay(game, "a"), false);
  game = move(game, "b", { word: "cat", hint: "Purrs" });
  const seen = viewGame(game, "b", opponent("a"));
  assert.ok(!JSON.stringify(seen).includes("MOON"));
  assert.deepEqual((seen.state as SecretWordView).mine!.letters, [null, null, null, null]);
  for (const letter of "CAT") game = move(game, "a", { letter });
  assert.equal(game.status, "active");
  for (const letter of "XMON") game = move(game, "b", { letter });
  assert.equal(game.winnerId, "a");
});

test("how well do you know me: the better guesser wins, answers stay secret", () => {
  let game = newGame("know-me");
  for (let i = 0; i < 6; i++) {
    game = move(game, "a", { mine: 1, guess: 2 });
    assert.equal((viewGame(game, "b", opponent("a")).state as KnowMeView).opponentHasPlayed, true);
    assert.ok(!JSON.stringify(viewGame(game, "b", opponent("a"))).includes("answers"));
    game = move(game, "b", { mine: 2, guess: 0 });
  }
  assert.equal(game.winnerId, "a");
  assert.throws(() => move(newGame("know-me"), "a", { mine: 1 }), InvalidMove);
});

test("mind meld and this or that count matches, and nobody loses", () => {
  let meld = newGame("mind-meld");
  for (let i = 0; i < 6; i++) meld = move(move(meld, "a", "The Moons!"), "b", i ? "moon" : "sun");
  const view = viewGame(meld, "a", opponent("b"));
  assert.equal(view.result, "together");
  assert.equal((view.state as any).matches, 5);
  let choice = newGame("this-or-that");
  for (let i = 0; i < 10; i++) choice = move(move(choice, "b", 1), "a", i % 2);
  assert.equal((viewGame(choice, "b", opponent("a")).state as any).matches, 5);
});

test("truth or dare: ten turns, one after the other", () => {
  let game = newGame("truth-or-dare");
  for (let i = 0; i < 10; i++) {
    const player = i % 2 ? "b" : "a";
    game = move(game, player, { kind: i % 3 ? "truth" : "dare" });
    assert.throws(() => move(game, player === "a" ? "b" : "a", { answer: "x" }), /turn/);
    game = move(game, player, { answer: "Done!" });
  }
  assert.equal(viewGame(game, "a", opponent("b")).result, "together");
});

test("doodle guess: the word stays secret, three tries, then roles swap", () => {
  let game = newGame("doodle-guess");
  const { words } = game.gameState as any;
  const drawing = [{ color: 1, width: 8, points: [0, 0, 500, 1000] }];
  assert.throws(() => move(game, "a", { drawing: [{ color: 1, width: 8, points: [0, 5000] }] }), InvalidMove);
  game = move(game, "a", { drawing });
  const guesser = viewGame(game, "b", opponent("a")).state as DoodleView;
  assert.deepEqual([guesser.role, guesser.word], ["guess", null]);
  assert.ok(!JSON.stringify(guesser).includes(words[0]));
  game = move(game, "b", { guess: words[0].toUpperCase() });
  assert.equal((viewGame(game, "b", opponent("a")).state as DoodleView).role, "draw");
  game = move(game, "b", { drawing });
  for (let i = 0; i < 3; i++) game = move(game, "a", { guess: "nope" });
  assert.equal((viewGame(game, "a", opponent("b")).state as DoodleView).solved, 1);
  assert.equal(game.currentTurn, "a");
});

test("every game can be played to its end with random moves", () => {
  const random = (n: number) => Math.floor(Math.random() * n);
  const attempts: Partial<Record<GameType, (state: any) => unknown>> = {
    "tic-tac-toe": () => random(9), "starfall-four": () => random(7), "constellation-boxes": () => random(40),
    "twin-stars": () => random(20), "nova-flip": () => random(64), "cosmic-cards": () => random(3), "this-or-that": () => random(2),
    "rock-paper-scissors": () => ["rock", "paper", "scissors"][random(3)], "mind-meld": () => "sun",
    "know-me": () => ({ mine: random(4), guess: random(4) }),
    "truth-or-dare": (s) => (s.current ? { answer: "ok" } : { kind: "dare" }),
    "doodle-guess": (s) => (s.drawing ? { guess: "sun" } : { drawing: [{ color: 0, width: 5, points: [1, 1] }] }),
    "secret-word": () => ({ word: "star", hint: "Up there", letter: String.fromCharCode(65 + random(26)) }),
  };
  assert.ok(GAME_TYPES.length >= 13);
  for (const type of GAME_TYPES) {
    let game = newGame(type);
    for (let i = 0; i < 20_000 && game.status === "active"; i++) {
      const player = ["a", "b"].find((id) => canPlay(game, id))!;
      assert.ok(player, `${type} waits for somebody`);
      try { game = move(game, player, attempts[type]!(game.gameState)); } catch (error) { assert.ok(error instanceof InvalidMove, String(error)); }
    }
    assert.equal(game.status, "finished", type);
    const results = ["a", "b"].map((id) => viewGame(game, id, opponent(id === "a" ? "b" : "a")).result);
    if (GAMES[type].together) assert.deepEqual(results, ["together", "together"]);
    else assert.ok(["draw,draw", "won,lost", "lost,won"].includes(results.join()), results.join());
  }
});

const HOUR = 60 * 60_000;
const noon = new Date("2026-03-01T12:00:00Z");
const later = (hours: number) => new Date(noon.getTime() + hours * HOUR);
const newPet = (values: Partial<Pet> = {}): Pet => ({
  id: "p", userId: "a", coCarerId: null, name: "Nova", species: "Nuvari", level: 1, happiness: 60, energy: 60, bond: 30,
  health: 100, mood: "Happy", hatchesAt: null, lastWarmed: null, statsAt: noon, ownerCaredAt: null, partnerCaredAt: null,
  lastFed: null, lastPlayed: null, createdAt: noon, ...values,
});

test("a full bond levels the pet up", () => {
  const after = careFor(newPet({ bond: 96, energy: 15, happiness: 95 }), "play", "a", noon);
  assert.deepEqual([after.level, after.bond, after.energy, after.happiness], [2, 30, 5, 100]);
  assert.throws(() => careFor(newPet({ energy: 5 }), "play", "a", noon), /too tired/);
});

test("an egg hatches after four days, or three when it is kept warm", () => {
  const egg = newPet({ ...newEgg(noon) });
  assert.equal(egg.hatchesAt!.getTime(), later(96).getTime());
  assert.throws(() => careFor(egg, "feed", "a", noon), PetNotReady);
  assert.throws(() => hatchEgg(egg, "Nova", later(95)), PetNotReady);
  assert.throws(() => warmEgg({ ...egg, ...warmEgg(egg, noon) }, later(1)), /cosy/);
  let warm = egg;
  for (let hour = 0; hour < 72; hour += 8) warm = { ...warm, ...warmEgg(warm, later(hour)) };
  assert.equal(warm.hatchesAt!.getTime(), later(72).getTime());
  assert.equal(viewPet(warm, null, later(72)).egg!.ready, true);
  const pet = { ...warm, ...hatchEgg(warm, "Luna", later(72)) };
  assert.deepEqual([pet.name, pet.hatchesAt, pet.health], ["Luna", null, 100]);
});

test("a pet that nobody cares for gets poorly, but is never lost", () => {
  const day = agePet(newPet(), later(24));
  assert.deepEqual([day.happiness, day.energy, day.health], [36, 48, 100]);
  // Looking at it often changes nothing.
  let often = newPet();
  for (let hour = 1; hour <= 24; hour++) often = agePet(often, later(hour));
  assert.deepEqual([often.happiness, often.energy], [36, 48]);
  const forgotten = agePet(newPet(), later(24 * 30));
  assert.equal(forgotten.mood, "Poorly");
  assert.ok(forgotten.health >= 5);
  assert.equal(careFor(forgotten, "feed", "a", later(24 * 30)).bond, 30);
  assert.ok(careFor(newPet({ health: 90 }), "feed", "a", noon).health! > 90);
});

test("a shared pet grows faster when both look after it", () => {
  const pet = newPet({ coCarerId: "b" });
  const first = { ...pet, ...careFor(pet, "play", "a", noon) };
  assert.equal(first.bond, 35);
  assert.equal(careFor(first, "play", "b", later(1)).bond, 43);
  assert.equal(careFor(first, "play", "b", later(30)).bond, 40);
});

test("a pet grows at levels 3 and 6", () => {
  assert.deepEqual([1, 2, 3, 5, 6, 40].map(petStage), [0, 0, 1, 1, 2, 2]);
});

test("the assistant knows what a pet looks like now and next", () => {
  const pet = newPet({ level: 4, statsAt: new Date() });
  const facts = petFacts(pet);
  assert.deepEqual([facts.species, facts.form, facts.nextForm, facts.shared], ["Nuvari", "Bloom", "Radiant at level 6", false]);
  assert.equal(petFacts({ ...pet, level: 9 }).nextForm, "none, fully grown");
  assert.match(petFacts({ ...pet, ...newEgg() }).hatches!, /96 hours/);
});

test("weak passwords are refused, strong ones are not", () => {
  const weak = [
    "12345678", "password", "Password@123", "Qwerty!2026x", "Aaaa-Bbbb-12", "Abcd-River-7", "Shorty-7!", "nocapitals-77!",
    "NOSMALLS-77!", "NoNumbers-Here", "NoSymbols2Here", "4321-Bluebird!", "ILoveYou-2026",
  ];
  for (const password of weak) assert.ok(passwordProblem(password), password);
  for (const password of ["Blue-Teapot-58", "चाय-Teapot-Blue7", "x9!Kd#pQ2vLm"]) assert.equal(passwordProblem(password), null, password);
  assert.match(passwordProblem("Karan-Teapot-58", ["karan.k", "someone"])!, /name/);
  assert.equal(passwordProblem("Blue-Teapot-58", ["Al", "ed"]), null);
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
