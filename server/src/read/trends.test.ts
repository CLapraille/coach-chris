import { expect, it } from 'vitest';
import { buildApp } from '../app.ts';
import { MemoryStore } from '../store/store.ts';
import { pk, type Sync } from '../sync/sync.ts';

const NOW = '2026-11-27T10:00:00.000Z';

it('tendances : douleur, minutes courues, dénivelé et allure par semaine (D196)', async () => {
  const store = new MemoryStore();
  const doc = { source: 'garmin' as const, fetchedAt: NOW, schemaVersion: 1 };
  const run = {
    startLocal: '2026-11-25 18:00:00',
    type: 'trail_running',
    durationS: 2400,
    elevationGainM: 250,
  };
  await store.upsert('cache', {
    ...doc,
    id: '1',
    pk: pk('activity', '2026-11-25'),
    day: '2026-11-25',
    ...run,
  });
  await store.upsert('cache', {
    ...doc,
    id: '1',
    pk: pk('detail', '2026-11-25'),
    detail: {
      id: '1',
      ...run,
      zones: [],
      laps: [
        { n: 1, durationS: 600, movingS: 600, avgHr: 120, avgCadence: 110, distanceM: 1000 },
        { n: 2, durationS: 1800, movingS: 1800, avgHr: 148, avgCadence: 162, distanceM: 5000 },
      ],
    },
  });
  const sync = { ensureFresh: async () => {} } as unknown as Sync;
  const app = buildApp({ store, sync, clock: { today: () => '2026-11-27', now: () => NOW } });
  for (const [date, foot] of [
    ['2026-11-24', 2],
    ['2026-11-26', 4],
  ] as const) {
    await app.inject({ method: 'PUT', url: `/api/checkins/${date}`, payload: { foot } });
  }
  const t = (await app.inject({ method: 'GET', url: '/api/trends?weeks=4' })).json();
  expect(t.weeks).toHaveLength(4);
  expect(t.weeks.at(-1)).toEqual({
    monday: '2026-11-23',
    runMin: 30,
    dPlusM: 250,
    foot: { avg: 3, max: 4, days: 2 },
    shinMax: null,
    aerobic: { paceSPerKm: 360, avgHr: 148, km: 5 },
  });
  expect(t.weeks[0]).toMatchObject({ runMin: 0, aerobic: null, foot: { days: 0 } });
  expect(t).toMatchObject({ hrCap: 151, painLimit: 3, shoes: null });
  expect((await app.inject({ method: 'GET', url: '/api/trends?weeks=99' })).statusCode).toBe(400);
  await app.close();
});
