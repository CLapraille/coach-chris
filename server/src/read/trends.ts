import {
  DEFAULT_RULES,
  PAIN_LIMIT,
  activitySport,
  addDays,
  aerobicLaps,
  aerobicWeek,
  footWeek,
  indoorRun,
  mondayOf,
  runningSeconds,
  type ActivityDetail,
  type ShoeView,
  type TrendsView,
} from '@coach-chris/domain';
import type { Doc, Store } from '../store/store.ts';
import { pk } from '../sync/sync.ts';
import { activities } from './cache.ts';
import { readCheckins } from './checkin.ts';

/** Semaines de tendance par défaut : 12, semaine en cours comprise. */
export const TREND_WEEKS = 12;

/** Chaussures actives lues par la synchro Garmin (D198) ; `null` si jamais lues. */
export async function readShoes(store: Store): Promise<ShoeView[] | null> {
  const d = await store.get<Doc & { shoes: ShoeView[] }>('cache', 'shoes', 'gear');
  return d?.shoes ?? null;
}

/** Tendances (D196) : douleur, volume couru, dénivelé et allure sous le plafond de FC, semaine par semaine. */
export async function trendsView(store: Store, today: string, weeks = TREND_WEEKS): Promise<TrendsView> {
  const current = mondayOf(today);
  const mondays = Array.from({ length: weeks }, (_, i) => addDays(current, -7 * (weeks - 1 - i)));
  const from = mondays[0]!;
  const [acts, checkins, shoes] = await Promise.all([
    activities(store, from, addDays(current, 6)),
    readCheckins(store, from, addDays(current, 6)),
    readShoes(store),
  ]);
  const runs = acts.filter((a) => activitySport(a.type) === 'run');
  const details = new Map(
    await Promise.all(
      runs.map(async (a) => {
        const d = await store.get<Doc & { detail: ActivityDetail }>(
          'cache',
          a.id,
          pk('detail', a.startLocal.slice(0, 10)),
        );
        return [a.id, d?.detail] as const;
      }),
    ),
  );
  const hrCap = DEFAULT_RULES.runMaxHr;
  return {
    hrCap,
    painLimit: PAIN_LIMIT,
    shoes,
    weeks: mondays.map((monday) => {
      const end = addDays(monday, 6);
      const inWeek = (day: string) => day >= monday && day <= end;
      const weekRuns = runs.filter((a) => inWeek(a.startLocal.slice(0, 10)));
      const days = checkins.filter((c) => inWeek(c.date));
      const shins = days.flatMap((c) =>
        Object.values(c.sessions ?? {}).flatMap((s) => (s.shin === undefined ? [] : [s.shin])),
      );
      // Allure aérobie : courses en extérieur seulement (sur tapis, la vitesse dépend du réglage du tapis).
      const sum = { m: 0, s: 0, hrS: 0 };
      for (const a of weekRuns) {
        const laps = details.get(a.id)?.laps;
        if (!laps || indoorRun(a.type)) continue;
        const l = aerobicLaps(laps, hrCap);
        sum.m += l.m;
        sum.s += l.s;
        sum.hrS += l.hrS;
      }
      return {
        monday,
        runMin: Math.round(weekRuns.reduce((s, a) => s + runningSeconds(a, details.get(a.id)?.laps), 0) / 60),
        dPlusM: weekRuns.reduce((s, a) => s + (a.elevationGainM ?? 0), 0),
        foot: footWeek(days.flatMap((c) => (c.foot === undefined ? [] : [c.foot]))),
        shinMax: shins.length ? Math.max(...shins) : null,
        aerobic: aerobicWeek(sum),
      };
    }),
  };
}
