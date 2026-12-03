/*
 * Organizer pairings (POST /tournament-events/:id/pairings/swap), over HTTP against a throwaway
 * schema: swap first-round opponents, move an entry into a bye, re-pair the semi-finals after the
 * quarter-finals, swap players between groups and knockout qualifiers; played and live matches
 * never change; validation and permissions.
 */
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestContext, TEST_OTP, type TestContext } from '../../../test/harness.js';

let ctx: TestContext;
let seq = 0;
const SLOW = 240_000;

interface Account {
  userId: string;
  token: string;
}
interface Fixture {
  id: string;
  round: number;
  position: number;
  roundName: string | null;
  status: string;
  stageType: string;
  groupId: string | null;
  entries: Array<{ id: string; name: string } | null>;
  placeholders: Array<string | null>;
  slotKinds: string[];
  winnerEntryId: string | null;
  nextFixtureId: string | null;
}
interface Event {
  id: string;
  status: string;
  entries: Array<{ id: string; name: string }>;
  fixtures: Fixture[];
  stages: Array<{ type: string; groups: Array<{ id: string; name: string; standings: Array<{ entryId: string; name: string }> | null }> }>;
}

async function register(name: string): Promise<Account> {
  seq += 1;
  const suffix = String(Date.now() % 1_000_000).padStart(6, '0') + String(seq).padStart(2, '0');
  const phone = `+9196${suffix}`;
  await request(ctx.app).post('/api/v1/auth/register/start').send({ phone, username: `p${suffix}` }).expect(200);
  const verify = await request(ctx.app).post('/api/v1/auth/register/verify').send({ phone, code: TEST_OTP }).expect(200);
  const res = await request(ctx.app)
    .post('/api/v1/auth/register/complete')
    .send({ username: `p${suffix}`, fullName: name, email: `p${suffix}@example.com`, password: 'Sprint2026', registrationToken: verify.body.data.registrationToken })
    .expect(201);
  return { userId: res.body.data.user.id, token: res.body.data.tokens.accessToken };
}

const as = (a: Account) => ({ Authorization: `Bearer ${a.token}` });

let alice: Account;
let bob: Account;

beforeAll(async () => {
  ctx = await createTestContext();
  [alice, bob] = await Promise.all([register('Alice Pairs'), register('Bob Pairs')]);
}, SLOW);

afterAll(async () => {
  await ctx?.cleanup();
});

/** A drawn category of seeded guest entries (name i+1 = seed i+1). */
async function setup(drawFormat: string, names: string[], drawConfig: object = {}): Promise<Event> {
  const t = (await request(ctx.app).post('/api/v1/tournaments').set(as(alice)).send({ name: `Pairings ${seq++}` }).expect(201)).body.data.tournament;
  const created = (
    await request(ctx.app).post(`/api/v1/tournaments/${t.id}/events`).set(as(alice)).send({ name: 'Open', sport: 'badminton', format: 'singles', drawFormat, drawConfig }).expect(201)
  ).body.data.event;
  await Promise.all(
    names.map((name, i) =>
      request(ctx.app)
        .post(`/api/v1/tournament-events/${created.id}/entries`)
        .set(as(alice))
        .send({ players: [{ guest: { displayName: name } }], seed: i + 1 })
        .expect(201),
    ),
  );
  return (await request(ctx.app).post(`/api/v1/tournament-events/${created.id}/draw`).set(as(alice)).send({ randomSeed: 11 }).expect(200)).body.data.event;
}

