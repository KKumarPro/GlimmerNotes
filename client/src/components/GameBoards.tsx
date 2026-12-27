import { Circle, X } from "lucide-react";
import type { GameType, Mark, PlayingCard, RoundPlay, RoundsView, TicTacToeView } from "@shared/games";
import { RPS_CHOICES } from "@shared/games";
import { cn } from "@/lib/utils";
import { tile, type BoardProps } from "./games/board";
import { Doodle } from "./games/Doodle";
import { ConstellationBoxes, NovaFlip, StarfallFour, TwinStars } from "./games/PlaceBoards";
import { Score } from "./games/Score";
import { KnowMe, MindMeld, SecretWord, ThisOrThat, TruthOrDare } from "./games/TalkBoards";

const MARKS: Record<Mark, JSX.Element> = {
  X: <X className="game-piece w-12 h-12 text-violet-300" strokeWidth={3} />,
  O: <Circle className="game-piece w-10 h-10 text-accent" strokeWidth={3.4} />,
};

function TicTacToe({ state, names, canPlay, onMove }: BoardProps<TicTacToeView>) {
  return (
    <>
      <div className="grid grid-cols-3 gap-3 w-fit mx-auto" data-testid="tic-tac-toe-game">
        {state.board.map((mark, index) => (
          <button
            key={index}
            type="button"
            className={cn(tile, "w-20 h-20 sm:w-24 sm:h-24")}
            disabled={!canPlay || !!mark}
            onClick={() => onMove(index)}
            aria-label={`Square ${index + 1}: ${mark ?? "empty"}`}
            data-testid={`tic-tac-toe-cell-${index}`}
          >
            {mark && MARKS[mark]}
          </button>
        ))}
      </div>
      <p className="text-center text-sm text-muted-foreground">
        {names.me}: {state.myMark}, {names.them}: {state.myMark === "X" ? "O" : "X"}
      </p>
    </>
  );
}

const RPS = {
  rock: { label: "Rock", emoji: "🪨" },
  paper: { label: "Paper", emoji: "📄" },
  scissors: { label: "Scissors", emoji: "✂️" },
};
const cardName = (value: number) => ({ 11: "J", 12: "Q", 13: "K", 14: "A" })[value] ?? String(value);
const isRed = (card: PlayingCard) => card.suit === "♥" || card.suit === "♦";

function CardFace({ card }: { card: PlayingCard }) {
  return (
    <span className={cn("flex flex-col items-center font-bold text-xl", isRed(card) ? "text-rose-600" : "text-slate-900")}>
      {cardName(card.value)}
      <span className="text-2xl">{card.suit}</span>
    </span>
  );
}

function Play({ play }: { play: RoundPlay }) {
  return typeof play === "string"
    ? <span className="text-4xl" title={RPS[play].label}>{RPS[play].emoji}</span>
    : <span className="game-card w-16 h-24 flex items-center justify-center"><CardFace card={play} /></span>;
}


function Rounds({ state, names, canPlay, onMove }: BoardProps<RoundsView>) {
  return (
    <div className="space-y-6" data-testid={`${state.type}-game`}>
      <Score names={names} mine={state.myScore} theirs={state.opponentScore} />

      {state.lastRound && (
        <div className="text-center" data-testid="last-round">
          <div className="flex justify-center items-center gap-6 mb-2">
            <Play play={state.lastRound.mine} />
            <span className="text-muted-foreground text-sm">vs</span>
            <Play play={state.lastRound.theirs} />
          </div>
          <p className="text-sm text-muted-foreground">
            {state.lastRound.result === "draw" ? "The round was a draw" : `Round for ${state.lastRound.result === "won" ? names.me : names.them}`}
          </p>
        </div>
      )}

      <div className="flex justify-center gap-3">
        {state.type === "rock-paper-scissors"
          ? RPS_CHOICES.map((choice) => (
              <button
                key={choice}
                type="button"
                className={cn(tile, "w-24 h-24 flex-col gap-1", !canPlay && "opacity-50")}
                disabled={!canPlay}
                onClick={() => onMove(choice)}
                data-testid={`rps-choice-${choice}`}
              >
                <span className="text-3xl">{RPS[choice].emoji}</span>
                <span className="text-xs">{RPS[choice].label}</span>
              </button>
            ))
          : state.hand.map((card, index) => (
              <button
                key={index}
                type="button"
                className={cn("game-card w-20 h-28 flex items-center justify-center", !canPlay && "opacity-50")}
                disabled={!canPlay}
                onClick={() => onMove(index)}
                aria-label={`Play ${cardName(card.value)} ${card.suit}`}
                data-testid={`card-${index}`}
              >
                <CardFace card={card} />
              </button>
            ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        Round {state.round}. First to {state.target} wins{state.type === "cosmic-cards" && ", and the higher card takes the round"}.
      </p>
    </div>
  );
}

const BOARDS: Record<GameType, (props: BoardProps<any>) => JSX.Element> = {
  "know-me": KnowMe,
  "doodle-guess": Doodle,
  "this-or-that": ThisOrThat,
  "mind-meld": MindMeld,
  "truth-or-dare": TruthOrDare,
  "secret-word": SecretWord,
  "starfall-four": StarfallFour,
  "constellation-boxes": ConstellationBoxes,
  "twin-stars": TwinStars,
  "nova-flip": NovaFlip,
  "tic-tac-toe": TicTacToe,
  "rock-paper-scissors": Rounds,
  "cosmic-cards": Rounds,
};

export function GameBoard(props: BoardProps) {
  const Board = BOARDS[props.state.type];
  return <Board {...props} />;
}
