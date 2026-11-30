import { expect, it } from 'vitest';
import { importPlan } from '../plan/claude.ts';
import { MemoryStore } from '../store/store.ts';
import { blockView } from './block.ts';
import { planWeek } from './cache.ts';
import { setWithoutWatch } from './links.ts';

const NOW = '2026-11-27T10:00:00.000Z';
const session = (id: string, date: string) => ({
  id,
  date,
  sport: 'course',
  role: 'fixe',
  titre: id,
  dureeMin: 30,
  corps: [],
});
const PLAN = {
  format: 'coach-chris.plan/v1',
  source: 'claude',
  generatedAt: '2026-11-20',
  block: {
    id: 'b',
    phase: 'Base',
    name: 'Base 1',
    start: '2026-11-23',
    end: '2026-12-06',
    objectif: 'Reprise',
  },
  routines: {},
  weeks: [
    { index: 1, start: '2026-11-23', sessions: [session('a', '2026-11-24'), session('b', '2026-11-26')] },
    { index: 2, start: '2026-11-30', sessions: [session('c', '2026-12-01')] },
  ],
};

it('bloc Claude en cours : avancement, séances faites, pas de bloc suivant (D185)', async () => {
  const store = new MemoryStore();
  await importPlan(store, PLAN, { now: NOW });
  await setWithoutWatch(store, '2026-11-23', '2026-11-23#0#a', '2026-11-24', NOW);
  const block = await blockView(store, await planWeek(store, '2026-11-23'), '2026-11-27');
  expect(block).toMatchObject({
    name: 'Base 1',
    phase: 'Base',
    objectif: 'Reprise',
    weekIndex: 1,
    weeks: 2,
    sessionsDone: 1,
    sessionsTotal: 3,
    runMinutes: 0,
    nextPlanned: false,
  });
  expect(block?.race).toBeUndefined();
  expect(await blockView(store, undefined, '2026-11-27')).toBeNull();
});
