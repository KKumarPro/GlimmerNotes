import { Circle, X } from "lucide-react";
import type { GameView, Mark, PlayingCard, RoundPlay, RoundsView, TicTacToeView } from "@shared/games";
import { RPS_CHOICES } from "@shared/games";
import { cn } from "@/lib/utils";

interface BoardProps<State> {
  state: State;
  opponentName: string;
  canPlay: boolean;
  onMove: (move: string | number) => void;
}

const tile =
  "glassmorphism rounded-xl flex items-center justify-center transition-colors enabled:hover:bg-muted/50 disabled:cursor-default";

const MARKS: Record<Mark, JSX.Element> = {
  X: <X className="w-10 h-10 text-primary" />,
  O: <Circle className="w-9 h-9 text-accent" />,
};

function TicTacToe({ state, opponentName, canPlay, onMove }: BoardProps<TicTacToeView>) {
  return (
    <>
      <div className="grid grid-cols-3 gap-2 w-fit mx-auto" data-testid="tic-tac-toe-game">
        {state.board.map((mark, index) => (
          <button
            key={index}
            type="button"
            className={cn(tile, "w-20 h-20")}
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
        You are {state.myMark}, {opponentName} is {state.myMark === "X" ? "O" : "X"}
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
    <span className={cn("flex flex-col items-center font-bold text-xl", isRed(card) ? "text-red-400" : "text-foreground")}>
      {cardName(card.value)}
      <span className="text-2xl">{card.suit}</span>
    </span>
  );
}

function Play({ play }: { play: RoundPlay }) {
  return typeof play === "string"
    ? <span className="text-4xl" title={RPS[play].label}>{RPS[play].emoji}</span>
    : <CardFace card={play} />;
}

const ROUND_RESULT = { won: "You won the round", lost: "You lost the round", draw: "The round was a draw" };

function Rounds({ state, opponentName, canPlay, onMove }: BoardProps<RoundsView>) {
  return (
    <div className="space-y-6" data-testid={`${state.type}-game`}>
      <div className="flex justify-center gap-10 text-center">
        <div>
          <p className="text-sm text-muted-foreground">You</p>
          <p className="text-3xl font-bold text-primary" data-testid="player-score">{state.myScore}</p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground">{opponentName}</p>
          <p className="text-3xl font-bold text-accent" data-testid="opponent-score">{state.opponentScore}</p>
        </div>
      </div>

      {state.lastRound && (
        <div className="text-center" data-testid="last-round">
          <div className="flex justify-center items-center gap-6 mb-2">
            <Play play={state.lastRound.mine} />
            <span className="text-muted-foreground text-sm">vs</span>
            <Play play={state.lastRound.theirs} />
          </div>
          <p className="text-sm text-muted-foreground">{ROUND_RESULT[state.lastRound.result]}</p>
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
                className={cn(tile, "w-20 h-28", !canPlay && "opacity-50")}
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

export function GameBoard({ game, ...props }: Omit<BoardProps<never>, "state"> & { game: GameView }) {
  return game.state.type === "tic-tac-toe"
    ? <TicTacToe state={game.state} {...props} />
    : <Rounds state={game.state} {...props} />;
}
