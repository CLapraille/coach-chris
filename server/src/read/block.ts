import { addDays, mondayOf, seasonView, type BlockView } from '@coach-chris/domain';
import { readSeason, readSettings } from '../plan/claude.ts';
import type { Store } from '../store/store.ts';
import { activities, planWeek, type PlanWeek } from './cache.ts';
import { runningById } from './running.ts';
import { weekData } from './week.ts';

/**
 * Bloc du plan Claude en cours (D185) : avancement (semaines, séances faites, minutes courues), présence du bloc
 * suivant (D191) et prochaine course de la Saison. `null` si la semaine ne suit pas le plan Claude.
 */
export async function blockView(
  store: Store,
  plan: PlanWeek | undefined,
  today: string,
): Promise<BlockView | null> {
  const block = plan?.source === 'claude' ? plan.claude?.block : undefined;
  if (!block) return null;
  const first = mondayOf(block.start);
  const last = mondayOf(block.end);
  const mondays: string[] = [];
  for (let w = first; w <= last; w = addDays(w, 7)) mondays.push(w);
  const [weeks, acts, next, seasonFile, settings] = await Promise.all([
    Promise.all(mondays.map((w) => weekData(store, w, today, false))),
    activities(store, block.start, today < block.end ? today : block.end),
    planWeek(store, addDays(last, 7)),
    readSeason(store),
    readSettings(store),
  ]);
  const sessions = weeks.flatMap((w) => w.view.sessions.filter((s) => s.status !== 'skipped'));
  const running = await runningById(store, acts);
  const runS = [...running.values()].reduce((a, b) => a + b, 0);

  const upcoming = seasonView(seasonFile, settings, today).events.filter((e) => !e.past);
  const race = upcoming.find((e) => e.priority === 'A') ?? upcoming[0];
  return {
    name: block.name,
    phase: block.phase,
    start: block.start,
    end: block.end,
    ...(block.objectif && { objectif: block.objectif }),
    weekIndex: Math.max(1, mondays.indexOf(mondayOf(today)) + 1),
    weeks: mondays.length,
    sessionsDone: sessions.filter((s) => s.status === 'done').length,
    sessionsTotal: sessions.length,
    runMinutes: Math.round(runS / 60),
    nextPlanned: !!next?.sessions.length,
    ...(race && {
      race: {
        name: race.name,
        date: race.date,
        dateConfirmed: race.dateConfirmed,
        ...(race.dateLabel && { dateLabel: race.dateLabel }),
        priority: race.priority,
        daysUntil: race.daysUntil,
        ...(race.taper && { taper: race.taper }),
      },
    }),
  };
}

/** Jours restants avant la fin du bloc à partir desquels on rappelle d'écrire le suivant (jeudi pour un dimanche). */
export const REMINDER_DAYS = 3;

/** Rappel de fin de bloc (D191). */
export async function planReminder(
  store: Store,
  plan: PlanWeek | undefined,
  block: BlockView | null,
  today: string,
): Promise<{ kind: 'ending' | 'ended'; end: string } | null> {
  if (block) {
    const left = Math.round((Date.parse(block.end) - Date.parse(today)) / 86_400_000);
    return !block.nextPlanned && left <= REMINDER_DAYS ? { kind: 'ending', end: block.end } : null;
  }
  if (plan?.sessions.length) return null;
  const previous = await planWeek(store, addDays(mondayOf(today), -7));
  const end = previous?.source === 'claude' ? previous.claude?.block.end : undefined;
  return end && end < today ? { kind: 'ended', end } : null;
}
