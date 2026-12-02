import type { EntryView } from './types';

/** Usual seed count: a quarter of the draw rounded down to a power of two (16 → 4, 32 → 8), at least 2. */
export function suggestedSeeds(entries: number): number {
  if (entries < 2) return 0;
  let n = 2;
  while (n * 2 <= entries / 4) n *= 2;
  return Math.min(n, entries);
}

/** Current seed order from the entries: seed 1 first; seeds with gaps close up. */
export function initialOrder(entries: EntryView[]): string[] {
  return entries
    .filter((e) => e.seed !== null)
    .sort((a, b) => a.seed! - b.seed!)
    .map((e) => e.id);
}

/** Top `count` entries by rating (ties by who entered first). */
export function byRating(entries: EntryView[], count: number): string[] {
  return [...entries]
    .sort((a, b) => b.rating - a.rating || a.createdAt.localeCompare(b.createdAt))
    .slice(0, count)
    .map((e) => e.id);
}
