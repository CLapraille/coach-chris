import { expect, it } from 'vitest';
import type { McpCaller } from '../mcp/client.ts';
import { importPlan } from '../plan/claude.ts';
import { setWithoutWatch } from '../read/links.ts';
import { planWeek } from '../read/cache.ts';
import { weekData } from '../read/week.ts';
import { MemoryStore } from '../store/store.ts';
import { pk } from '../sync/sync.ts';
import { logStrengthToGarmin, planLogStatus } from './autolog.ts';

const NOW = '2026-12-24T10:00:00.000Z';
const clock = { today: () => '2026-12-24', now: () => NOW };
const session = (id: string, date: string, sport: string, titre: string) => ({
  id,
  date,
  sport,
  role: 'fixe',
  titre,
  dureeMin: 30,
  corps: [],
});
const PLAN = {
  format: 'coach-chris.plan/v1',
  source: 'claude',
  generatedAt: '2026-12-01',
  block: { id: 'b', phase: 'Base', name: 'Base', start: '2026-12-21', end: '2026-12-27' },
  routines: {},
  weeks: [
    {
      index: 1,
      start: '2026-12-21',
      sessions: [
        session('renfo', '2026-12-22', 'renfo', 'Séance clé : mollets, genoux, hanches'),
        session('mob', '2026-12-23', 'mobilite', 'Mobilité pied et hanches'),
        session('facile', '2026-12-24', 'course', 'Course facile'),
      ],
    },
  ],
};

function garmin(refuseMobility = false) {
  const calls: Record<string, unknown>[] = [];
  const mcp: McpCaller = {
    call: async <T>(tool: string, args: Record<string, unknown> = {}) => {
      if (tool !== 'create_manual_activity') throw new Error(`appel inattendu : ${tool}`);
      calls.push(args);
      if (refuseMobility && args.type_key === 'mobility') return 'Error: unknown activity type mobility' as T;
      return { success: true, activity: { activityId: 1000 + calls.length } } as T;
    },
    close: async () => {},
  };
  return { mcp, calls };
}

it('plan Claude : renfo et mobilité faites sans montre → Musculation et Mobilité dans Garmin (D208)', async () => {
  const store = new MemoryStore();
  await importPlan(store, PLAN, { now: NOW });
  await setWithoutWatch(store, '2026-12-21', '2026-12-21#0#renfo', '2026-12-22', NOW);
  await setWithoutWatch(store, '2026-12-21', '2026-12-21#1#mob', '2026-12-23', NOW);
  await setWithoutWatch(store, '2026-12-21', '2026-12-21#2#facile', '2026-12-24', NOW);
  const g = garmin(true);
  await logStrengthToGarmin(store, g.mcp, clock);
  expect(g.calls).toEqual([
    expect.objectContaining({
      type_key: 'strength_training',
      date: '2026-12-22',
      start_time: '19:00',
      duration_minutes: 30,
      activity_name: 'CC · Renfo Séance clé : mollets, genoux, hanches',
    }),
    // « mobility » refusé par ce compte Garmin : repli en « yoga ».
    expect.objectContaining({
      type_key: 'mobility',
      date: '2026-12-23',
      activity_name: 'CC · Mobilité Mobilité pied et hanches',
    }),
    expect.objectContaining({ type_key: 'yoga', date: '2026-12-23' }),
  ]);
  // Rien pour la course ; une seule création par séance.
  await logStrengthToGarmin(store, g.mcp, clock);
  expect(g.calls).toHaveLength(3);

  const plan = await planWeek(store, '2026-12-21');
  const { view } = await weekData(store, '2026-12-21', '2026-12-24');
  const status = (i: number) => planLogStatus(store, plan, plan!.sessions[i]!, view.sessions[i]!);
  expect(await status(0)).toEqual({
    state: 'created',
    name: 'CC · Renfo Séance clé : mollets, genoux, hanches',
  });
  expect(await status(2)).toBeUndefined();
});

it('séance pas encore marquée, ou déjà enregistrée par la montre : rien n’est créé (D208)', async () => {
  const store = new MemoryStore();
  await importPlan(store, PLAN, { now: NOW });
  await store.upsert('cache', {
    id: '77',
    source: 'garmin',
    fetchedAt: NOW,
    schemaVersion: 1,
    pk: pk('activity', '2026-12-22'),
    day: '2026-12-22',
    startLocal: '2026-12-22 19:05:00',
    type: 'strength_training',
    durationS: 1500,
  });
  const g = garmin();
  await logStrengthToGarmin(store, g.mcp, clock);
  expect(g.calls).toEqual([]);
  const plan = await planWeek(store, '2026-12-21');
  const { view } = await weekData(store, '2026-12-21', '2026-12-24');
  // Mobilité pas encore marquée : l'app dit quoi faire.
  expect(await planLogStatus(store, plan, plan!.sessions[1]!, view.sessions[1]!)).toEqual({
    state: 'no-watch-todo',
    label: 'Mobilité',
  });
});
