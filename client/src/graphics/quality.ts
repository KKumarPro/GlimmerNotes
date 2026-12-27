import type { EffectSettings } from "./effects";

export interface Quality extends EffectSettings {
  name: string;
  shadows: boolean;
  /** Width of the reflection in pixels, or 0 for none. */
  mirror: number;
  /** Layers that the fur is made of. */
  fur: number;
  /** Share of the floating particles, from 0 to 1. */
  particles: number;
}

export const QUALITIES: Quality[] = [
  { name: "Low", scale: 0.75, samples: 2, rays: false, motionBlur: false, shadows: false, mirror: 0, fur: 4, particles: 0.25 },
  { name: "Medium", scale: 0.85, samples: 2, rays: true, motionBlur: false, shadows: true, mirror: 0, fur: 7, particles: 0.5 },
  { name: "High", scale: 1, samples: 2, rays: true, motionBlur: true, shadows: true, mirror: 384, fur: 12, particles: 0.8 },
  { name: "Ultra", scale: 1, samples: 4, rays: true, motionBlur: true, shadows: true, mirror: 768, fur: 24, particles: 1 },
];

export type GraphicsChoice = "auto" | 0 | 1 | 2 | 3;

const KEY = "glimmer-graphics";
const listeners = new Set<() => void>();
let current: GraphicsChoice | undefined;

function savedChoice(): GraphicsChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved !== null && /^[0-3]$/.test(saved) ? (Number(saved) as GraphicsChoice) : "auto";
  } catch {
    return "auto"; // Some browsers forbid storage in private windows.
  }
}

export const graphicsChoice = () => (current ??= savedChoice());

export function setGraphicsChoice(choice: GraphicsChoice) {
  current = choice;
  try {
    if (choice === "auto") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, String(choice));
  } catch { /* It then only lasts until the page is closed. */ }
  listeners.forEach((listener) => listener());
}

export function onGraphicsChoice(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

const WARM_UP = 3;
const SAMPLES = 5;
/** A frame may take this long while choosing, which leaves room for the rest of the page. */
const TARGET_MS = 16;
const TOO_SLOW_MS = 26;
const CHECK_EVERY = 900;

/**
 * Picks the best quality that this device draws smoothly. It times the drawing
 * itself, because browsers slow the frames of pages for other reasons too.
 */
export class QualityPicker {
  level: number;
  private frame = 0;
  private times: number[] = [];
  private settled: boolean;
  /** How often each level turned out to be too slow. */
  private readonly failures = QUALITIES.map(() => 0);

  constructor(private readonly choice: GraphicsChoice, private readonly start: number) {
    this.level = choice === "auto" ? start : choice;
    this.settled = choice !== "auto";
  }

  /** Whether the time of the next frame is needed. */
  get measuring() {
    if (this.choice !== "auto") return false;
    return this.settled ? this.frame % CHECK_EVERY >= CHECK_EVERY - SAMPLES : this.frame >= WARM_UP;
  }

  /** Call after every frame. Returns true when the level has changed. */
  next(milliseconds: number | null): boolean {
    this.frame += 1;
    if (milliseconds === null) return false;
    this.times.push(milliseconds);
    if (this.times.length < SAMPLES) return false;
    const middle = this.times.sort((a, b) => a - b)[SAMPLES >> 1];
    this.times = [];
    this.frame = 0;
    if (middle > (this.settled ? TOO_SLOW_MS : TARGET_MS) && this.level > 0) {
      this.failures[this.level] += 1;
      this.level -= 1;
      this.settled = false;
      return true;
    }
    // The device may only have been busy for a moment, so a level gets a second chance.
    if (this.settled && middle < TARGET_MS * 0.65 && this.level < this.start && this.failures[this.level + 1] < 2) {
      this.level += 1;
      this.settled = false;
      return true;
    }
    this.settled = true;
    return false;
  }
}
