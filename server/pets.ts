import { HATCH_HOURS, HATCH_HOURS_WARMED, paletteFor, PET_STAGES, petStage, WARM_EVERY_HOURS, WARM_HOURS } from "@shared/pets";
import type { Pet, PetWithPartner, UserSummary } from "@shared/schema";
import type { PetAction } from "./ai";

export const PET_ACTIONS = ["feed", "play", "sleep", "exercise"] as const;

/** Care that the pet can't take right now. The message is shown to the carer. */
export class PetNotReady extends Error {}

const HOUR_MS = 60 * 60_000;
const START_BOND = 30;
const POORLY = 40;
const clamp = (value: number, lowest = 0) => Math.max(lowest, Math.min(100, value));

const EFFECTS: Record<PetAction, { happiness: number; energy: number; bond: number; health: number }> = {
  feed: { happiness: 10, energy: 15, bond: 0, health: 5 },
  play: { happiness: 15, energy: -10, bond: 5, health: 0 },
  sleep: { happiness: 0, energy: 25, bond: 0, health: 5 },
  exercise: { happiness: 8, energy: -15, bond: 3, health: 2 },
};

function moodFor(pet: { happiness: number; energy: number; health: number }, action?: PetAction): string {
  if (pet.health < POORLY) return "Poorly";
  if (pet.energy < 20) return "Tired";
  if (action === "sleep") return "Rested";
  if (pet.happiness >= 80) return "Joyful";
  if (pet.happiness >= 50) return "Happy";
  return pet.happiness >= 25 ? "Neutral" : "Lonely";
}

// ---- Egg ----

export const newEgg = (now = new Date()) => ({ hatchesAt: new Date(now.getTime() + HATCH_HOURS * HOUR_MS) });

/** Warming an egg brings the day it hatches a little closer. */
export function warmEgg(pet: Pet, now = new Date()): Partial<Pet> {
  if (!pet.hatchesAt) throw new PetNotReady(`${pet.name} has already hatched`);
  if (pet.hatchesAt <= now) throw new PetNotReady("The egg is ready to hatch!");
  const again = canWarmAt(pet);
  if (again && again > now) throw new PetNotReady("The egg is still cosy and warm. Come back a little later.");
  const earliest = pet.createdAt!.getTime() + HATCH_HOURS_WARMED * HOUR_MS;
  return {
    hatchesAt: new Date(Math.max(Math.min(earliest, pet.hatchesAt.getTime()), pet.hatchesAt.getTime() - WARM_HOURS * HOUR_MS)),
    lastWarmed: now,
  };
}

const canWarmAt = (pet: Pet) => pet.lastWarmed && new Date(pet.lastWarmed.getTime() + WARM_EVERY_HOURS * HOUR_MS);

export function hatchEgg(pet: Pet, name: string | undefined, now = new Date()): Partial<Pet> {
  if (!pet.hatchesAt) throw new PetNotReady(`${pet.name} has already hatched`);
  if (pet.hatchesAt > now) throw new PetNotReady("The egg isn't ready yet. Keep it warm!");
  return { hatchesAt: null, statsAt: now, happiness: 70, energy: 70, health: 100, mood: "Happy", ...(name && { name }) };
}

// ---- Care ----

const TICK_MS = 2 * HOUR_MS;
/** After this long nothing changes any more: a pet is never lost. */
const MOST_TICKS = 100;

/** The pet as it is now. It gets hungry, lonely and in the end poorly when nobody cares for it. */
export function agePet(pet: Pet, now = new Date()): Pet {
  if (pet.hatchesAt) return pet;
  const ticks = Math.floor((now.getTime() - pet.statsAt.getTime()) / TICK_MS);
  if (ticks <= 0) return pet;
  let [happiness, energy, health] = [pet.happiness ?? 50, pet.energy ?? 50, pet.health];
  for (let i = 0; i < Math.min(ticks, MOST_TICKS); i++) {
    happiness = Math.min(happiness, clamp(happiness - 2, 5));
    energy = Math.min(energy, clamp(energy - 1, 5));
    if (happiness < 30 || energy < 20) health = clamp(health - 2, 5);
    else if (happiness >= 50 && energy >= 40) health = clamp(health + 2);
  }
  return {
    ...pet, happiness, energy, health,
    mood: moodFor({ happiness, energy, health }),
    statsAt: new Date(pet.statsAt.getTime() + ticks * TICK_MS),
  };
}

/** Whether both carers looked after the pet within the last day. */
export const caredTogether = (pet: Pet, now = new Date()) =>
  [pet.ownerCaredAt, pet.partnerCaredAt].every((at) => at && now.getTime() - at.getTime() < 24 * HOUR_MS);

/** A full bond raises the pet's level, and the bond starts growing again. */
export function careFor(current: Pet, action: PetAction, carerId: string, now = new Date()): Partial<Pet> {
  if (current.hatchesAt) throw new PetNotReady("Your pet is still in its egg. Keep it warm!");
  const pet = agePet(current, now);
  const effect = EFFECTS[action];
  const strength = pet.energy ?? 50;
  if (effect.energy < 0 && strength < 10) {
    throw new PetNotReady(`${pet.name} is too tired to ${action}. Let it sleep or eat first.`);
  }
  const caredAt = carerId === pet.userId ? { ownerCaredAt: now } : { partnerCaredAt: now };
  const together = pet.coCarerId !== null && caredTogether({ ...pet, ...caredAt }, now);
  const happiness = clamp((pet.happiness ?? 50) + effect.happiness);
  const energy = clamp(strength + effect.energy);
  const health = clamp(pet.health + effect.health);
  // A poorly pet gets well before it grows, and two people who care help it grow faster.
  const growth = health < POORLY ? 0 : Math.ceil(effect.bond * (together ? 1.5 : 1));
  const bond = clamp((pet.bond ?? START_BOND) + growth);
  const levelUp = bond >= 100;
  return {
    happiness,
    energy,
    health,
    bond: levelUp ? START_BOND : bond,
    level: (pet.level ?? 1) + (levelUp ? 1 : 0),
    mood: moodFor({ happiness, energy, health }, action),
    statsAt: pet.statsAt,
    ...caredAt,
    ...(action === "feed" && { lastFed: now }),
    ...(action === "play" && { lastPlayed: now }),
  };
}

export function viewPet(stored: Pet, coCarePartner: UserSummary | null, now = new Date()): PetWithPartner {
  const pet = agePet(stored, now);
  return {
    ...pet,
    coCarePartner,
    egg: pet.hatchesAt && { ready: pet.hatchesAt <= now, canWarmAt: canWarmAt(pet) },
    togetherBonus: pet.coCarerId !== null && caredTogether(pet, now),
  };
}

/** What the assistant is told about someone's pet. */
export function petFacts(stored: Pet) {
  if (stored.hatchesAt) {
    const hours = Math.max(0, Math.ceil((stored.hatchesAt.getTime() - Date.now()) / HOUR_MS));
    return {
      species: stored.species, form: "Egg", shared: stored.coCarerId !== null,
      hatches: hours ? `in about ${hours} hours` : "now, when they tap it on My Pet",
    };
  }
  const pet = agePet(stored);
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
    health: pet.health,
    mood: pet.mood,
    shared: pet.coCarerId !== null,
  };
}
