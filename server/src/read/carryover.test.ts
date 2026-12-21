import { expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { importPlan } from '../plan/claude.ts';
import { MemoryStore } from '../store/store.ts';
import { pk, type Sync } from '../sync/sync.ts';

const NOW = '2026-12-21T18:00:00.000Z';
const course = (id: string, date: string, dureeMin: number) => ({
  id,
  date,
  sport: 'course',
  role: 'fixe',
  titre: id === 'longue' ? 'Sortie longue' : 'Course facile',
  dureeMin,
  corps: [],
});
const PLAN = {
  format: 'coach-chris.plan/v1',
  source: 'claude',
  generatedAt: '2026-12-01',
  block: { id: 'b', phase: 'Base', name: 'Base 2', start: '2026-12-14', end: '2026-12-27' },
  routines: {},
  weeks: [
    {
      index: 1,
      start: '2026-12-14',
      sessions: [course('facile', '2026-12-16', 30), course('longue', '2026-12-20', 50)],
    },
    {
      index: 2,
      start: '2026-12-21',
      sessions: [course('facile2', '2026-12-23', 35), course('longue2', '2026-12-27', 55)],
    },
  ],
};

async function run(store: MemoryStore, id: string, startLocal: string, min: number) {
  const day = startLocal.slice(0, 10);
  await store.upsert('cache', {
    id,
    source: 'garmin',
    fetchedAt: NOW,
    schemaVersion: 1,
    pk: pk('activity', day),
    day,
    startLocal,
    type: 'running',
    durationS: min * 60,
  });
}

it('sortie du dimanche faite le lundi : rattachée à la semaine précédente, comptée dans sa revue (D206)', async () => {
  const store = new MemoryStore();
  await importPlan(store, PLAN, { now: NOW });
  await run(store, '100', '2026-12-16 18:00:00', 30); // course facile mercredi
  await run(store, '200', '2026-12-21 08:00:00', 52); // sortie longue du dimanche, faite lundi
  await run(store, '300', '2026-12-23 08:00:00', 30); // mercredi : trop tard pour un rattrapage
  const sync = { ensureFresh: async () => {} } as unknown as Sync;
  const app = buildApp({ store, sync, clock: { today: () => '2026-12-21', now: () => NOW } });
  const get = async (url: string) => (await app.inject({ method: 'GET', url })).json();

  // Semaine en cours : l'activité de lundi est hors plan et peut rattraper la sortie longue.
  let week = await get('/api/calendar/week?start=2026-12-21');
  expect(week.offPlan.map((a: { id: string }) => a.id)).toContain('200');
  expect(week.previousOpen.week).toBe('2026-12-14');
  expect(week.previousOpen.sessions.map((s: { name: string }) => s.name)).toEqual(['longue']);
  // Avant le rattrapage, la revue voit une séance fixe manquée.
  let review = await get('/api/review');
  expect(review.week).toBe('2026-12-14');
  expect(review.proposal.completion).toMatchObject({ fixedDone: 1, fixedTotal: 2 });

  const url = '/api/calendar/week/2026-12-14/links';
  const key = '2026-12-14#1#longue';
  const linked = await app.inject({ method: 'PUT', url, payload: { sessionKey: key, activityId: '200' } });
  expect(linked.statusCode).toBe(200);
  const longue = linked.json().sessions.find((s: { key: string }) => s.key === key);
  // Séance faite, affichée à son jour prévu (dimanche).
  expect(longue).toMatchObject({
    status: 'done',
    day: '2026-12-20',
    match: { activityId: '200', day: '2026-12-21' },
  });

  // La semaine en cours ne la compte plus : elle l'affiche comme prêtée.
  week = await get('/api/calendar/week?start=2026-12-21');
  expect(week.offPlan.map((a: { id: string }) => a.id)).not.toContain('200');
  expect(week.lent).toEqual([
    expect.objectContaining({ week: '2026-12-14', sessionKey: key, title: 'Sortie longue' }),
  ]);
  expect(week.sessions.some((s: { match?: { activityId?: string } }) => s.match?.activityId === '200')).toBe(
    false,
  );
  // La revue de la semaine précédente la compte : séances fixes faites, minutes courues.
  review = await get('/api/review');
  expect(review.proposal.completion).toMatchObject({ fixedDone: 2, fixedTotal: 2 });
  expect(review.proposal.volume.actual).toBe(82);

  // Carte Volume : 52 min comptées dans la semaine précédente, pas dans la semaine en cours.
  const vol = (await get('/api/today')).volume.weeks;
  expect(vol.at(-1)).toMatchObject({ start: '2026-12-21', run: 30 });
  expect(vol.at(-2)).toMatchObject({ start: '2026-12-14', run: 82 });

  // Mercredi : trop tard pour un rattrapage.
  expect(
    (
      await app.inject({
        method: 'PUT',
        url,
        payload: { sessionKey: '2026-12-14#0#facile', activityId: '300' },
      })
    ).statusCode,
  ).toBe(409);

  // Détacher : l'activité revient dans sa semaine.
  await app.inject({ method: 'DELETE', url: `${url}/${encodeURIComponent(key)}` });
  week = await get('/api/calendar/week?start=2026-12-21');
  expect(week.offPlan.map((a: { id: string }) => a.id)).toContain('200');
  expect(week.lent).toBeUndefined();
  await app.close();
});
