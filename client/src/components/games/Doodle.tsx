import { useState } from "react";
import { Eraser, Undo2 } from "lucide-react";
import type { DoodleView, Stroke } from "@shared/games";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { BoardProps } from "./board";
import { Progress, Waiting } from "./Score";

/** The number of a colour is saved with each line, so only add new ones at the end. */
const COLORS = ["#f8fafc", "#a78bfa", "#f472b6", "#60a5fa", "#4ade80", "#fde047", "#fb923c", "#f87171"];
const MOST_NUMBERS = 6000;

function Lines({ strokes }: { strokes: Stroke[] }) {
  return strokes.map(({ color, width, points }, i) => (
    <polyline key={i} points={(points.length === 2 ? [...points, ...points] : points).join(" ")} fill="none"
      stroke={COLORS[color]} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
  ));
}

const canvas = "w-full max-w-md mx-auto aspect-square rounded-2xl bg-[#120a33] border border-border/50 block";

function DrawingBoard({ onSend }: { onSend: (drawing: Stroke[]) => void }) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(0);
  const [drawing, setDrawing] = useState(false);
  const used = strokes.reduce((sum, { points }) => sum + points.length, 0);

  const pointOf = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const at = (value: number) => Math.max(0, Math.min(1000, Math.round(value * 1000)));
    return [at((event.clientX - box.left) / box.width), at((event.clientY - box.top) / box.height)];
  };

  return (
    <div className="space-y-3">
      <svg
        viewBox="0 0 1000 1000"
        className={cn(canvas, "touch-none cursor-crosshair")}
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          const point = pointOf(event);
          setDrawing(true);
          setStrokes((all) => [...all, { color, width: 14, points: point }]);
        }}
        onPointerMove={(event) => {
          if (!drawing || used >= MOST_NUMBERS - 2) return;
          const [x, y] = pointOf(event);
          setStrokes((all) => {
            const { points, ...rest } = all[all.length - 1];
            // Points that are very close don't make the line look better.
            if (Math.hypot(points[points.length - 2] - x, points[points.length - 1] - y) < 10) return all;
            return [...all.slice(0, -1), { ...rest, points: [...points, x, y] }];
          });
        }}
        onPointerUp={() => setDrawing(false)}
        onPointerCancel={() => setDrawing(false)}
        data-testid="doodle-canvas"
      >
        <Lines strokes={strokes} />
      </svg>
      <div className="flex flex-wrap items-center justify-center gap-2">
        {COLORS.map((hex, i) => (
          <button key={hex} type="button" aria-label={`Colour ${i + 1}`} aria-pressed={i === color} onClick={() => setColor(i)}
            className={cn("w-7 h-7 rounded-full border-2 transition-transform", i === color ? "border-white scale-125" : "border-transparent")}
            style={{ background: hex }} />
        ))}
        <Button type="button" size="sm" variant="ghost" aria-label="Undo" disabled={!strokes.length} onClick={() => setStrokes((all) => all.slice(0, -1))}><Undo2 className="w-4 h-4" /></Button>
        <Button type="button" size="sm" variant="ghost" aria-label="Clear" disabled={!strokes.length} onClick={() => setStrokes([])}><Eraser className="w-4 h-4" /></Button>
      </div>
      <Button className="w-full max-w-md mx-auto flex bg-gradient-to-r from-primary to-accent glow-button" disabled={!strokes.length}
        onClick={() => onSend(strokes)} data-testid="button-send-drawing">
        Send my drawing
      </Button>
    </div>
  );
}

export function Doodle({ state, names, canPlay, onMove }: BoardProps<DoodleView>) {
  const [guess, setGuess] = useState("");
  const { role, last } = state;
  const over = state.word === null && state.letters.length === 0;
  return (
    <div className="space-y-5">
      <Progress round={state.round} rounds={state.rounds} text={`${state.solved} guessed`} />
      {last && (role !== "guess" || over) && (
        <div className="text-center text-sm text-foreground" data-testid="doodle-last">
          {last.solved ? "🎉" : "🙈"} {last.drawnBy === "me" ? names.me : names.them} drew <b>{last.word}</b>{last.solved ? ", and it was guessed!" : ". Nobody saw it coming."}
        </div>
      )}
      {role === "draw" && canPlay && (
        <>
          <p className="text-center text-lg text-foreground">Draw <b data-testid="doodle-word">{state.word}</b> for {names.them}. No letters!</p>
          <DrawingBoard key={state.round} onSend={(drawing) => onMove({ drawing })} />
        </>
      )}
      {(role === "guess" || (role === "wait" && state.drawing)) && state.drawing && (
        <svg viewBox="0 0 1000 1000" className={canvas} role="img" aria-label="The drawing"><Lines strokes={state.drawing} /></svg>
      )}
      {role === "guess" && canPlay && (
        <form className="space-y-3 max-w-md mx-auto" onSubmit={(event) => {
          event.preventDefault();
          if (guess.trim()) onMove({ guess });
          setGuess("");
        }}>
          <p className="text-center text-muted-foreground text-sm">
            {state.letters.map((n) => "_ ".repeat(n).trim()).join("   ")} ({state.letters.join(" + ")} letters) · {state.tries - state.wrong.length} tries left
          </p>
          {state.wrong.length > 0 && <p className="text-center text-sm text-muted-foreground">Not: {state.wrong.join(", ")}</p>}
          <div className="flex gap-2">
            <Input value={guess} onChange={(e) => setGuess(e.target.value)} maxLength={40} aria-label="Your guess" placeholder="What is it?"
              autoComplete="off" className="bg-input border-border text-foreground" data-testid="input-game-answer" />
            <Button type="submit" disabled={!guess.trim()} data-testid="button-answer">Guess</Button>
          </div>
        </form>
      )}
      {over && last && <svg viewBox="0 0 1000 1000" className={canvas} role="img" aria-label={`A drawing of ${last.word}`}><Lines strokes={last.drawing} /></svg>}
      {!over && !canPlay && <Waiting name={names.them} />}
    </div>
  );
}
