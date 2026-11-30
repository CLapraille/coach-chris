import type { DataStatus, TodayView, WeekSession } from '@coach-chris/domain';

/** Réponse type de /api/today, calquée sur la semaine S2 du 08/10 (tests uniquement). */

const session = (
  o: Partial<WeekSession> & Pick<WeekSession, 'key' | 'name' | 'sport' | 'day'>,
): WeekSession => ({
  displayName: o.sport === 'run' ? 'Retour de blessure' : 'Renforcement',
  index: 0,
  trainingType: o.sport === 'run' ? 'EF' : 'PPG',
  durationMin: 30,
  status: 'todo',
  intense: false,
  legs: o.sport === 'strength',
  legsFrom: o.sport === 'strength' ? 'exercises' : 'not-strength',
  fixed: false,
  ...o,
});

const run2 = session({
  key: 'k2',
  name: 'Retour_Blessure_S2_2',
  sport: 'run',
  day: '2026-10-08',
  durationMin: 36,
});
const str2 = session({
  key: 'k3',
  name: 'MIX - MID - BLESSURE - SEMAINE 2 SEANCE 2',
  sport: 'strength',
  day: '2026-10-09',
});

const days = ['05', '06', '07', '08', '09', '10', '11'].map((d) => `2026-10-${d}`);

export const TODAY: TodayView = {
  today: '2026-10-08',
  block: null,
  planReminder: null,
  goal: {
    goalType: 'back-from-injury',
    startDate: '2026-09-28',
    endDate: '2026-11-22',
    durationInWeeks: 8,
    weekIndex: 2,
    sessionsDone: 7,
    sessionsTotal: 40,
    distanceKm: 12.7,
    timeS: 6326,
  },
  nextSession: {
    ...run2,
    blocks: [
      {
        repeat: 12,
        steps: [
          { name: 'Lent', kind: 'run', seconds: 120 },
          { name: 'Marche', kind: 'walk', seconds: 60 },
        ],
      },
    ],
  },
  thenSession: str2,
  form: {
    night: {
      day: '2026-10-08',
      fetchedAt: '2026-10-08T05:00:00Z',
      hrv: { lastNightMs: 68, weeklyAvgMs: 77, baselineLowMs: 81, baselineHighMs: 105 },
      hrvPosition: { lastNight: 'below', weekly: 'below' },
      sleep: { seconds: 26280, score: 84, qualifier: 'GOOD', awakeSeconds: 120 },
      readiness: { score: 76, level: 'HIGH', recoveryHours: 11.1 },
      bodyBattery: { sleepGain: 59, wake: 78, level: 'HIGH' },
      stress: null,
    },
    stressYesterday: { avg: 33, restPercent: 47 },
    hrvHistory: days.map((day, i) => ({ day, ms: i === 0 ? null : 70 + i })),
    weight: {
      latest: { day: '2026-10-08', kg: 83.39 },
      previous: { day: '2026-09-29', kg: 84.09 },
      deltaKg: -0.7,
      direction: 'down',
    },
    readinessYesterday: 73,
  },
  volume: {
    weeks: [{ start: '2026-10-05', run: 30, bike: 0, strength: 30 }],
    cap: { run: null, total: null },
    planned: { run: 86, bike: 0, strength: 60, total: 146 },
    remaining: { run: 56, bike: 0, strength: 30 },
    runDPlusM: 0,
  },
  week: {
    start: '2026-10-05',
    days: days.map((day) => ({ day, label: day })),
    plan: { source: 'campus', fetchedAt: '2026-10-08T05:00:00Z' },
    sessions: [run2, str2],
    activities: [],
    offPlan: [],
    warnings: [],
    manual: false,
    readiness: Object.fromEntries(days.map((d) => [d, d === '2026-10-08' ? 76 : null])),
    routines: Object.fromEntries(days.map((d) => [d, { morning: false, evening: false }])),
  },
  evenings: Object.fromEntries(days.map((d) => [d, null])),
  mobility: {
    morning: [{ code: 'M1', name: 'Claps devant / derrière', durationS: 60, perSide: false }],
    evening: [],
    testsMissing: true,
    checked: { morning: false, evening: false },
    regularity: { morning: { done: 0, days: 7, streak: 0 }, evening: { done: 0, days: 7, streak: 0 } },
    week: days.map((day) => ({ day, morning: false, evening: false })),
  },
  signals: [],
  checkin: { foot: null, suggestLowImpact: false },
};

export const STATUS: DataStatus = {
  sources: {
    garmin: { lastOkAt: '2026-10-08T05:00:00Z', last: { at: '2026-10-08T05:00:00Z', outcome: 'ok' } },
    campus: {
      lastOkAt: null,
      last: { at: '2026-10-08T05:00:00Z', outcome: 'token-expired', message: '401' },
    },
  },
  missingNights: ['2026-10-05'],
  device: { name: 'fenix 7X Pro Sapphire Solar', lastUpload: '2026-10-08 07:10:00' },
  plan: { goalType: 'back-from-injury', weekIndex: 2, durationInWeeks: 8, done: 2, total: 5 },
  freshness: {
    sleep: { last: '2026-10-08', missing: ['2026-10-05'], present: 13, days: 14 },
    hrv: { last: '2026-10-08', lastMs: 68, missing: ['2026-10-05'] },
    activities: { lastStart: '2026-10-07 09:17:35', lastRun: '2026-10-06 20:58:51' },
    weight: { last: '2026-09-29', kg: 84.09 },
    plan: { week: '2026-10-05', fetchedAt: '2026-10-08T05:00:00Z' },
  },
  log: [
    {
      at: '2026-10-08T05:00:00Z',
      source: 'campus',
      origin: 'job',
      outcome: 'token-expired',
      durationMs: 3200,
      message: '401',
    },
    { at: '2026-10-08T05:00:00Z', source: 'garmin', origin: 'job', outcome: 'ok', durationMs: 16400 },
  ],
  actions: [
    {
      at: '2026-10-08T19:12:00Z',
      title: 'Envoyer sur la montre',
      ok: true,
      message: 'Séance envoyée dans le calendrier Garmin pour samedi 10 octobre.',
    },
  ],
};
