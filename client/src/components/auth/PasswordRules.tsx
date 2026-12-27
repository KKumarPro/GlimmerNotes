import { Check, Circle } from "lucide-react";
import { passwordRules } from "@shared/passwords";
import { cn } from "@/lib/utils";

const STRENGTH = [
  { label: "Weak", color: "bg-red-500" },
  { label: "Getting there", color: "bg-amber-400" },
  { label: "Strong", color: "bg-green-500" },
];

/** Shows while typing what a strong password still needs. */
export function PasswordRules({ password, about }: { password: string; about?: string[] }) {
  const rules = passwordRules(password, about);
  const met = rules.filter(({ ok }) => ok).length;
  const level = met === rules.length ? 2 : met >= 4 ? 1 : 0;
  return (
    <div className="space-y-2 text-xs" data-testid="password-rules">
      <div className="flex items-center gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1" aria-hidden>
          {STRENGTH.map(({ label }, i) => (
            <span key={label} className={cn("h-1.5 rounded-full transition-colors", password && i <= level ? STRENGTH[level].color : "bg-white/10")} />
          ))}
        </div>
        <span className="w-24 text-right text-muted-foreground" aria-live="polite" data-testid="password-strength">{password && STRENGTH[level].label}</span>
      </div>
      <ul className="space-y-1">
        {rules.map(({ label, ok }) => (
          <li key={label} className={cn("flex items-center gap-2", ok ? "text-foreground" : "text-muted-foreground")}>
            {ok ? <Check className="w-3.5 h-3.5 shrink-0 text-green-400" aria-label="Done" /> : <Circle className="w-3.5 h-3.5 shrink-0 opacity-50" aria-label="Missing" />}
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}
