/** How a Nuvari changes as it is cared for. A full bond raises the level. */
export const PET_STAGES = [
  { name: "Seedling", level: 1, look: "Small petal ears and a seed star" },
  { name: "Bloom", level: 3, look: "Long ears and a ring of stardust" },
  { name: "Radiant", level: 6, look: "Veil wings and a crown of crystals" },
] as const;

/** Index into PET_STAGES. */
export function petStage(level: number): number {
  return PET_STAGES.reduce((stage, { level: from }, i) => (level >= from ? i : stage), 0);
}
