import type { BoxesView, FlipView, FourView, Side, TwinsView } from "@shared/games";
import { cn } from "@/lib/utils";
import { tile, type BoardProps } from "./board";
import { Score } from "./Score";

const DISC: Record<Side, string> = {
  me: "bg-gradient-to-br from-violet-300 to-violet-600",
  them: "bg-gradient-to-br from-pink-300 to-pink-600",
};

const discShadow = "shadow-[inset_0_2px_3px_rgba(255,255,255,0.5),0_3px_6px_rgba(0,0,0,0.5)]";

export function StarfallFour({ state, canPlay, onMove }: BoardProps<FourView>) {
  return (
    <div className="overflow-x-auto">
      <div className="grid grid-cols-7 gap-1 sm:gap-2 w-fit mx-auto rounded-2xl p-2 sm:p-3 bg-black/25" data-testid="four-board">
        {Array.from({ length: 7 }, (_, column) => (
          <button
            key={column}
            type="button"
            disabled={!canPlay || state.board[column] !== null}
            onClick={() => onMove(column)}
            aria-label={`Drop a star in column ${column + 1}`}
            className="group flex flex-col gap-1 sm:gap-2 rounded-xl enabled:hover:bg-white/10 enabled:cursor-pointer p-0.5"
            data-testid={`four-column-${column}`}
          >
            {Array.from({ length: 6 }, (_, row) => {
              const at = row * 7 + column;
              const owner = state.board[at];
              return (
                <span key={row} className="w-9 h-9 sm:w-12 sm:h-12 rounded-full bg-black/40 shadow-inner flex">
                  {owner && (
                    <span
                      className={cn("m-auto w-[88%] h-[88%] rounded-full", DISC[owner], discShadow,
                        at === state.last && "star-fall", state.line.includes(at) && "ring-4 ring-yellow-300")}
                      style={{ "--rows": row + 1 } as React.CSSProperties}
                      aria-label={owner === "me" ? "Yours" : "Theirs"}
                    />
                  )}
                </span>
              );
            })}
          </button>
        ))}
      </div>
    </div>
  );
}

const STEP = 60;
const EDGE = 30;

export function ConstellationBoxes({ state, names, canPlay, onMove }: BoardProps<BoxesView>) {
  const color = (owner: Side | null) => (owner === "me" ? "#a78bfa" : owner === "them" ? "#f472b6" : "transparent");
  const line = (index: number) => {
    const across = index < 20;
    const [row, column] = across ? [Math.floor(index / 4), index % 4] : [Math.floor((index - 20) / 5), (index - 20) % 5];
    const [x, y] = [EDGE + column * STEP, EDGE + row * STEP];
    return across ? { x1: x, y1: y, x2: x + STEP, y2: y } : { x1: x, y1: y, x2: x, y2: y + STEP };
  };
  return (
    <div className="space-y-4">
      <Score names={names} mine={state.myScore} theirs={state.opponentScore} />
      <svg viewBox="0 0 300 300" className="w-full max-w-sm mx-auto touch-manipulation" data-testid="boxes-board">
        {state.boxes.map((owner, i) => owner && (
          <rect key={i} x={EDGE + (i % 4) * STEP + 4} y={EDGE + Math.floor(i / 4) * STEP + 4} width={STEP - 8} height={STEP - 8} rx={8}
            fill={color(owner)} opacity={0.4} className="game-piece" />
        ))}
        {state.lines.map((owner, i) => {
          const position = line(i);
          if (owner) return <line key={i} {...position} stroke={color(owner)} strokeWidth={6} strokeLinecap="round" />;
          return (
            <g key={i}>
              <line {...position} stroke="white" opacity={0.14} strokeWidth={2} />
              {/* A wide invisible line, which fingers can hit. */}
              <line
                {...position}
                stroke="transparent" strokeWidth={26} strokeLinecap="round"
                role="button"
                tabIndex={canPlay ? 0 : -1}
                aria-label={`Line ${i + 1}`}
                className={cn("outline-none", canPlay && "cursor-pointer hover:stroke-white/40 focus-visible:stroke-white/40")}
                onClick={() => canPlay && onMove(i)}
                onKeyDown={(event) => { if (canPlay && event.key === "Enter") onMove(i); }}
                data-testid={`box-line-${i}`}
              />
            </g>
          );
        })}
        {Array.from({ length: 25 }, (_, i) => (
          <circle key={i} cx={EDGE + (i % 5) * STEP} cy={EDGE + Math.floor(i / 5) * STEP} r={5} fill="#fff" className="pointer-events-none drop-shadow-[0_0_6px_#c4b5fd]" />
        ))}
      </svg>
      <p className="text-center text-xs text-muted-foreground">Close a box to win it and draw again.</p>
    </div>
  );
}

export function TwinStars({ state, names, canPlay, onMove }: BoardProps<TwinsView>) {
  return (
    <div className="space-y-4">
      <Score names={names} mine={state.myScore} theirs={state.opponentScore} />
      <div className="grid grid-cols-5 gap-2 sm:gap-3 max-w-md mx-auto" data-testid="twins-board">
        {state.cards.map(({ face, owner }, i) => (
          <button
            key={i}
            type="button"
            disabled={!canPlay || owner !== null}
            onClick={() => onMove(i)}
            aria-label={face ? `Card ${i + 1}: ${face}` : `Card ${i + 1}, face down`}
            className={cn("aspect-[3/4] text-3xl sm:text-4xl", face ? "game-card flex items-center justify-center" : tile,
              owner && "opacity-60", owner === "me" && "ring-2 ring-violet-400", owner === "them" && "ring-2 ring-pink-400")}
            data-testid={`twin-card-${i}`}
          >
            {face ? <span className="twin-face">{face}</span> : <span className="text-lg opacity-50">✦</span>}
          </button>
        ))}
      </div>
      <p className="text-center text-xs text-muted-foreground">Find a pair to keep it and go again.</p>
    </div>
  );
}

export function NovaFlip({ state, names, canPlay, onMove }: BoardProps<FlipView>) {
  return (
    <div className="space-y-4">
      <Score names={names} mine={state.myScore} theirs={state.opponentScore} />
      <div className="grid grid-cols-8 gap-0.5 sm:gap-1 w-full max-w-md mx-auto rounded-xl p-2 bg-black/30" data-testid="flip-board">
        {state.board.map((owner, i) => {
          const allowed = canPlay && state.allowed.includes(i);
          return (
            <button
              key={i}
              type="button"
              disabled={!allowed}
              onClick={() => onMove(i)}
              aria-label={`Square ${i + 1}: ${owner === "me" ? names.me : owner === "them" ? names.them : allowed ? "free, you can play here" : "empty"}`}
              className={cn("aspect-square rounded-md bg-violet-950/60 flex", allowed && "cursor-pointer hover:bg-violet-700/60")}
              data-testid={`flip-cell-${i}`}
            >
              {owner && <span key={owner} className={cn("disc-flip m-auto w-[82%] h-[82%] rounded-full", DISC[owner], discShadow, i === state.last && "ring-2 ring-white")} />}
              {allowed && <span className="m-auto w-2.5 h-2.5 rounded-full bg-white/40" />}
            </button>
          );
        })}
      </div>
      <p className="text-center text-xs text-muted-foreground">
        {names.me}: violet. {names.them}: pink. Trap a row of discs between two of your own to flip them.
      </p>
    </div>
  );
}