const swap = (eventId: string, body: object, who: Account | null = alice) => {
  const r = request(ctx.app).post(`/api/v1/tournament-events/${eventId}/pairings/swap`);
  return (who ? r.set(as(who)) : r).send(body);
};
const slots = (a: [Fixture, 1 | 2], b: [Fixture, 1 | 2]) => ({ slots: [{ fixtureId: a[0].id, slot: a[1] }, { fixtureId: b[0].id, slot: b[1] }] });
const get = async (eventId: string): Promise<Event> => (await request(ctx.app).get(`/api/v1/tournament-events/${eventId}`).set(as(alice)).expect(200)).body.data.event;
const names = (f: Fixture) => f.entries.map((x) => x?.name ?? null);
const fx = (e: Event, round: number, position: number, stage = 'knockout') => e.fixtures.find((f) => f.stageType === stage && f.round === round && f.position === position && f.roundName !== 'Play-in')!;
const byId = (e: Event, id: string) => e.fixtures.find((f) => f.id === id)!;
const entryId = (e: Event, name: string) => e.entries.find((x) => x.name === name)!.id;
const walkover = (fixtureId: string, winnerEntryId: string) => request(ctx.app).post(`/api/v1/fixtures/${fixtureId}/walkover`).set(as(alice)).send({ winnerEntryId, reason: 'walkover' }).expect(200);

