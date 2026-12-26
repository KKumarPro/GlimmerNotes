import { logError } from "./log";

// Groq and Gemini both speak the OpenAI chat format, so one small client covers
// them. Models are tried in order until one answers.

export interface Model {
  name: string;
  url: string;
  apiKey: string;
  model: string;
  /** Extra request fields that only this model understands. */
  options?: Record<string, unknown>;
}

export interface Prompt {
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  maxTokens: number;
}

const ATTEMPT_MS = 8_000;
const TOTAL_MS = 18_000;
const FAILURES_BEFORE_PAUSE = 3;
const PAUSE_MS = 60_000;
const MAX_PAUSE_MS = 60 * 60_000;

class ModelError extends Error {
  constructor(message: string, readonly pauseMs = 0) {
    super(message);
  }
}

async function ask(model: Model, prompt: Prompt, timeoutMs: number): Promise<string> {
  const res = await fetch(model.url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${model.apiKey}` },
    body: JSON.stringify({
      model: model.model,
      messages: [{ role: "system", content: prompt.system }, ...prompt.messages],
      max_tokens: prompt.maxTokens,
      ...model.options,
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    const detail = `${res.status} ${(await res.text()).slice(0, 300)}`;
    if (res.status === 429) {
      const seconds = Number(res.headers.get("retry-after")) || 60;
      throw new ModelError(detail, Math.min(seconds * 1000, MAX_PAUSE_MS));
    }
    // A rejected key will not fix itself, so don't ask again for a while.
    throw new ModelError(detail, res.status === 401 || res.status === 403 ? MAX_PAUSE_MS : 0);
  }
  const data = await res.json() as { choices?: { message?: { content?: string } }[] };
  const text = data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new ModelError("Empty answer");
  return text;
}

/**
 * Returns a function that answers a prompt, or gives null when no model can.
 * A model that hits its limit or keeps failing is skipped for a while, so
 * people don't wait for it (a circuit breaker).
 */
export function createLlm(models: Model[]) {
  const state = models.map((model) => ({ model, failures: 0, pausedUntil: 0 }));

  return async function generate(prompt: Prompt): Promise<string | null> {
    const deadline = Date.now() + TOTAL_MS;
    for (const entry of state) {
      const now = Date.now();
      if (entry.pausedUntil > now) continue;
      if (deadline - now < 1000) break;
      try {
        const text = await ask(entry.model, prompt, Math.min(ATTEMPT_MS, deadline - now));
        entry.failures = 0;
        return text;
      } catch (error) {
        entry.failures += 1;
        let pauseMs = error instanceof ModelError ? error.pauseMs : 0;
        if (!pauseMs && entry.failures >= FAILURES_BEFORE_PAUSE) pauseMs = PAUSE_MS;
        if (pauseMs) {
          entry.pausedUntil = Date.now() + pauseMs;
          entry.failures = 0;
        }
        logError("AI model failed", error, { model: entry.model.name, pausedSeconds: Math.round(pauseMs / 1000) });
      }
    }
    return null;
  };
}
