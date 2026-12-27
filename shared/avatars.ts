/** Pictures to choose from when someone doesn't want to use a photo. */
export const AVATARS = [
  { emoji: "🧑‍🚀", from: "#6d5dfc", to: "#c86dd7" },
  { emoji: "👩‍🚀", from: "#ff7eb3", to: "#8b5cf6" },
  { emoji: "🦊", from: "#ff9a5a", to: "#d6336c" },
  { emoji: "🐼", from: "#5eead4", to: "#3b82f6" },
  { emoji: "🐱", from: "#fbbf24", to: "#ec4899" },
  { emoji: "🐻", from: "#c084fc", to: "#7c3aed" },
  { emoji: "🐰", from: "#f9a8d4", to: "#a78bfa" },
  { emoji: "🦄", from: "#a5b4fc", to: "#f472b6" },
  { emoji: "🌙", from: "#1e3a8a", to: "#7c3aed" },
  { emoji: "🪐", from: "#f59e0b", to: "#7c3aed" },
  { emoji: "🌸", from: "#fda4af", to: "#c026d3" },
  { emoji: "💜", from: "#4c1d95", to: "#ec4899" },
] as const;

/** A profile picture is stored as "preset:3" or "photo:<version>". */
export const presetOf = (avatar: string | null) => {
  const index = avatar?.startsWith("preset:") ? Number(avatar.slice(7)) : NaN;
  return AVATARS[index] ?? null;
};
