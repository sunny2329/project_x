import { byRating, initialOrder, suggestedSeeds } from './seeding';

const entry = (id: string, rating: number, seed: number | null = null, createdAt = '2026-12-01T10:00:00Z') => ({ id, rating, seed, createdAt }) as never;

describe('suggestedSeeds', () => {
  it('is a quarter of the draw rounded down to a power of two, at least 2', () => {
    expect(suggestedSeeds(0)).toBe(0);
    expect(suggestedSeeds(1)).toBe(0);
    expect(suggestedSeeds(2)).toBe(2);
    expect(suggestedSeeds(3)).toBe(2);
    expect(suggestedSeeds(8)).toBe(2);
    expect(suggestedSeeds(15)).toBe(2);
    expect(suggestedSeeds(16)).toBe(4);
    expect(suggestedSeeds(31)).toBe(4);
    expect(suggestedSeeds(32)).toBe(8);
    expect(suggestedSeeds(64)).toBe(16);
  });
});

describe('initialOrder', () => {
  it('lists saved seeds in order, closing gaps and skipping unseeded entries', () => {
    expect(initialOrder([])).toEqual([]);
    expect(initialOrder([entry('a', 1500), entry('b', 1500, 5), entry('c', 1500, 2), entry('d', 1500)])).toEqual(['c', 'b']);
  });
});

describe('byRating', () => {
  it('takes the top entries by rating, earlier entry first on a tie', () => {
    const list = [entry('low', 1400), entry('late', 1700, null, '2026-12-02T10:00:00Z'), entry('early', 1700, null, '2026-12-01T09:00:00Z'), entry('mid', 1600)];
    expect(byRating(list, 2)).toEqual(['early', 'late']);
    expect(byRating(list, 10)).toEqual(['early', 'late', 'mid', 'low']);
    expect(byRating(list, 0)).toEqual([]);
  });
  it('does not reorder the input', () => {
    const list = [entry('a', 1), entry('b', 2)];
    byRating(list, 2);
    expect(list.map((e: { id: string }) => e.id)).toEqual(['a', 'b']);
  });
});
