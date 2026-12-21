import {
  activitySport,
  addDays,
  capStatus,
  hrvSignal,
  hrvStatus,
  matchWeek,
  mondayOf,
  offPlanSignals,
  sessionBlocks,
  volumeCap,
  weekDays,
  weeklyVolume,
  weightTrend,
  type CapView,
  type NextSession,
  type NightView,
  type Signal,
  type TodayView,
  type VolumeEntry,
  type VolumeView,
  type WeekSession,
  type WeekVolume,
  suggestLowImpact,
  currentKeys,
} from '@coach-chris/domain';
import { readCheckin } from './checkin.ts';
import type { Store } from '../store/store.ts';
import { activeGoal, activities, night, planWeek, weighIns, type PlanWeek } from './cache.ts';
import { eveningSlots, mobilityToday } from './mobility.ts';
import { blockView, planReminder } from './block.ts';
import { readLinks } from './links.ts';
import { runningById } from './running.ts';
import { weekData } from './week.ts';

/** Fenêtre de recherche de la dernière pesée (les pesées ne sont pas quotidiennes). */
const WEIGHT_LOOKBACK_DAYS = 90;
const HISTORY_WEEKS = 4;
const HRV_NIGHTS = 8;

/** Écran Aujourd'hui (maquette v21 validée) : tout vient du cache, une absence reste une absence. */
export async function todayView(store: Store, today: string): Promise<TodayView> {
  const monday = mondayOf(today);
  const historyFrom = addDays(monday, -7 * HISTORY_WEEKS);
  const historyWeeks = Array.from({ length: HISTORY_WEEKS }, (_, i) => addDays(historyFrom, 7 * i));
  const nightDays = Array.from({ length: HRV_NIGHTS }, (_, i) => addDays(today, i - HRV_NIGHTS + 1));
  const [goal, { view: week, plan }, nights, weights, history, historyPlans, historyLinks] =
    await Promise.all([
      activeGoal(store),
      weekData(store, monday, today),
      Promise.all(nightDays.map((d) => night(store, d))),
      weighIns(store, addDays(today, -WEIGHT_LOOKBACK_DAYS), today),
      activities(store, historyFrom, addDays(monday, -1)),
      Promise.all(historyWeeks.map((w) => planWeek(store, w))),
      Promise.all(historyWeeks.map((w) => readLinks(store, w))),
    ]);
  const block = await blockView(store, plan, today);
  // Activités prêtées à la semaine précédente (séance rattrapée, D206) : comptées le dimanche de cette semaine-là.
  const lentToPrevious = (week.lent ?? []).map((l) => ({
    ...l.activity,
    startLocal: `${addDays(monday, -1)}${l.activity.startLocal.slice(10)}`,
  }));
  const lastNight = nights.at(-1);
  const yesterday = nights.at(-2);

  // Séances faites sans activité Garmin (validées dans Campus, ou marquées « faites sans montre » dans le plan
  // Claude, D182) : leur durée prévue compte. Les semaines passées lisent aussi les rattachements à la main (D188).
  const campusOnly: VolumeEntry[] = [
    ...historyPlans.flatMap((p, i) => {
      const sessions = p?.sessions ?? [];
      const w = historyWeeks[i]!;
      const acts = history.filter(
        (a) => a.startLocal.slice(0, 10) >= w && a.startLocal.slice(0, 10) <= addDays(w, 6),
      );
      return matchWeek(sessions, acts, currentKeys(historyLinks[i]!, sessions)).matches.flatMap((m) => {
        const s = sessions.find((x) => x.key === m.sessionKey)!;
        const done = s.status === 'done' || s.source === 'claude';
        return done && !m.activityId ? [{ day: m.day, sport: s.sport, minutes: s.durationMin }] : [];
      });
    }),
    ...week.sessions
      .filter((s) => s.status === 'done' && s.match && !s.match.activityId)
      .map((s) => ({ day: s.match!.day, sport: s.sport, minutes: s.durationMin })),
  ];

  const upcoming = week.sessions
    // Une séance déjà rattachée à une activité est faite, même si Campus ne l'a pas encore validée.
    .filter((s) => s.status === 'todo' && !s.match && s.day && s.day >= today)
    .sort((a, b) => a.day!.localeCompare(b.day!));

  const hrv = lastNight?.hrv ?? null;
  const signals: Signal[] = [
    ...(hrv ? [hrvSignal(hrv)].filter((s): s is Signal => s !== null) : []),
    ...offPlanSignals(week.offPlan),
  ];

  const nightView: NightView | null = lastNight ? { ...lastNight, hrvPosition: hrv && hrvStatus(hrv) } : null;

  return {
    today,
    // Un objectif Campus terminé n'est plus « en cours » (D185).
    goal:
      goal && goal.endDate >= today
        ? {
            ...goal,
            ...(plan?.cycleDescription && { description: plan.cycleDescription }),
            ...(plan?.goalWeek && { weekIndex: plan.goalWeek.index }),
          }
        : null,
    block,
    planReminder: await planReminder(store, plan, block, today),
    nextSession: upcoming[0] ? withDetails(upcoming[0], plan) : null,
    thenSession: upcoming[1] ?? null,
    form: {
      night: nightView,
      stressYesterday: yesterday?.stress ?? null,
      hrvHistory: nightDays.map((day, i) => ({ day, ms: nights[i]?.hrv?.lastNightMs ?? null })),
      weight: weightTrend(weights),
      readinessYesterday: yesterday?.readiness?.score ?? null,
    },
    volume: volume(
      week.sessions,
      [...history, ...lentToPrevious, ...week.activities],
      campusOnly,
      monday,
      today,
      // Course : temps couru, sans la marche d'échauffement et de retour au calme (D180).
      await runningById(store, [...history, ...lentToPrevious, ...week.activities]),
    ),
    week,
    evenings: await eveningSlots(store, week.sessions, weekDays(monday), today),
    mobility: await mobilityToday(store, week.sessions, today),
    signals,
    checkin: await footCheckin(store, today),
  };
}

