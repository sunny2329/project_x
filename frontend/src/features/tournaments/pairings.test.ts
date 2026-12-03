import { bracketRounds, canSwapSlots, isOpen, lockedInGroups } from './pairings';
import type { EventDetail, FixtureView } from './types';

const fixture = (id: string, over: Partial<FixtureView> = {}): FixtureView =>
  ({
    id,
    stageId: 'ko',
    stageType: 'knockout',
    groupId: null,
    round: 1,
    position: 1,
    roundName: 'Semi-final',
    status: 'ready',
    entries: [
      { id: `${id}-a`, name: 'A' },
      { id: `${id}-b`, name: 'B' },
    ],
    slotKinds: ['entry', 'entry'],
    match: null,
    ...over,
  }) as FixtureView;

describe('isOpen', () => {
  it('is open until a match starts', () => {
    expect(isOpen(fixture('f'))).toBe(true);
    expect(isOpen(fixture('f', { status: 'pending' }))).toBe(true);
    expect(isOpen(fixture('f', { status: 'bye' }))).toBe(true);
    expect(isOpen(fixture('f', { status: 'live' }))).toBe(false);
    expect(isOpen(fixture('f', { status: 'completed' }))).toBe(false);
    expect(isOpen(fixture('f', { status: 'cancelled' }))).toBe(false);
    expect(isOpen(fixture('f', { match: { id: 'm' } as FixtureView['match'] }))).toBe(false);
  });
});

describe('canSwapSlots', () => {
  const r1a = fixture('r1a');
  const r1b = fixture('r1b', { position: 2 });
  const r2 = fixture('r2', { round: 2, roundName: 'Final', status: 'pending', entries: [null, null], slotKinds: ['winner', 'winner'] });
  const r2b = fixture('r2b', { round: 2, position: 2, status: 'pending', entries: [null, null], slotKinds: ['winner', 'winner'] });
  const all = [r1a, r1b, r2, r2b];

  it('allows entries anywhere open in the same bracket, and flipping sides', () => {
    expect(canSwapSlots(all, { fixtureId: 'r1a', slot: 2 }, { fixtureId: 'r1b', slot: 1 })).toBe(true);
    expect(canSwapSlots(all, { fixtureId: 'r1a', slot: 1 }, { fixtureId: 'r1a', slot: 2 })).toBe(true);
  });

  it('refuses the same place, unknown, played, live or other-bracket fixtures', () => {
    expect(canSwapSlots(all, { fixtureId: 'r1a', slot: 1 }, { fixtureId: 'r1a', slot: 1 })).toBe(false);
    expect(canSwapSlots(all, { fixtureId: 'r1a', slot: 1 }, { fixtureId: 'nope', slot: 1 })).toBe(false);
    const played = fixture('p', { status: 'completed' });
    const live = fixture('l', { status: 'live' });
    const other = fixture('o', { stageId: 'other' });
    const group = fixture('g', { stageType: 'round_robin', stageId: 'ko' });
    for (const f of [played, live, other]) expect(canSwapSlots([...all, f], { fixtureId: 'r1a', slot: 1 }, { fixtureId: f.id, slot: 1 })).toBe(false);
    expect(canSwapSlots([group, r1a], { fixtureId: 'g', slot: 1 }, { fixtureId: 'r1a', slot: 1 })).toBe(false);
  });

  it('moves a winner only within its round or later', () => {
    expect(canSwapSlots(all, { fixtureId: 'r2', slot: 2 }, { fixtureId: 'r2b', slot: 1 })).toBe(true);
    expect(canSwapSlots(all, { fixtureId: 'r2', slot: 1 }, { fixtureId: 'r1a', slot: 1 })).toBe(false);
    expect(canSwapSlots(all, { fixtureId: 'r1a', slot: 1 }, { fixtureId: 'r2', slot: 1 })).toBe(false);
  });
});

describe('lockedInGroups', () => {
  it('locks entries with a started or finished group match', () => {
    const event = {
      fixtures: [
        fixture('g1', { stageType: 'round_robin', status: 'completed' }),
        fixture('g2', { stageType: 'round_robin', status: 'ready' }),
        fixture('k1', { status: 'completed' }),
      ],
    } as EventDetail;
    expect([...lockedInGroups(event)].sort()).toEqual(['g1-a', 'g1-b']);
  });
});

describe('bracketRounds', () => {
  it('groups the last knockout stage by round, play-ins first, without empty byes', () => {
    const event = {
      stages: [{ id: 'ko', type: 'knockout' }],
      fixtures: [
        fixture('f', { round: 2, roundName: 'Final' }),
        fixture('s2', { position: 2 }),
        fixture('s1'),
        fixture('pi', { round: 0, roundName: 'Play-in' }),
        fixture('empty', { position: 3, status: 'bye', entries: [null, null], slotKinds: ['bye', 'bye'] }),
      ],
    } as unknown as EventDetail;
    expect(bracketRounds(event).map((r) => [r.name, r.fixtures.map((f) => f.id)])).toEqual([
      ['Play-in', ['pi']],
      ['Semi-final', ['s1', 's2']],
      ['Final', ['f']],
    ]);
    expect(bracketRounds({ stages: [], fixtures: [] } as unknown as EventDetail)).toEqual([]);
  });
});
