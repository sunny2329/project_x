/*
 * Manual seeding before the draw (PUT /tournament-events/:id/seeds), over HTTP against a throwaway
 * schema: set, swap and clear seeds in one call; the draw preview uses them; validation,
 * permissions and the "fixed once drawn" rule.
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
interface Entry {
  id: string;
  name: string;
  status: string;
  seed: number | null;
}
interface Event {
  id: string;
  entries: Entry[];
}
interface PreviewFixture {
  round: number;
  position: number;
  slots: string[];
  seeds: (number | null)[];
}

async function register(name: string): Promise<Account> {
  seq += 1;
  const suffix = String(Date.now() % 1_000_000).padStart(6, '0') + String(seq).padStart(2, '0');
  const phone = `+9197${suffix}`;
  await request(ctx.app).post('/api/v1/auth/register/start').send({ phone, username: `s${suffix}` }).expect(200);
  const verify = await request(ctx.app).post('/api/v1/auth/register/verify').send({ phone, code: TEST_OTP }).expect(200);
  const res = await request(ctx.app)
    .post('/api/v1/auth/register/complete')
    .send({ username: `s${suffix}`, fullName: name, email: `s${suffix}@example.com`, password: 'Sprint2026', registrationToken: verify.body.data.registrationToken })
    .expect(201);
  return { userId: res.body.data.user.id, token: res.body.data.tokens.accessToken };
}

const as = (a: Account) => ({ Authorization: `Bearer ${a.token}` });

let alice: Account;
let bob: Account;

beforeAll(async () => {
  ctx = await createTestContext();
  [alice, bob] = await Promise.all([register('Alice Seeds'), register('Bob Seeds')]);
}, SLOW);

afterAll(async () => {
  await ctx?.cleanup();
});

/** A knockout category with approved guest entries, not drawn yet. */
async function setup(names: string[]): Promise<Event> {
  const t = (await request(ctx.app).post('/api/v1/tournaments').set(as(alice)).send({ name: `Seeding ${seq++}` }).expect(201)).body.data.tournament;
  const created = (
    await request(ctx.app).post(`/api/v1/tournaments/${t.id}/events`).set(as(alice)).send({ name: 'Open', sport: 'badminton', format: 'singles', drawFormat: 'knockout', drawConfig: {} }).expect(201)
  ).body.data.event;
  await Promise.all(names.map((name) => request(ctx.app).post(`/api/v1/tournament-events/${created.id}/entries`).set(as(alice)).send({ players: [{ guest: { displayName: name } }] }).expect(201)));
  return (await request(ctx.app).get(`/api/v1/tournament-events/${created.id}`).set(as(alice)).expect(200)).body.data.event;
}

const put = (eventId: string, seeds: { entryId: string; seed: number }[], who: Account | null = alice) => {
  const r = request(ctx.app).put(`/api/v1/tournament-events/${eventId}/seeds`);
  return (who ? r.set(as(who)) : r).send({ seeds });
};
const id = (e: Event, name: string) => e.entries.find((x) => x.name === name)!.id;
const seedsOf = (e: Event) => Object.fromEntries(e.entries.map((x) => [x.name, x.seed]));

