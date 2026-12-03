import type { EventDetail, FixtureView } from './types';

/** A place in a knockout fixture: side 1 or 2. */
export interface SlotPick {
  fixtureId: string;
  slot: 1 | 2;
}

/** Nobody has started or finished it, so the organizer can still change who plays in it. */
export function isOpen(f: FixtureView): boolean {
  return !f.match && f.status !== 'completed' && f.status !== 'live' && f.status !== 'cancelled';
}

/**
 * Whether two knockout places can be swapped, as far as the app can tell (the server has the last
 * word): both fixtures open and in the same bracket, two different places, and a winner (or loser)
 * of an earlier match only moving to the same or a later round.
 */
export function canSwapSlots(fixtures: FixtureView[], a: SlotPick, b: SlotPick): boolean {
  if (a.fixtureId === b.fixtureId && a.slot === b.slot) return false;
  const fa = fixtures.find((f) => f.id === a.fixtureId);
  const fb = fixtures.find((f) => f.id === b.fixtureId);
  if (!fa || !fb || fa.stageType !== 'knockout' || fb.stageId !== fa.stageId || !isOpen(fa) || !isOpen(fb)) return false;
  const moves = (from: FixtureView, slot: 1 | 2, to: FixtureView) => {
    const kind = from.slotKinds?.[slot - 1];
    return (kind !== 'winner' && kind !== 'loser') || to.round >= from.round;
  };
  return moves(fa, a.slot, fb) && moves(fb, b.slot, fa);
}

/** Entries that have started or finished a group match: they stay in their group. */
export function lockedInGroups(event: EventDetail): Set<string> {
  const locked = new Set<string>();
  for (const f of event.fixtures) {
    if (f.stageType !== 'round_robin' || isOpen(f)) continue;
    for (const e of f.entries) if (e) locked.add(e.id);
  }
  return locked;
}

/** Knockout fixtures by round, play-ins first, for the pairings editor. Byes with nobody in them are left out. */
export function bracketRounds(event: EventDetail): { round: number; name: string; fixtures: FixtureView[] }[] {
  const stage = [...event.stages].reverse().find((s) => s.type === 'knockout');
  if (!stage) return [];
  const fixtures = event.fixtures.filter((f) => f.stageId === stage.id && !(f.status === 'bye' && f.entries.every((e) => !e) && f.slotKinds?.every((k) => k === 'bye')));
  const rounds = [...new Set(fixtures.map((f) => f.round))].sort((a, b) => a - b);
  return rounds.map((round) => {
    const list = fixtures.filter((f) => f.round === round).sort((a, b) => a.position - b.position);
    return { round, name: list[0]?.roundName ?? `Round ${round}`, fixtures: list };
  });
}
