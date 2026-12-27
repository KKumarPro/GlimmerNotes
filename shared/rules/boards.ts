import type { BoxesView, FlipView, FourView, Mark, TicTacToeView, TwinsView } from "../games";
import { byScore, cell, InvalidMove, shuffled, side, type Rules } from "./base";

type Owner = string | null;

// ---- Tic-tac-toe ----

const LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

export const ticTacToe: Rules<{ board: (Mark | null)[] }, TicTacToeView> = {
  start: () => ({ board: Array(9).fill(null) }),
  play({ board: before }, { me, first }, move) {
    const board = [...before];
    const at = cell(move, 9, "That's not a square");
    if (board[at]) throw new InvalidMove("That square is taken");
    const mark: Mark = me === first ? "X" : "O";
    board[at] = mark;
    const won = LINES.some((line) => line.every((i) => board[i] === mark));
    return { state: { board }, over: won || board.every(Boolean), winner: won ? me : null };
  },
  view: ({ board }, { me, first }) => ({ type: "tic-tac-toe", board, myMark: me === first ? "X" : "O" }),
};

// ---- Starfall Four ----

const [COLUMNS, ROWS] = [7, 6];

function fourInARow(board: Owner[], at: number): number[] {
  const owner = board[at];
  const [column, row] = [at % COLUMNS, Math.floor(at / COLUMNS)];
  for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
    const line = [at];
    for (const way of [1, -1]) {
      for (let i = 1; i < 4; i++) {
        const [x, y] = [column + dx * i * way, row + dy * i * way];
        if (x < 0 || x >= COLUMNS || y < 0 || y >= ROWS || board[y * COLUMNS + x] !== owner) break;
        line.push(y * COLUMNS + x);
      }
    }
    if (line.length >= 4) return line;
  }
  return [];
}

export const starfallFour: Rules<{ board: Owner[]; last: number | null; line: number[] }, FourView> = {
  start: () => ({ board: Array(COLUMNS * ROWS).fill(null), last: null, line: [] }),
  play({ board: before }, { me }, move) {
    const board = [...before];
    const column = cell(move, COLUMNS, "That's not a column");
    let row = ROWS - 1;
    while (row >= 0 && board[row * COLUMNS + column]) row -= 1;
    if (row < 0) throw new InvalidMove("That column is full");
    const last = row * COLUMNS + column;
    board[last] = me;
    const line = fourInARow(board, last);
    return { state: { board, last, line }, over: line.length > 0 || board.every(Boolean), winner: line.length ? me : null };
  },
  view: ({ board, last, line }, { me }) => ({ type: "starfall-four", board: board.map((id) => side(id, me)), last, line }),
};

// ---- Constellation Boxes ----

const SIZE = 4;
const ACROSS = (SIZE + 1) * SIZE;

/** The four lines around a box. */
export const boxLines = (box: number) => {
  const [row, column] = [Math.floor(box / SIZE), box % SIZE];
  const down = ACROSS + row * (SIZE + 1) + column;
  return [row * SIZE + column, (row + 1) * SIZE + column, down, down + 1];
};

const countOf = (owners: Owner[], id: string) => owners.filter((owner) => owner === id).length;

export const constellationBoxes: Rules<{ lines: Owner[]; boxes: Owner[] }, BoxesView> = {
  start: () => ({ lines: Array(ACROSS * 2).fill(null), boxes: Array(SIZE * SIZE).fill(null) }),
  play(state, players, move) {
    const [lines, boxes] = [[...state.lines], [...state.boxes]];
    const at = cell(move, lines.length, "That's not a line");
    if (lines[at]) throw new InvalidMove("That line is already drawn");
    lines[at] = players.me;
    let closed = false;
    boxes.forEach((owner, box) => {
      if (owner || !boxLines(box).every((line) => lines[line])) return;
      boxes[box] = players.me;
      closed = true;
    });
    return {
      state: { lines, boxes },
      over: boxes.every(Boolean),
      winner: byScore(countOf(boxes, players.me), countOf(boxes, players.other), players),
      // Whoever closes a box goes again.
      ...(closed ? { next: players.me } : {}),
    };
  },
  view: ({ lines, boxes }, { me, other }) => ({
    type: "constellation-boxes",
    lines: lines.map((id) => side(id, me)), boxes: boxes.map((id) => side(id, me)),
    myScore: countOf(boxes, me), opponentScore: countOf(boxes, other),
  }),
};

