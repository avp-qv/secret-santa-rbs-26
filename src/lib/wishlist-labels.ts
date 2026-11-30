// Labels shared by the wishlist pages (client-safe copy of PRIORITIES).
export const PRIORITY_LABELS = { 1: "Would love", 2: "Nice to have", 3: "Just an idea" } as const;

export const PRIORITY_STYLES = {
  1: "bg-santa/10 text-santa",
  2: "bg-pine/10 text-pine",
  3: "bg-gold/20 text-ink",
} as const;

export type Priority = keyof typeof PRIORITY_LABELS;
