import { paletteFor, PET_STAGES, petStage } from "@shared/pets";
import type { Pet } from "@shared/schema";
import type { PetAction } from "./ai";

export const PET_ACTIONS = ["feed", "play", "sleep", "exercise"] as const;

const START_BOND = 30;
const clamp = (value: number) => Math.max(0, Math.min(100, value));

const EFFECTS: Record<PetAction, { happiness: number; energy: number; bond: number }> = {
  feed: { happiness: 10, energy: 15, bond: 0 },
  play: { happiness: 15, energy: -10, bond: 5 },
  sleep: { happiness: 0, energy: 25, bond: 0 },
  exercise: { happiness: 8, energy: -15, bond: 3 },
};

function moodFor(action: PetAction, happiness: number, energy: number): string {
  if (energy < 20) return "Tired";
  if (action === "sleep") return "Rested";
  if (happiness >= 80) return "Joyful";
  return happiness >= 50 ? "Happy" : "Neutral";
}

/** A full bond raises the pet's level, and the bond starts growing again. */
export function careFor(pet: Pet, action: PetAction): Partial<Pet> {
  const effect = EFFECTS[action];
  const happiness = clamp((pet.happiness ?? 50) + effect.happiness);
  const energy = clamp((pet.energy ?? 50) + effect.energy);
  const bond = clamp((pet.bond ?? START_BOND) + effect.bond);
  const levelUp = bond >= 100;
  return {
    happiness,
    energy,
    bond: levelUp ? START_BOND : bond,
    level: (pet.level ?? 1) + (levelUp ? 1 : 0),
    mood: moodFor(action, happiness, energy),
    ...(action === "feed" && { lastFed: new Date() }),
    ...(action === "play" && { lastPlayed: new Date() }),
  };
}

/** What the assistant is told about someone's pet. */
export function petFacts(pet: Pet) {
  const level = pet.level ?? 1;
  const stage = petStage(level);
  const next = PET_STAGES[stage + 1];
  return {
    name: pet.name,
    species: pet.species,
    form: PET_STAGES[stage].name,
    nextForm: next ? `${next.name} at level ${next.level}` : "none, fully grown",
    colours: paletteFor(pet.id).name,
    level,
    happiness: pet.happiness,
    energy: pet.energy,
    bond: pet.bond,
    mood: pet.mood,
    shared: pet.coCarerId !== null,
  };
}