describe('knockout pairings', () => {
  it(
    'swaps first-round opponents, flips sides, and moves an entry into a bye',
    async () => {
      const e = await setup('knockout', ['K1', 'K2', 'K3', 'K4', 'K5', 'K6']);
      const r1 = e.fixtures.filter((f) => f.round === 1).sort((a, b) => a.position - b.position);
      expect(r1.every((f) => f.slotKinds.every((k) => k === 'entry' || k === 'bye'))).toBe(true);
      const [p, q] = r1.filter((f) => f.status === 'ready');
      const [pBefore, qBefore] = [names(p!), names(q!)];

      const swapped = (await swap(e.id, slots([p!, 2], [q!, 2])).expect(200)).body.data.event as Event;
      expect(names(byId(swapped, p!.id))).toEqual([pBefore[0], qBefore[1]]);
      expect(names(byId(swapped, q!.id))).toEqual([qBefore[0], pBefore[1]]);

      const flipped = (await swap(e.id, slots([p!, 1], [p!, 2])).expect(200)).body.data.event as Event;
      expect(names(byId(flipped, p!.id))).toEqual([qBefore[1], pBefore[0]]);

      // K1 has a bye; give K1 an opponent instead, and the entry left alone gets the bye.
      const bye = r1.find((f) => f.status === 'bye' && names(f).includes('K1'))!;
      const byeSlot = (bye.slotKinds.indexOf('bye') + 1) as 1 | 2;
      const moved = (await swap(e.id, slots([bye, byeSlot], [byId(flipped, q!.id), 2])).expect(200)).body.data.event as Event;
      const nowPlaying = byId(moved, bye.id);
      expect(nowPlaying.status).toBe('ready');
      expect(names(nowPlaying)).toContain('K1');
      expect(names(nowPlaying)).toContain(pBefore[1]);
      const left = byId(moved, q!.id);
      expect(left).toMatchObject({ status: 'bye' });
      expect(left.winnerEntryId).toBe(entryId(moved, qBefore[0]!));
      // K1 no longer waits in round 2; the entry with the new bye does.
      const r2 = moved.fixtures.filter((f) => f.round === 2);
      expect(r2.some((f) => names(f).includes('K1'))).toBe(false);
      expect(r2.some((f) => names(f).includes(qBefore[0]!))).toBe(true);
    },
    SLOW,
  );

  it(
    're-pairs the semi-finals after the quarter-finals, keeps results, and refuses to touch played or live matches',
    async () => {
      const e = await setup('knockout', ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7', 'Q8']);
      const qfs = e.fixtures.filter((f) => f.round === 1).sort((a, b) => a.position - b.position);
      for (const f of qfs) await walkover(f.id, f.entries[0]!.id);
      const played = await get(e.id);
      const [sf1, sf2] = [fx(played, 2, 1), fx(played, 2, 2)];
      expect(sf1.slotKinds).toEqual(['winner', 'winner']);
      const [a, b] = [names(sf1), names(sf2)];

      const re = (await swap(e.id, slots([sf1, 2], [sf2, 1])).expect(200)).body.data.event as Event;
      expect(names(byId(re, sf1.id))).toEqual([a[0], b[0]]);
      expect(names(byId(re, sf2.id))).toEqual([a[1], b[1]]);
      // The quarter-finals keep their results and point at their new semi-final.
      expect(re.fixtures.filter((f) => f.round === 1).every((f) => f.status === 'completed')).toBe(true);
      const qf = re.fixtures.find((f) => f.round === 1 && f.winnerEntryId === entryId(re, b[0]!))!;
      expect(qf.nextFixtureId).toBe(sf1.id);

      // The winner of the new semi-final reaches the final.
      await walkover(sf1.id, entryId(re, b[0]!));
      const final = fx(await get(e.id), 3, 1);
      expect(names(final)).toContain(b[0]);

      // A played quarter-final can't change.
      const qfRes = await swap(e.id, slots([qfs[0]!, 1], [qfs[1]!, 1])).expect(409);
      expect(qfRes.body.error.code).toBe('DRAW_LOCKED');
      // Neither can a played semi-final, nor a winner moving back a round.
      expect((await swap(e.id, slots([sf1, 1], [sf2, 2])).expect(409)).body.error.code).toBe('DRAW_LOCKED');
      expect((await swap(e.id, slots([final, 1], [sf2, 1])).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    },
    SLOW,
  );

  it(
    'refuses to change a live match',
    async () => {
      const e = await setup('knockout', ['L1', 'L2', 'L3', 'L4']);
      const [m1, m2] = [fx(e, 1, 1), fx(e, 1, 2)];
      await request(ctx.app).post(`/api/v1/fixtures/${m1.id}/start`).set(as(alice)).send({}).expect(200);
      const res = await swap(e.id, slots([m1, 2], [m2, 2])).expect(409);
      expect(res.body.error.code).toBe('DRAW_LOCKED');
      expect(names(fx(await get(e.id), 1, 1))).toEqual(names(m1));
    },
    SLOW,
  );
});

describe('group pairings', () => {
  it(
    'moves players between groups before they play, swaps knockout qualifiers, and locks a player once they have played',
    async () => {
      const e = await setup('groups_knockout', ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'], { groupCount: 2, qualifiersPerGroup: 2 });
      const [ga, gb] = e.stages[0]!.groups;
      const inA = ga!.standings!.map((r) => r.name);
      const inB = gb!.standings!.map((r) => r.name);
      const [x, y] = [inA[0]!, inB[0]!];

      const moved = (await swap(e.id, { entries: [entryId(e, x), entryId(e, y)] }).expect(200)).body.data.event as Event;
      const [na, nb] = moved.stages[0]!.groups;
      expect(na!.standings!.map((r) => r.name).sort()).toEqual([y, ...inA.slice(1)].sort());
      expect(nb!.standings!.map((r) => r.name).sort()).toEqual([x, ...inB.slice(1)].sort());
      // Each group's matches now have the right players, and nobody plays outside their group.
      const groupNames = (g: string) => new Set(moved.fixtures.filter((f) => f.groupId === g).flatMap(names));
      expect([...groupNames(na!.id)].sort()).toEqual([y, ...inA.slice(1)].sort());
      expect([...groupNames(nb!.id)].sort()).toEqual([x, ...inB.slice(1)].sort());

      // Knockout: swap who group winners meet (A1 v B2 / B1 v A2 → A1 v A2 / B1 v B2).
      const ko = moved.fixtures.filter((f) => f.stageType === 'knockout' && f.round === 1).sort((a, b) => a.position - b.position);
      expect(ko.flatMap((f) => f.slotKinds)).toEqual(['group_rank', 'group_rank', 'group_rank', 'group_rank']);
      const before = ko.map((f) => f.placeholders);
      const kSwap = (await swap(e.id, slots([ko[0]!, 2], [ko[1]!, 2])).expect(200)).body.data.event as Event;
      const after = kSwap.fixtures.filter((f) => f.stageType === 'knockout' && f.round === 1).sort((a, b) => a.position - b.position);
      expect(after[0]!.placeholders).toEqual([before[0]![0], before[1]![1]]);
      expect(after[1]!.placeholders).toEqual([before[1]![0], before[0]![1]]);

      // Once y has played in group A they stay there.
      const yMatch = kSwap.fixtures.find((f) => f.groupId === na!.id && names(f).includes(y))!;
      await walkover(yMatch.id, entryId(kSwap, y));
      const locked = await swap(e.id, { entries: [entryId(e, y), entryId(e, inB[1]!)] }).expect(409);
      expect(locked.body.error.code).toBe('DRAW_LOCKED');

      // Same group, same entry, group matches through `slots`.
      expect((await swap(e.id, { entries: [entryId(e, inB[1]!), entryId(e, inB[2]!)] }).expect(400)).body.error.details.entries).toEqual([`Both are already in ${gb!.name}`]);
      await swap(e.id, { entries: [entryId(e, inB[1]!), entryId(e, inB[1]!)] }).expect(400);
      const groupFixtures = kSwap.fixtures.filter((f) => f.groupId === nb!.id);
      await swap(e.id, slots([groupFixtures[0]!, 1], [groupFixtures[1]!, 1])).expect(400);
    },
    SLOW,
  );
});

describe('validation and permissions', () => {
  it(
    'rejects bad bodies, strangers, undrawn and finished events, and fixtures from another category',
    async () => {
      const [e, other] = await Promise.all([setup('knockout', ['V1', 'V2', 'V3', 'V4']), setup('knockout', ['W1', 'W2'])]);
      const [m1, m2] = [fx(e, 1, 1), fx(e, 1, 2)];
      const ok = slots([m1, 2], [m2, 2]);

      await swap(e.id, {}).expect(400);
      await swap(e.id, { ...ok, entries: [e.entries[0]!.id, e.entries[1]!.id] }).expect(400);
      await swap(e.id, { slots: [{ fixtureId: m1.id, slot: 3 }, { fixtureId: m2.id, slot: 1 }] }).expect(400);
      await swap(e.id, { slots: [{ fixtureId: m1.id, slot: 1 }] }).expect(400);
      await swap(e.id, { slots: [{ fixtureId: 'nope', slot: 1 }, { fixtureId: m2.id, slot: 1 }] }).expect(400);
      expect((await swap(e.id, slots([m1, 1], [m1, 1])).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
      expect((await swap(e.id, slots([m1, 1], [fx(other, 1, 1), 1])).expect(400)).body.error.details.slots).toEqual(['Both matches must be in this category']);
      // Round robin knockout-only paths: entries in a knockout aren't in groups.
      expect((await swap(e.id, { entries: [e.entries[0]!.id, e.entries[1]!.id] }).expect(400)).body.error.details.entries).toEqual(['Both entries must be in a group of this category']);

      await swap(e.id, ok, null).expect(401);
      expect((await swap(e.id, ok, bob).expect(403)).body.error.code).toBe('NOT_ORGANIZER');
      expect((await swap('00000000-0000-4000-8000-000000000000', ok).expect(404)).body.error.code).toBe('EVENT_NOT_FOUND');

      // Nothing above changed the draw.
      const still = await get(e.id);
      expect(names(fx(still, 1, 1))).toEqual(names(m1));
      expect(names(fx(still, 1, 2))).toEqual(names(m2));

      // Not drawn yet.
      const reset = (await request(ctx.app).delete(`/api/v1/tournament-events/${other.id}/draw`).set(as(alice)).expect(200)).body.data.event as Event;
      expect((await swap(reset.id, ok).expect(409)).body.error.code).toBe('NOT_DRAWN');

      // Finished.
      await walkover(m1.id, m1.entries[0]!.id);
      await walkover(m2.id, m2.entries[0]!.id);
      const final = fx(await get(e.id), 2, 1);
      await walkover(final.id, final.entries[0]!.id);
      expect((await swap(e.id, slots([final, 1], [final, 2])).expect(409)).body.error.code).toBe('EVENT_FINISHED');
    },
    SLOW,
  );
});
