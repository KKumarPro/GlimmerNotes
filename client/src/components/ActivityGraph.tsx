import { useState } from "react";
import type { DashboardDay } from "@shared/schema";
import { cn } from "@/lib/utils";

/** Always in this order. Checked to be told apart by colour-blind people on the dark panels. */
const SERIES = [
  { key: "messages", label: "Messages", color: "#3987e5" },
  { key: "care", label: "Pet care", color: "#199e70" },
  { key: "memories", label: "Memories", color: "#c98500" },
  { key: "games", label: "Games", color: "#d55181" },
] as const;

const HEIGHT = 150;

const dateOf = (day: string) => new Date(`${day}T12:00:00`);
const longDate = (day: string) => dateOf(day).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long" });
const totalOf = (day: DashboardDay) => SERIES.reduce((sum, { key }) => sum + day[key], 0);

function describe(day: DashboardDay): string {
  if (day.status === "before") return "Before you joined";
  if (day.status === "missed") return "You weren't here";
  return totalOf(day) === 0 ? "Online, but nothing else yet" : `${totalOf(day)} things done`;
}

/** What someone did on each of the last days, and which days they missed. */
export function ActivityGraph({ days }: { days: DashboardDay[] }) {
  const [shown, setShown] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const most = Math.max(4, ...days.map(totalOf));
  const top = Math.ceil(most / 2) * 2;
  const active = shown === null ? null : days[shown];

  return (
    <div data-testid="activity-graph">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 mb-4 text-sm text-muted-foreground">
        {SERIES.map(({ key, label, color }) => (
          <span key={key} className="flex items-center gap-2">
            <span className="w-3 h-3 rounded-sm" style={{ background: color }} />{label}
          </span>
        ))}
        <span className="flex items-center gap-2"><span aria-hidden>✕</span>Missed day</span>
        <button type="button" className="ml-auto underline hover:text-foreground" onClick={() => setAsTable(!asTable)} data-testid="button-graph-table">
          {asTable ? "Show graph" : "Show table"}
        </button>
      </div>

      {asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="text-muted-foreground">
              <tr><th className="py-2 pr-4 font-medium">Day</th>{SERIES.map(({ key, label }) => <th key={key} className="py-2 pr-4 font-medium">{label}</th>)}</tr>
            </thead>
            <tbody className="text-foreground">
              {[...days].reverse().filter((day) => day.status !== "before").map((day) => (
                <tr key={day.day} className="border-t border-border/50">
                  <td className="py-2 pr-4">{longDate(day.day)}</td>
                  {day.status === "missed"
                    ? <td colSpan={SERIES.length} className="py-2 text-muted-foreground">Missed</td>
                    : SERIES.map(({ key }) => <td key={key} className="py-2 pr-4 tabular-nums">{day[key]}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="relative pl-7">
          {[1, 0.5, 0].map((part) => (
            <div key={part} className="absolute left-0 right-0 flex items-center gap-2 pointer-events-none" style={{ top: HEIGHT * (1 - part) - 8 }}>
              <span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{top * part}</span>
              <span className={cn("flex-1 h-px", part === 0 ? "bg-white/25" : "bg-white/10")} />
            </div>
          ))}
          <div className="relative flex" onMouseLeave={() => setShown(null)}>
            {days.map((day, i) => {
              const segments = SERIES.filter(({ key }) => day[key] > 0);
              return (
                <button
                  key={day.day}
                  type="button"
                  className={cn("flex-1 min-w-0 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring", shown === i && "bg-white/5")}
                  aria-label={`${longDate(day.day)}: ${describe(day)}`}
                  onMouseEnter={() => setShown(i)}
                  onFocus={() => setShown(i)}
                  onBlur={() => setShown(null)}
                  onClick={() => setShown(i)}
                  data-testid={`graph-day-${day.status}`}
                >
                  <span className="flex flex-col-reverse items-center gap-[2px]" style={{ height: HEIGHT }}>
                    {segments.map(({ key, color }, n) => (
                      <span
                        key={key}
                        className={cn("w-3/5 max-w-6", n === segments.length - 1 && "rounded-t")}
                        style={{ background: color, height: `calc(${(day[key] / top) * 100}% - 2px)`, minHeight: 3 }}
                      />
                    ))}
                    {day.status === "missed" && <span className="text-muted-foreground text-sm" aria-hidden>✕</span>}
                  </span>
                  <span className={cn("block text-xs mt-2 truncate", day.status === "today" ? "text-foreground font-semibold" : "text-muted-foreground")}>
                    <span className="hidden sm:inline">{dateOf(day.day).toLocaleDateString([], { weekday: "short" })} </span>
                    {dateOf(day.day).getDate()}
                  </span>
                </button>
              );
            })}
          </div>
          {active && shown !== null && (
            <div
              className="absolute z-10 glassmorphism rounded-xl px-3 py-2 text-sm pointer-events-none w-44"
              style={{ bottom: 40, ...(shown < days.length / 2 ? { left: `calc(1.75rem + ${((shown + 1) / days.length) * 100}%)` } : { right: `calc(${((days.length - shown) / days.length) * 100}% - 0.5rem)` }) }}
              role="status"
            >
              <p className="font-medium text-foreground">{longDate(active.day)}</p>
              <p className="text-muted-foreground text-xs">{describe(active)}</p>
              {totalOf(active) > 0 && SERIES.map(({ key, label, color }) => active[key] > 0 && (
                <p key={key} className="flex items-center gap-2 text-foreground text-xs mt-1">
                  <span className="w-2 h-2 rounded-sm" style={{ background: color }} />{label}
                  <span className="ml-auto tabular-nums">{active[key]}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
