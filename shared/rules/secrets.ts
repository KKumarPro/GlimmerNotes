import {
  RPS_CHOICES,
  type KnowMeView, type MindMeldView, type PlayingCard, type Question, type RoundPlay, type RoundsView,
  type RpsChoice, type SecretWordView, type ThisOrThatView, type WordGuess,
} from "../games";
import { byScore, cell, field, InvalidMove, pick, textOf, type Players, type Rules } from "./base";
import { KNOW_ME, MIND_MELD, THIS_OR_THAT } from "./prompts";

// Games in which both players choose at the same time, without seeing what the other chose.

const WAIT = "Waiting for the other one to choose";

// ---- Rock-paper-scissors and Cosmic Cards ----

interface RoundsState {
  round: number;
  scores: Record<string, number>;
  plays: Record<string, RoundPlay>;
  hands: Record<string, PlayingCard[]>;
  lastRound: { plays: Record<string, RoundPlay>; winnerId: string | null } | null;
}

const HAND_SIZE = 3;
const BEATS: Record<RpsChoice, RpsChoice> = { rock: "scissors", paper: "rock", scissors: "paper" };

function drawCard(): PlayingCard {
  const suits = ["♠", "♥", "♦", "♣"] as const;
  return { suit: suits[Math.floor(Math.random() * suits.length)], value: 2 + Math.floor(Math.random() * 13) };
}

function beats(a: RoundPlay, b: RoundPlay): boolean {
  if (typeof a === "string" && typeof b === "string") return BEATS[a] === b;
  return (a as PlayingCard).value > (b as PlayingCard).value;
}

const rounds = (type: RoundsView["type"], target: number): Rules<RoundsState, RoundsView> => ({
  start(first, second) {
    const hand = () => (type === "cosmic-cards" ? Array.from({ length: HAND_SIZE }, drawCard) : []);
    return {
      round: 1, scores: { [first]: 0, [second]: 0 }, plays: {},
      hands: { [first]: hand(), [second]: hand() }, lastRound: null,
    };
  },
  play(before, { me, other }, move) {
    const state = structuredClone(before);
    if (state.plays[me]) throw new InvalidMove(WAIT);
    if (type === "rock-paper-scissors") {
      if (!RPS_CHOICES.includes(move as RpsChoice)) throw new InvalidMove("Choose rock, paper or scissors");
      state.plays[me] = move as RpsChoice;
    } else {
      const index = cell(move, HAND_SIZE, "That card isn't in your hand");
      state.plays[me] = state.hands[me][index];
      state.hands[me].splice(index, 1, drawCard());
    }
    const theirs = state.plays[other];
    if (!theirs) return { state };

    const mine = state.plays[me];
    const winnerId = beats(mine, theirs) ? me : beats(theirs, mine) ? other : null;
    if (winnerId) state.scores[winnerId] += 1;
    const over = winnerId !== null && state.scores[winnerId] >= target;
    state.lastRound = { plays: state.plays, winnerId };
    state.plays = {};
    if (!over) state.round += 1;
    return { state, over, winner: over ? winnerId : null };
  },
  waitsFor: (state, id) => !state.plays[id],
  view(state, { me, other }) {
    const last = state.lastRound;
    return {
      type, round: state.round, target,
      myScore: state.scores[me], opponentScore: state.scores[other],
      hasPlayed: !!state.plays[me], opponentHasPlayed: !!state.plays[other],
      hand: state.hands[me],
      lastRound: last && {
        mine: last.plays[me], theirs: last.plays[other],
        result: last.winnerId === me ? "won" : last.winnerId ? "lost" : "draw",
      },
    };
  },
});

export const rockPaperScissors = rounds("rock-paper-scissors", 3);
export const cosmicCards = rounds("cosmic-cards", 5);

// ---- How Well Do You Know Me? ----

interface Answer { mine: number; guess: number }
interface KnowMeState { questions: Question[]; answers: Record<string, Answer[]> }

const answered = (state: { answers: Record<string, unknown[]> }) =>
  Math.min(...Object.values(state.answers).map((all) => all.length));

const rightGuesses = (state: KnowMeState, me: string, other: string) =>
  state.answers[me].slice(0, answered(state)).filter(({ guess }, i) => guess === state.answers[other][i].mine).length;

export const knowMe: Rules<KnowMeState, KnowMeView> = {
  start: (first, second) => ({ questions: pick(KNOW_ME, 6), answers: { [first]: [], [second]: [] } }),
  play(before, players, move) {
    const state = structuredClone(before);
    const { me, other } = players;
    const round = answered(state);
    if (state.answers[me].length > round) throw new InvalidMove(WAIT);
    const { options } = state.questions[round];
    state.answers[me].push({
      mine: cell(field(move, "mine"), options.length, "Choose your own answer"),
      guess: cell(field(move, "guess"), options.length, "Guess what they would say"),
    });
    const over = answered(state) === state.questions.length;
    return { state, over, winner: over ? byScore(rightGuesses(state, me, other), rightGuesses(state, other, me), players) : null };
  },
  waitsFor: (state, id) => state.answers[id].length === answered(state),
  view(state, { me, other }, over) {
    const round = answered(state);
    const last = round - 1;
    return {
      type: "know-me", round: Math.min(round + 1, state.questions.length), rounds: state.questions.length,
      question: over ? null : state.questions[round],
      hasPlayed: state.answers[me].length > round, opponentHasPlayed: state.answers[other].length > round,
      myScore: rightGuesses(state, me, other), opponentScore: rightGuesses(state, other, me),
      last: last < 0 ? null : {
        question: state.questions[last],
        mine: state.answers[me][last].mine, theirs: state.answers[other][last].mine,
        myGuess: state.answers[me][last].guess, theirGuess: state.answers[other][last].guess,
      },
    };
  },
};

