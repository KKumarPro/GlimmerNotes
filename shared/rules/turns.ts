import type { DoodleView, Stroke, TruthOrDareView } from "../games";
import { field, InvalidMove, pick, side, textOf, type Rules } from "./base";
import { DARES, DOODLES, TRUTHS } from "./prompts";

// Games that are played together, one after the other.

// ---- Truth or Dare ----

const TURNS = 10;

interface TruthOrDareState {
  /** Shuffled at the start, so nothing comes twice. */
  deck: { truth: string[]; dare: string[] };
  current: { kind: "truth" | "dare"; prompt: string } | null;
  history: { by: string; kind: "truth" | "dare"; prompt: string; answer: string }[];
}

export const truthOrDare: Rules<TruthOrDareState, TruthOrDareView> = {
  start: () => ({ deck: { truth: pick(TRUTHS, TURNS), dare: pick(DARES, TURNS) }, current: null, history: [] }),
  play(before, { me }, move) {
    const state = structuredClone(before);
    if (!state.current) {
      const kind = field(move, "kind");
      if (kind !== "truth" && kind !== "dare") throw new InvalidMove("Choose truth or dare");
      state.current = { kind, prompt: state.deck[kind].pop()! };
      return { state, next: me };
    }
    const answer = textOf(field(move, "answer"), 300, state.current.kind === "truth"
      ? "Write your answer first" : "Tell them how it went first");
    state.history.push({ by: me, ...state.current, answer });
    state.current = null;
    return { state, over: state.history.length === TURNS };
  },
  view: ({ current, history }, { me }) => ({
    type: "truth-or-dare", turn: Math.min(history.length + 1, TURNS), turns: TURNS, current,
    history: history.map(({ by, ...entry }) => ({ by: side(by, me)!, ...entry })),
  }),
};

// ---- Doodle Guess ----

const ROUNDS = 4;
const TRIES = 3;
const MOST_NUMBERS = 6000;

interface DoodleState {
  words: string[];
  drawer: string;
  drawing: Stroke[] | null;
  wrong: string[];
  round: number;
  solved: number;
  last: { word: string; drawer: string; drawing: Stroke[]; solved: boolean } | null;
}

/** Only accepts lines on the canvas, and not more than a drawing needs. */
function checkedDrawing(value: unknown): Stroke[] {
  const strokes = Array.isArray(value) ? value : [];
  if (strokes.length === 0) throw new InvalidMove("Draw something first");
  let numbers = 0;
  return strokes.map((stroke) => {
    const [color, width, points] = [field(stroke, "color"), field(stroke, "width"), field(stroke, "points")];
    const isNumber = (n: unknown, most: number): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= most;
    if (!isNumber(color, 7) || !isNumber(width, 40) || !Array.isArray(points) || points.length < 2
      || points.length % 2 !== 0 || !points.every((n) => isNumber(n, 1000))) {
      throw new InvalidMove("That drawing can't be sent");
    }
    numbers += points.length;
    if (numbers > MOST_NUMBERS) throw new InvalidMove("That drawing is too detailed. Remove a few lines.");
    return { color, width, points };
  });
}

const same = (a: string, b: string) => {
  const plain = (text: string) => text.toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, "");
  return plain(a) === plain(b);
};

export const doodleGuess: Rules<DoodleState, DoodleView> = {
  start: (first) => ({
    words: pick(DOODLES, ROUNDS), drawer: first, drawing: null, wrong: [], round: 0, solved: 0, last: null,
  }),
  play(before, { me, other }, move) {
    const state = structuredClone(before);
    if (!state.drawing) {
      state.drawing = checkedDrawing(field(move, "drawing"));
      return { state };
    }
    const guess = textOf(field(move, "guess"), 40, "Write what you see");
    const word = state.words[state.round];
    const solved = same(guess, word);
    if (!solved) state.wrong.push(guess);
    if (!solved && state.wrong.length < TRIES) return { state, next: me };

    // The one who guessed draws next.
    state.last = { word, drawer: state.drawer, drawing: state.drawing, solved };
    Object.assign(state, { solved: state.solved + (solved ? 1 : 0), round: state.round + 1, drawer: me, drawing: null, wrong: [] });
    return { state, over: state.round === ROUNDS, next: state.round === ROUNDS ? other : me };
  },
  view(state, { me }, over) {
    const drawing = state.drawer === me;
    const word = state.words[state.round] ?? "";
    return {
      type: "doodle-guess", round: Math.min(state.round + 1, ROUNDS), rounds: ROUNDS,
      role: over ? "wait" : state.drawing ? (drawing ? "wait" : "guess") : drawing ? "draw" : "wait",
      word: drawing && !over ? word : null,
      letters: word ? word.split(" ").map((part) => part.length) : [],
      drawing: state.drawing, wrong: state.wrong, tries: TRIES, solved: state.solved,
      last: state.last && {
        word: state.last.word, drawnBy: side(state.last.drawer, me)!, drawing: state.last.drawing, solved: state.last.solved,
      },
    };
  },
};
