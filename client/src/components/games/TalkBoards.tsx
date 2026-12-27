import { useState } from "react";
import type { KnowMeView, MindMeldView, SecretWordView, ThisOrThatView, TruthOrDareView, WordGuess } from "@shared/games";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { tile, type BoardProps } from "./board";
import { Progress, Score, Waiting } from "./Score";

const main = "bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90 glow-button";
const panel = "bg-muted/30 rounded-xl p-4";

// ---- How Well Do You Know Me? ----

function Choices({ options, value, onChange, label }: { options: string[]; value: number | null; onChange: (i: number) => void; label: string }) {
  return (
    <fieldset>
      <legend className="text-sm text-muted-foreground mb-2">{label}</legend>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {options.map((option, i) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === i}
            onClick={() => onChange(i)}
            className={cn("rounded-xl px-4 py-3 text-left text-sm border transition-colors text-foreground",
              value === i ? "bg-primary/40 border-primary" : "bg-muted/30 border-border/50 hover:bg-muted/50")}
          >
            {option}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function KnowMeRound({ state, names, onMove }: BoardProps<KnowMeView>) {
  const [mine, setMine] = useState<number | null>(null);
  const [guess, setGuess] = useState<number | null>(null);
  const { text, options } = state.question!;
  return (
    <div className="space-y-5" data-testid="know-me-question">
      <p className="text-lg text-center font-medium text-foreground">{text}</p>
      <Choices options={options} value={mine} onChange={setMine} label="Your own answer" />
      <Choices options={options} value={guess} onChange={setGuess} label={`What does ${names.them} say?`} />
      <Button className={cn("w-full", main)} disabled={mine === null || guess === null} onClick={() => onMove({ mine, guess })} data-testid="button-answer">
        Lock in
      </Button>
    </div>
  );
}

export function KnowMe(props: BoardProps<KnowMeView>) {
  const { state, names, canPlay } = props;
  const { last } = state;
  return (
    <div className="space-y-5">
      <Score names={names} mine={state.myScore} theirs={state.opponentScore} />
      {last && (
        <div className={cn(panel, "text-sm space-y-1")} data-testid="know-me-last">
          <p className="text-muted-foreground">{last.question.text}</p>
          <p className="text-foreground">
            {names.them}: <b>{last.question.options[last.theirs]}</b> {last.myGuess === last.theirs ? "✅ guessed right" : `❌ the guess was "${last.question.options[last.myGuess]}"`}
          </p>
          <p className="text-foreground">
            {names.me}: <b>{last.question.options[last.mine]}</b> {last.theirGuess === last.mine ? `✅ ${names.them} knew it` : `❌ ${names.them} guessed "${last.question.options[last.theirGuess]}"`}
          </p>
        </div>
      )}
      {state.question && <Progress round={state.round} rounds={state.rounds} />}
      {state.question && (canPlay ? <KnowMeRound key={state.round} {...props} /> : <Waiting name={names.them} />)}
    </div>
  );
}

// ---- This or That ----

export function ThisOrThat({ state, names, canPlay, onMove }: BoardProps<ThisOrThatView>) {
  const last = state.history.at(-1);
  const percent = state.history.length ? Math.round((state.matches / state.history.length) * 100) : 0;
  return (
    <div className="space-y-5">
      {state.options
        ? <Progress round={state.round} rounds={state.rounds} text={`${state.matches} in common so far`} />
        : (
          <div className="text-center" data-testid="match-result">
            <p className="text-5xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">{percent}%</p>
            <p className="text-muted-foreground">alike: {state.matches} of {state.rounds} the same</p>
          </div>
        )}
      {state.options && (canPlay ? (
        <div className="grid grid-cols-2 gap-3" data-testid="this-or-that">
          {state.options.map((option, i) => (
            <button key={option} type="button" className={cn(tile, "min-h-28 p-4 text-lg font-semibold text-foreground")} onClick={() => onMove(i)} data-testid={`option-${i}`}>
              {option}
            </button>
          ))}
        </div>
      ) : <Waiting name={names.them} />)}
      {state.options && last && (
        <p className="text-center text-sm text-muted-foreground">
          {last.mine === last.theirs ? `💜 You both chose ${last.options[last.mine]}` : `${names.me}: ${last.options[last.mine]} · ${names.them}: ${last.options[last.theirs]}`}
        </p>
      )}
      {!state.options && (
        <ul className="space-y-1 text-sm">
          {state.history.map(({ options, mine, theirs }) => (
            <li key={options[0]} className="flex justify-between gap-4 text-foreground">
              <span>{mine === theirs ? "💜" : "🌗"} {options[mine]}</span>
              <span className="text-muted-foreground">{names.them}: {options[theirs]}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ---- Mind Meld ----

function AnswerForm({ label, placeholder, button, max, long, onSend }: {
  label: string; placeholder: string; button: string; max: number; long?: boolean; onSend: (text: string) => void;
}) {
  const [text, setText] = useState("");
  const Field = long ? Textarea : Input;
  return (
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (text.trim()) onSend(text.trim()); }}>
      <Field
        value={text}
        onChange={(event: React.ChangeEvent<HTMLInputElement & HTMLTextAreaElement>) => setText(event.target.value)}
        aria-label={label} placeholder={placeholder} maxLength={max} autoComplete="off"
        className="bg-input border-border text-foreground" data-testid="input-game-answer"
      />
      <Button type="submit" className={cn("w-full", main)} disabled={!text.trim()} data-testid="button-answer">{button}</Button>
    </form>
  );
}

export function MindMeld({ state, names, canPlay, onMove }: BoardProps<MindMeldView>) {
  return (
    <div className="space-y-5">
      <Progress round={state.round} rounds={state.rounds} text={`${state.matches} matched`} />
      {state.prompt && (
        <div className="space-y-4">
          <p className="text-xl text-center font-medium text-foreground" data-testid="meld-prompt">{state.prompt}</p>
          {canPlay
            ? <AnswerForm key={state.round} label="Your thought" placeholder="What would you both say?" button="Send my thought" max={40} onSend={onMove} />
            : <Waiting name={names.them} />}
        </div>
      )}
      <ul className="space-y-2">
        {[...state.history].reverse().map(({ prompt, mine, theirs, match }) => (
          <li key={prompt} className={cn(panel, "text-sm")}>
            <p className="text-muted-foreground">{prompt}</p>
            <p className="text-foreground">{match ? "🔮" : "💭"} {names.me}: <b>{mine}</b> · {names.them}: <b>{theirs}</b></p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Truth or Dare ----

export function TruthOrDare({ state, names, canPlay, onMove }: BoardProps<TruthOrDareView>) {
  const { current } = state;
  const over = state.history.length === state.turns;
  return (
    <div className="space-y-5">
      <Progress round={state.turn} rounds={state.turns} />
      {!over && !current && (canPlay ? (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" className={cn(tile, "h-28 text-xl font-semibold text-foreground")} onClick={() => onMove({ kind: "truth" })} data-testid="button-truth">💬 Truth</button>
          <button type="button" className={cn(tile, "h-28 text-xl font-semibold text-foreground")} onClick={() => onMove({ kind: "dare" })} data-testid="button-dare">🔥 Dare</button>
        </div>
      ) : <Waiting name={names.them} />)}
      {current && (
        <div className="space-y-4">
          <p className="text-xl text-center font-medium text-foreground" data-testid="truth-prompt">
            {current.kind === "truth" ? "💬" : "🔥"} {current.prompt}
          </p>
          {canPlay
            ? <AnswerForm key={state.turn} long label="Your answer" max={300} button="Done"
                placeholder={current.kind === "truth" ? "Tell the truth..." : "How did it go?"} onSend={(answer) => onMove({ answer })} />
            : <Waiting name={names.them} />}
        </div>
      )}
      <ul className="space-y-2">
        {[...state.history].reverse().map(({ by, kind, prompt, answer }) => (
          <li key={prompt} className={cn(panel, "text-sm")}>
            <p className="text-muted-foreground">{kind === "truth" ? "💬" : "🔥"} {names[by === "me" ? "me" : "them"]}: {prompt}</p>
            <p className="text-foreground break-words">{answer}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- Secret Word ----

function Letters({ guess, lives, title, small }: { guess: WordGuess; lives: number; title: string; small?: boolean }) {
  return (
    <div className="text-center space-y-2">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className={cn("flex flex-wrap justify-center gap-1.5 font-bold text-foreground", small ? "text-lg" : "text-2xl sm:text-3xl")}>
        {guess.letters.map((letter, i) => letter === " "
          ? <span key={i} className="w-3" />
          : <span key={i} className={cn("border-b-2 border-primary text-center", small ? "w-5" : "w-7 sm:w-9")}>{letter ?? "\u00a0"}</span>)}
      </p>
      <p className="text-sm" aria-label={`${lives - guess.misses} tries left`}>
        {"💜".repeat(Math.max(0, lives - guess.misses))}<span className="opacity-30 grayscale">{"💜".repeat(Math.min(lives, guess.misses))}</span>
      </p>
    </div>
  );
}

export function SecretWord({ state, names, canPlay, onMove }: BoardProps<SecretWordView>) {
  const [word, setWord] = useState("");
  const [hint, setHint] = useState("");
  if (!state.myWord) {
    return (
      <form className="space-y-3 max-w-sm mx-auto" onSubmit={(event) => { event.preventDefault(); onMove({ word, hint }); }}>
        <p className="text-center text-foreground">Hide a word for {names.them}, perhaps something only the two of you know.</p>
        <Input value={word} onChange={(e) => setWord(e.target.value)} maxLength={20} aria-label="Secret word" placeholder="Secret word (A to Z)"
          autoComplete="off" className="bg-input border-border text-foreground" data-testid="input-secret-word" />
        <Input value={hint} onChange={(e) => setHint(e.target.value)} maxLength={80} aria-label="Hint" placeholder="A small hint"
          autoComplete="off" className="bg-input border-border text-foreground" data-testid="input-secret-hint" />
        <Button type="submit" className={cn("w-full", main)} disabled={!canPlay || !word.trim() || !hint.trim()} data-testid="button-answer">Hide it</Button>
      </form>
    );
  }
  const { mine, theirs } = state;
  return (
    <div className="space-y-6">
      {mine ? (
        <>
          <Letters guess={mine} lives={state.lives} title={`Hint: ${mine.hint}`} />
          {state.answer && mine.letters.includes(null) && <p className="text-center text-foreground">The word was <b>{state.answer}</b></p>}
          {!mine.done && (
            <div className="grid grid-cols-7 sm:grid-cols-9 gap-1.5 max-w-md mx-auto">
              {[..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].map((letter) => (
                <button key={letter} type="button" className={cn(tile, "h-10 text-sm font-semibold text-foreground disabled:opacity-30")}
                  disabled={!canPlay || mine.guessed.includes(letter)} onClick={() => onMove({ letter })} data-testid={`letter-${letter}`}>
                  {letter}
                </button>
              ))}
            </div>
          )}
        </>
      ) : <Waiting name={names.them} />}
      {theirs && <Letters small guess={theirs} lives={state.lives} title={`${names.them} is guessing "${state.myWord}"`} />}
    </div>
  );
}
