import type { BoardProps } from "./board";

export function Score({ names, mine, theirs }: { names: BoardProps["names"]; mine: number; theirs: number }) {
  return (
    <div className="flex justify-center gap-10 text-center">
      <div>
        <p className="text-sm text-muted-foreground">{names.me}</p>
        <p className="text-3xl font-bold text-primary" data-testid="player-score">{mine}</p>
      </div>
      <div>
        <p className="text-sm text-muted-foreground">{names.them}</p>
        <p className="text-3xl font-bold text-accent" data-testid="opponent-score">{theirs}</p>
      </div>
    </div>
  );
}

/** For games that are played as a team. */
export function Progress({ round, rounds, text }: { round: number; rounds: number; text?: string }) {
  return (
    <p className="text-center text-sm text-muted-foreground" data-testid="game-progress">
      Round {round} of {rounds}{text && ` · ${text}`}
    </p>
  );
}

export function Waiting({ name }: { name: string }) {
  return <p className="text-center text-muted-foreground py-6">Waiting for {name}...</p>;
}