// ---- This or That ----

interface ChoiceState { questions: [string, string][]; answers: Record<string, (0 | 1)[]> }

export const thisOrThat: Rules<ChoiceState, ThisOrThatView> = {
  start: (first, second) => ({ questions: pick(THIS_OR_THAT, 10), answers: { [first]: [], [second]: [] } }),
  play(before, { me }, move) {
    const state = structuredClone(before);
    if (state.answers[me].length > answered(state)) throw new InvalidMove(WAIT);
    state.answers[me].push(cell(move, 2, "Choose one of the two") as 0 | 1);
    return { state, over: answered(state) === state.questions.length };
  },
  waitsFor: (state, id) => state.answers[id].length === answered(state),
  view(state, { me, other }, over) {
    const round = answered(state);
    const history = state.questions.slice(0, round).map((options, i) => ({
      options, mine: state.answers[me][i], theirs: state.answers[other][i],
    }));
    return {
      type: "this-or-that", round: Math.min(round + 1, state.questions.length), rounds: state.questions.length,
      options: over ? null : state.questions[round],
      hasPlayed: state.answers[me].length > round, opponentHasPlayed: state.answers[other].length > round,
      matches: history.filter(({ mine, theirs }) => mine === theirs).length, history,
    };
  },
};

// ---- Mind Meld ----

interface MeldState { prompts: string[]; answers: Record<string, string[]> }

/** "The Pizzas!" and "pizza" are the same thought. */
const simplified = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N} ]/gu, "").replace(/^(the|a|an|my|our) /, "").trim().replace(/s$/, "");

export const mindMeld: Rules<MeldState, MindMeldView> = {
  start: (first, second) => ({ prompts: pick(MIND_MELD, 6), answers: { [first]: [], [second]: [] } }),
  play(before, { me }, move) {
    const state = structuredClone(before);
    if (state.answers[me].length > answered(state)) throw new InvalidMove(WAIT);
    state.answers[me].push(textOf(move, 40, "Write a short answer"));
    return { state, over: answered(state) === state.prompts.length };
  },
  waitsFor: (state, id) => state.answers[id].length === answered(state),
  view(state, { me, other }, over) {
    const round = answered(state);
    const history = state.prompts.slice(0, round).map((prompt, i) => {
      const [mine, theirs] = [state.answers[me][i], state.answers[other][i]];
      return { prompt, mine, theirs, match: simplified(mine) === simplified(theirs) };
    });
    return {
      type: "mind-meld", round: Math.min(round + 1, state.prompts.length), rounds: state.prompts.length,
      prompt: over ? null : state.prompts[round],
      hasPlayed: state.answers[me].length > round, opponentHasPlayed: state.answers[other].length > round,
      matches: history.filter(({ match }) => match).length, history,
    };
  },
};

// ---- Secret Word ----

const LIVES = 7;

interface SecretWordState {
  words: Record<string, { word: string; hint: string }>;
  /** The letters each player has tried on the other one's word. */
  guesses: Record<string, string[]>;
}

function guessing(state: SecretWordState, guesser: string, owner: string): WordGuess | null {
  const secret = state.words[owner];
  if (!secret) return null;
  const guessed = state.guesses[guesser];
  const letters = [...secret.word].map((letter) => (letter === " " || guessed.includes(letter) ? letter : null));
  const misses = guessed.filter((letter) => !secret.word.includes(letter)).length;
  return { letters, hint: secret.hint, guessed, misses, done: misses >= LIVES || letters.every((letter) => letter !== null) };
}

const progress = (state: SecretWordState, { me, other }: Players) =>
  [guessing(state, me, other), guessing(state, other, me)] as const;

export const secretWord: Rules<SecretWordState, SecretWordView> = {
  start: (first, second) => ({ words: {}, guesses: { [first]: [], [second]: [] } }),
  play(before, players, move) {
    const state = structuredClone(before);
    const { me, other } = players;
    if (!state.words[me]) {
      const word = textOf(field(move, "word"), 20, "Choose a word of 3 to 20 letters").toUpperCase();
      if (!/^[A-Z ]+$/.test(word) || word.replace(/ /g, "").length < 3) {
        throw new InvalidMove("Use only the letters A to Z, at least three of them");
      }
      const hint = textOf(field(move, "hint"), 80, "Add a short hint, so it can be guessed");
      state.words[me] = { word, hint };
      return { state };
    }
    const target = guessing(state, me, other);
    if (!target) throw new InvalidMove("Waiting for their word");
    if (target.done) throw new InvalidMove("You're done. Now it's up to them!");
    const letter = String(field(move, "letter") ?? "").toUpperCase();
    if (!/^[A-Z]$/.test(letter)) throw new InvalidMove("Choose a letter");
    if (target.guessed.includes(letter)) throw new InvalidMove("You've already tried that letter");
    state.guesses[me].push(letter);

    const [mine, theirs] = progress(state, players);
    const over = mine!.done && theirs!.done;
    // Whoever needed fewer wrong letters wins.
    return { state, over, winner: over ? byScore(-mine!.misses, -theirs!.misses, players) : null };
  },
  waitsFor(state, id) {
    if (!state.words[id]) return true;
    const other = Object.keys(state.guesses).find((player) => player !== id)!;
    const target = guessing(state, id, other);
    return target !== null && !target.done;
  },
  view(state, players, over) {
    const [mine, theirs] = progress(state, players);
    return {
      type: "secret-word", lives: LIVES,
      myWord: state.words[players.me]?.word ?? null, opponentReady: !!state.words[players.other],
      // Guessing starts when both words are hidden.
      mine: state.words[players.me] ? mine : null, theirs,
      answer: over || mine?.done ? state.words[players.other]?.word ?? null : null,
    };
  },
};