describe('manual seeding', () => {
  it(
    'sets, swaps and clears seeds in one call each, and the preview keeps seeds 1 and 2 apart',
    async () => {
      const e = await setup(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8']);

      const first = (await put(e.id, [
        { entryId: id(e, 'P3'), seed: 1 },
        { entryId: id(e, 'P5'), seed: 2 },
      ]).expect(200)).body.data.event as Event;
      expect(seedsOf(first)).toMatchObject({ P3: 1, P5: 2, P1: null, P8: null });

      // Swapping 1 and 2 would clash one entry at a time; a full replace does not.
      const swapped = (await put(e.id, [
        { entryId: id(e, 'P5'), seed: 1 },
        { entryId: id(e, 'P3'), seed: 2 },
        { entryId: id(e, 'P8'), seed: 3 },
      ]).expect(200)).body.data.event as Event;
      expect(seedsOf(swapped)).toMatchObject({ P5: 1, P3: 2, P8: 3, P1: null });

      const preview = (await request(ctx.app).post(`/api/v1/tournament-events/${e.id}/draw`).set(as(alice)).send({ preview: true, randomSeed: 7 }).expect(200)).body.data;
      const round1 = (preview.preview[0].fixtures as PreviewFixture[]).filter((f) => f.round === 1).sort((a, b) => a.position - b.position);
      expect(round1).toHaveLength(4);
      expect(round1[0]!.slots[0]).toBe('P5');
      expect(round1[0]!.seeds[0]).toBe(1);
      expect(round1[3]!.slots.concat(round1[2]!.slots)).toContain('P3');

      // Leaving an entry out unseeds it; an empty list clears everything.
      const fewer = (await put(e.id, [{ entryId: id(e, 'P8'), seed: 1 }]).expect(200)).body.data.event as Event;
      expect(seedsOf(fewer)).toMatchObject({ P8: 1, P5: null, P3: null });
      const cleared = (await put(e.id, []).expect(200)).body.data.event as Event;
      expect(cleared.entries.every((x) => x.seed === null)).toBe(true);
    },
    SLOW,
  );

  it(
    'rejects bad input, other categories’ and unapproved entries, strangers and a made draw',
    async () => {
      const [e, other] = await Promise.all([setup(['A1', 'A2', 'A3']), setup(['O1', 'O2'])]);
      const a1 = id(e, 'A1');
      const a2 = id(e, 'A2');

      expect((await put(e.id, [{ entryId: a1, seed: 1 }, { entryId: a2, seed: 1 }]).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
      await put(e.id, [{ entryId: a1, seed: 1 }, { entryId: a1, seed: 2 }]).expect(400);
      await put(e.id, [{ entryId: a1, seed: 0 }]).expect(400);
      await put(e.id, [{ entryId: a1, seed: 513 }]).expect(400);
      await put(e.id, [{ entryId: 'not-a-uuid', seed: 1 }]).expect(400);
      await request(ctx.app).put(`/api/v1/tournament-events/${e.id}/seeds`).set(as(alice)).send({}).expect(400);

      const foreign = await put(e.id, [{ entryId: id(other, 'O1'), seed: 1 }]).expect(400);
      expect(foreign.body.error.details.seeds).toEqual(['Every seeded entry must be in this category']);

      await request(ctx.app).patch(`/api/v1/entries/${a2}`).set(as(alice)).send({ status: 'withdrawn' }).expect(200);
      const withdrawn = await put(e.id, [{ entryId: a2, seed: 1 }]).expect(400);
      expect(withdrawn.body.error.details.seeds).toEqual(['Only approved entries can be seeded']);

      await put(e.id, [{ entryId: a1, seed: 1 }], null).expect(401);
      expect((await put(e.id, [{ entryId: a1, seed: 1 }], bob).expect(403)).body.error.code).toBe('NOT_ORGANIZER');
      expect((await put('00000000-0000-4000-8000-000000000000', []).expect(404)).body.error.code).toBe('EVENT_NOT_FOUND');

      // Nothing above changed a seed.
      const still = (await request(ctx.app).get(`/api/v1/tournament-events/${e.id}`).set(as(alice)).expect(200)).body.data.event as Event;
      expect(still.entries.every((x) => x.seed === null)).toBe(true);

      await request(ctx.app).post(`/api/v1/tournament-events/${e.id}/draw`).set(as(alice)).send({ randomSeed: 3 }).expect(200);
      expect((await put(e.id, [{ entryId: a1, seed: 1 }]).expect(409)).body.error.code).toBe('ALREADY_DRAWN');
    },
    SLOW,
  );
});
