/** An egg hatches after four days, or after three when it is kept warm. */
export const HATCH_HOURS = 96;
export const HATCH_HOURS_WARMED = 72;
/** Each time it is warmed brings this day closer by some hours. */
export const WARM_HOURS = 4;
export const WARM_EVERY_HOURS = 8;

/** How a Nuvari changes as it is cared for. A full bond raises the level. */
export const PET_STAGES = [
  { name: "Seedling", level: 1, look: "Small petal ears and a seed star" },
  { name: "Bloom", level: 3, look: "Long ears and a ring of stardust around its body" },
  { name: "Radiant", level: 6, look: "Veil wings and a crown of crystals" },
] as const;

/** Index into PET_STAGES. */
export function petStage(level: number): number {
  return PET_STAGES.reduce((stage, { level: from }, i) => (level >= from ? i : stage), 0);
}

export interface Palette {
  name: string;
  /** Body colours from the head down. */
  top: string;
  middle: string;
  bottom: string;
  /** Ear tips, tail and seed star. */
  glow: string;
  /** Edge light, ring and galaxy arms. */
  accent: string;
}

const PALETTES: Palette[] = [
  { name: "Violet Dawn", top: "#b596ff", middle: "#8258f5", bottom: "#ff7cc6", glow: "#ffc4ec", accent: "#5fdcff" },
  { name: "Rose Nebula", top: "#ff9fd0", middle: "#f95fae", bottom: "#8d63ff", glow: "#ffe3a3", accent: "#c07dff" },
  { name: "Tidal Aurora", top: "#7fe9dc", middle: "#38aeea", bottom: "#7a66ff", glow: "#b9ffe6", accent: "#ff82d8" },
  { name: "Amber Comet", top: "#ffc07f", middle: "#ff8064", bottom: "#cf55bd", glow: "#ffeb94", accent: "#ff76a8" },
  { name: "Moon Milk", top: "#e3dcff", middle: "#a9b4ff", bottom: "#6d90ff", glow: "#d5f0ff", accent: "#a884ff" },
];

/** A number from 0 to 1 that is always the same for the same pet. */
export function seededRandom(seed: string) {
  let state = 2166136261;
  for (let i = 0; i < seed.length; i++) state = Math.imul(state ^ seed.charCodeAt(i), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), state | 1);
    state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
    return ((state ^ (state >>> 14)) >>> 0) / 4294967296;
  };
}

export const paletteFor = (petId: string) =>
  PALETTES[Math.floor(seededRandom(petId)() * PALETTES.length)];