function withDetails(s: WeekSession, plan: PlanWeek | undefined): NextSession {
  const d = plan?.details.get(s.index);
  return {
    ...s,
    blocks: sessionBlocks(d?.exercisesBlocks ?? []),
    ...(d?.description && { description: d.description }),
    ...(d?.coachAdvice && { coachAdvice: d.coachAdvice }),
  };
}

/**
 * Volume (D90) : minutes par semaine sur les 4 semaines complètes précédentes et la semaine en cours,
 * plus le repère (1,3 × moyenne) pour la course et le total, comparé au prévu de la semaine.
 */
function volume(
  sessions: WeekSession[],
  acts: { id: string; startLocal: string; type: string; durationS: number; elevationGainM?: number }[],
  campusOnly: VolumeEntry[],
  monday: string,
  today: string,
  running: Map<string, number>,
): VolumeView {
  const entries: VolumeEntry[] = [
    ...acts.map((a) => ({
      day: a.startLocal.slice(0, 10),
      sport: activitySport(a.type),
      minutes: Math.round((running.get(a.id) ?? a.durationS) / 60),
    })),
    ...campusOnly,
  ];
  const byWeek = weeklyVolume(entries);
  const weeks = Array.from({ length: HISTORY_WEEKS + 1 }, (_, i) =>
    addDays(monday, -7 * (HISTORY_WEEKS - i)),
  );
  const vol = (w: string): WeekVolume => byWeek.get(w) ?? { run: 0, bike: 0, strength: 0 };
  const total = (v: WeekVolume) => v.run + v.bike + v.strength;
  const previous = weeks.slice(0, HISTORY_WEEKS).map(vol);

  const counted = sessions.filter((s) => s.status !== 'skipped' && s.sport !== 'walk' && s.sport !== 'other');
  // Course : temps couru d'un côté, corps de séance de l'autre (D180). Vélo et renforcement : l'activité entière,
  // échauffement et retour au calme compris (D178).
  const full = (s: { sport: WeekSession['sport']; durationMin: number; extraMin?: number }) =>
    s.sport === 'run' ? s.durationMin : s.durationMin + (s.extraMin ?? 0);
  const sum = (list: WeekSession[], sport: WeekSession['sport']) =>
    list.filter((s) => s.sport === sport).reduce((n, s) => n + full(s), 0);
  const planned = {
    run: sum(counted, 'run'),
    bike: sum(counted, 'bike'),
    strength: sum(counted, 'strength'),
    total: counted.reduce((n, s) => n + full(s), 0),
  };
  // Reste à faire (D179) : séances ni faites ni rattachées, placées aujourd'hui ou plus tard. Une séance manquée
  // un jour passé n'y est plus, et une séance faite plus longue que prévu ne réduit pas le reste des autres.
  const ahead = counted.filter((s) => s.status !== 'done' && !s.match && s.day !== null && s.day >= today);
  const remaining = { run: sum(ahead, 'run'), bike: sum(ahead, 'bike'), strength: sum(ahead, 'strength') };
  const capOf = (values: number[], plannedMin: number): CapView | null => {
    const cap = volumeCap(values);
    return cap && { ...cap, planned: plannedMin, status: capStatus(plannedMin, cap) };
  };
  return {
    weeks: weeks.map((w) => ({ start: w, ...vol(w) })),
    cap: {
      run: capOf(
        previous.map((v) => v.run),
        planned.run,
      ),
      total: capOf(previous.map(total), planned.total),
    },
    planned,
    remaining,
    runDPlusM: acts
      .filter((a) => a.startLocal.slice(0, 10) >= monday && activitySport(a.type) === 'run')
      .reduce((s, a) => s + (a.elevationGainM ?? 0), 0),
  };
}

/** Douleur du pied au premier pas du jour (D159). */
async function footCheckin(store: Store, today: string): Promise<TodayView['checkin']> {
  const foot = (await readCheckin(store, today))?.foot;
  return { foot: foot ?? null, suggestLowImpact: suggestLowImpact(foot) };
}
