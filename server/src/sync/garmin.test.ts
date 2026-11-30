import { describe, expect, it } from 'vitest';
import * as garmin from './garmin.ts';

// Extraits réels du MCP Garmin (relevé du 2026-10-08).
const ACTIVITIES = {
  count: 1,
  activities: [
    {
      id: 24631672339,
      name: 'Messancy Course à pied',
      type: 'running',
      start_time: '2026-10-06 20:58:51',
      distance_meters: 3810.989990234375,
      duration_seconds: 1801.3919677734375,
      avg_hr_bpm: 124,
    },
  ],
};

describe('adaptateurs Garmin', () => {
  it('activités : identifiant en texte, durée et distance arrondies', () => {
    expect(garmin.activities(ACTIVITIES)).toEqual([
      {
        id: '24631672339',
        name: 'Messancy Course à pied',
        type: 'running',
        startLocal: '2026-10-06 20:58:51',
        durationS: 1801,
        distanceM: 3811,
        avgHr: 124,
      },
    ]);
    expect(garmin.activities('No activities found')).toEqual([]);
  });

  it('pesées', () => {
    const raw = { measurements: [{ date: '2026-10-08', weight_kg: 83.39 }, { date: '2026-10-01' }] };
    expect(garmin.weighIns(raw)).toEqual([{ day: '2026-10-08', kg: 83.39 }]);
  });

  it('VFC : plage habituelle obligatoire, le reste seulement si présent', () => {
    const raw = {
      last_night_avg_hrv_ms: 68,
      weekly_avg_hrv_ms: 77,
      baseline_balanced_low_ms: 81,
      baseline_balanced_upper_ms: 105,
      status: 'UNBALANCED',
    };
    expect(garmin.hrv(raw)).toEqual({
      lastNightMs: 68,
      weeklyAvgMs: 77,
      baselineLowMs: 81,
      baselineHighMs: 105,
      status: 'UNBALANCED',
    });
    expect(garmin.hrv({ weekly_avg_hrv_ms: 77 })).toBeNull();
    expect(garmin.hrv('No HRV data')).toBeNull();
  });

  it('sommeil : une nuit sans mesure reste absente', () => {
    const raw = { dailySleepDTO: { sleepTimeSeconds: 26280, sleepScores: { overall: { value: 84 } } } };
    expect(garmin.sleep(raw)).toEqual({ seconds: 26280, score: 84 });
    expect(garmin.sleep({ dailySleepDTO: { sleepTimeSeconds: null } })).toBeNull();
  });

  it('disponibilité : celle du réveil plutôt que la plus récente', () => {
    const raw = [
      { context: 'AFTER_POST_EXERCISE_RESET', score: 60, level: 'MODERATE' },
      { context: 'AFTER_WAKEUP_RESET', score: 76, level: 'HIGH' },
    ];
    expect(garmin.readiness(raw)).toEqual({ score: 76, level: 'HIGH' });
    expect(garmin.readiness([])).toBeNull();
  });

  it('Body Battery : gain du sommeil et niveau', () => {
    const raw = [
      {
        events: [
          { type: 'SLEEP', body_battery_impact: 65 },
          { type: 'RECOVERY', body_battery_impact: 2 },
        ],
        body_battery_level: 'MODERATE',
      },
    ];
    expect(garmin.bodyBattery(raw)).toEqual({ sleepGain: 65, level: 'MODERATE' });
    expect(garmin.bodyBattery([])).toBeNull();
  });

  it('stress : moyenne et part au repos sur le temps mesuré seulement', () => {
    const raw = {
      avgStressLevel: 33,
      stressValuesArray: [
        [1, 10],
        [2, 25],
        [3, 60],
        [4, -1],
        [5, -2],
      ],
    };
    expect(garmin.stress(raw)).toEqual({ avg: 33, restPercent: 67 });
    expect(garmin.stress({ avgStressLevel: -1 })).toBeNull();
  });
});

describe('nuit : Body Battery au réveil et appréciation du sommeil (relevé du 09/10)', () => {
  const raw = {
    dailySleepDTO: { sleepTimeSeconds: 23820, sleepScores: { overall: { value: 80, qualifierKey: 'GOOD' } } },
    sleepBodyBattery: [
      { value: 19, startGMT: 1791495180000 },
      { value: 78, startGMT: 1791518940000 },
    ],
  };

  it('le réveil = dernière valeur de la série de la nuit ; l’appréciation vient de Garmin', () => {
    expect(garmin.wakeBodyBattery(raw)).toBe(78);
    expect(garmin.sleep(raw)).toEqual({ seconds: 23820, score: 80, qualifier: 'GOOD' });
  });

  it('série absente : pas de valeur au réveil', () => {
    expect(garmin.wakeBodyBattery({ dailySleepDTO: {} })).toBeUndefined();
    expect(garmin.wakeBodyBattery({ sleepBodyBattery: [] })).toBeUndefined();
  });
});

it('chaussures : paires de course actives, km et maximum réglé (D198)', () => {
  expect(
    garmin.shoes({
      gear: [
        {
          name: 'Trail 1',
          type: 'Shoes',
          status: 'active',
          date_begin: '2026-03-02T00:00:00',
          is_default_for: ['Running'],
          max_distance_km: 800,
          stats: { total_activities: 61, total_distance_km: 512.4 },
        },
        { name: 'Vieille paire', type: 'Shoes', status: 'retired', stats: { total_distance_km: 900 } },
        { name: 'Vélo', type: 'Bike', status: 'active' },
        { full_name: 'Route 2', type: 'Shoes', status: 'active' },
      ],
    }),
  ).toEqual([
    { name: 'Trail 1', km: 512, maxKm: 800, runDefault: true, activities: 61, since: '2026-03-02' },
    { name: 'Route 2', km: 0, maxKm: null, runDefault: false },
  ]);
  expect(garmin.shoes('No gear found.')).toEqual([]);
  expect(garmin.shoes('Error retrieving gear: 500')).toBeNull();
});