// ---- Twin Stars ----

const FACES = ["🌙", "🪐", "☄️", "🚀", "🌈", "💜", "🦋", "🌸", "🍓", "🧁"];

interface TwinsState {
  deck: string[];
  owners: Owner[];
  /** Cards that are face up: one while choosing, or the last two that didn't match. */
  open: number[];
}

export const twinStars: Rules<TwinsState, TwinsView> = {
  start() {
    return { deck: shuffled([...FACES, ...FACES]), owners: Array(FACES.length * 2).fill(null), open: [] };
  },
  play(state, players, move) {
    const at = cell(move, state.deck.length, "That's not a card");
    const owners = [...state.owners];
    // Two cards that didn't match turn over again as soon as someone plays.
    const open = state.open.length === 2 ? [] : state.open;
    if (owners[at] || open.includes(at)) throw new InvalidMove("Choose a card that is face down");
    if (open.length === 0) return { state: { ...state, open: [at] }, next: players.me };
    if (state.deck[open[0]] !== state.deck[at]) return { state: { ...state, open: [open[0], at] } };
    owners[open[0]] = owners[at] = players.me;
    return {
      state: { ...state, owners, open: [] },
      over: owners.every(Boolean),
      winner: byScore(countOf(owners, players.me), countOf(owners, players.other), players),
      next: players.me,
    };
  },
  view: ({ deck, owners, open }, { me, other }) => ({
    type: "twin-stars",
    cards: deck.map((face, i) => ({ face: owners[i] || open.includes(i) ? face : null, owner: side(owners[i], me) })),
    myScore: countOf(owners, me) / 2, opponentScore: countOf(owners, other) / 2,
  }),
};

// ---- Nova Flip ----

const EDGE = 8;
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];

/** The discs that turn over when `me` plays there. */
function flips(board: Owner[], at: number, me: string): number[] {
  if (board[at]) return [];
  const [column, row] = [at % EDGE, Math.floor(at / EDGE)];
  return AROUND.flatMap(([dx, dy]) => {
    const trapped: number[] = [];
    for (let x = column + dx, y = row + dy; x >= 0 && x < EDGE && y >= 0 && y < EDGE; x += dx, y += dy) {
      const owner = board[y * EDGE + x];
      if (!owner) return [];
      if (owner === me) return trapped;
      trapped.push(y * EDGE + x);
    }
    return [];
  });
}

const allowedFor = (board: Owner[], id: string) =>
  board.flatMap((_, at) => (flips(board, at, id).length > 0 ? [at] : []));

export const novaFlip: Rules<{ board: Owner[]; last: number | null }, FlipView> = {
  start(first, second) {
    const board: Owner[] = Array(EDGE * EDGE).fill(null);
    [board[27], board[36], board[28], board[35]] = [second, second, first, first];
    return { board, last: null };
  },
  play({ board: before }, players, move) {
    const at = cell(move, before.length, "That's not a square");
    const trapped = flips(before, at, players.me);
    if (trapped.length === 0) throw new InvalidMove("You have to trap at least one of their discs");
    const board = [...before];
    for (const i of [at, ...trapped]) board[i] = players.me;
    // Someone who can't play is skipped. When nobody can, the game is over.
    const next = [players.other, players.me].find((id) => allowedFor(board, id).length > 0);
    return {
      state: { board, last: at },
      over: !next,
      winner: byScore(countOf(board, players.me), countOf(board, players.other), players),
      next,
    };
  },
  view: ({ board, last }, { me, other }) => ({
    type: "nova-flip", board: board.map((id) => side(id, me)), allowed: allowedFor(board, me), last,
    myScore: countOf(board, me), opponentScore: countOf(board, other),
  }),
};
