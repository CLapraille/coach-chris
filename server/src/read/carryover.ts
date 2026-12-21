import { addDays, withoutWatchDay, type CachedActivity } from '@coach-chris/domain';
import type { Store } from '../store/store.ts';
import { activities } from './cache.ts';
import { readLinks } from './links.ts';

/**
 * Séance rattrapée en début de semaine suivante (D206) : une activité du lundi ou du mardi peut être rattachée à
 * une séance restée ouverte la semaine précédente (sortie du dimanche faite le lundi). Le rattachement est
 * enregistré avec la semaine de la séance ; l'activité compte alors pour cette semaine-là (séance faite, volume,
 * revue du dimanche) et plus pour la sienne.
 */
export const CARRY_DAYS = 2;

/** Activité de la semaine prêtée à une séance de la semaine précédente. */
export interface Lent {
  activity: CachedActivity;
  /** Lundi de la semaine de la séance. */
  week: string;
  sessionKey: string;
}

/** Les CARRY_DAYS premiers jours de la semaine qui suit `start`. */
export const carryRange = (start: string): [string, string] => [
  addDays(start, 7),
  addDays(start, 7 + CARRY_DAYS - 1),
];

/**
 * Activités d'une semaine (D206) : les siennes, moins celles prêtées à la semaine précédente, plus celles du début
 * de la semaine suivante rattachées à ses séances.
 */
export async function weekActivities(
  store: Store,
  start: string,
): Promise<{ acts: CachedActivity[]; lent: Lent[] }> {
  const previous = addDays(start, -7);
  const [own, links, prevLinks] = await Promise.all([
    activities(store, start, addDays(start, 6)),
    readLinks(store, start),
    readLinks(store, previous),
  ]);
  const carry = addDays(start, CARRY_DAYS - 1);
  const lentBy = new Map(
    Object.entries(prevLinks)
      .filter(([, id]) => !withoutWatchDay(id))
      .map(([key, id]) => [id, key] as const),
  );
  const isLent = (a: CachedActivity) => lentBy.has(a.id) && a.startLocal.slice(0, 10) <= carry;
  const ownIds = new Set(own.map((a) => a.id));
  const wanted = new Set(Object.values(links).filter((id) => !withoutWatchDay(id) && !ownIds.has(id)));
  const borrowed = wanted.size
    ? (await activities(store, ...carryRange(start))).filter((a) => wanted.has(a.id))
    : [];
  return {
    acts: [...own.filter((a) => !isLent(a)), ...borrowed],
    lent: own.filter(isLent).map((a) => ({ activity: a, week: previous, sessionKey: lentBy.get(a.id)! })),
  };
}
