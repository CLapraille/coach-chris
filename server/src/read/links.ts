import { sameSessionKey, withoutWatch } from '@coach-chris/domain';
import type { Doc, Store } from '../store/store.ts';

/**
 * Rattachements faits à la main (D177) : partition `link` du conteneur `user`, un document par semaine (id = lundi),
 * clé de séance → identifiant de l'activité Garmin, ou `sans-montre:AAAA-MM-JJ` pour une séance faite sans montre
 * (D182). Ils passent avant toutes les règles de rattachement.
 */
const KIND = 'link';
type LinksDoc = Doc & { kind: typeof KIND; week: string; links: Record<string, string> };

export async function readLinks(store: Store, week: string): Promise<Record<string, string>> {
  return (await store.get<LinksDoc>('user', week, KIND))?.links ?? {};
}

async function save(store: Store, week: string, links: Record<string, string>, now: string) {
  if (!Object.keys(links).length) {
    await store.delete('user', week, KIND);
    return;
  }
  await store.upsert('user', {
    id: week,
    kind: KIND,
    source: 'app',
    fetchedAt: now,
    schemaVersion: 1,
    week,
    links,
  } satisfies LinksDoc);
}

/** Rattache une activité à une séance ; une activité n'appartient qu'à une séance à la fois. */
export async function setLink(
  store: Store,
  week: string,
  sessionKey: string,
  activityId: string,
  now: string,
) {
  const links = Object.fromEntries(
    Object.entries(await readLinks(store, week)).filter(
      ([k, id]) => id !== activityId && !sameSessionKey(k, sessionKey),
    ),
  );
  links[sessionKey] = activityId;
  await save(store, week, links, now);
}

/** Marque une séance faite sans montre, tel jour (D182) ; remplace un éventuel rattachement à une activité. */
export async function setWithoutWatch(
  store: Store,
  week: string,
  sessionKey: string,
  day: string,
  now: string,
) {
  const links = Object.fromEntries(
    Object.entries(await readLinks(store, week)).filter(([k]) => !sameSessionKey(k, sessionKey)),
  );
  links[sessionKey] = withoutWatch(day);
  await save(store, week, links, now);
}

/** Retire tout rattachement de la semaine vers cette activité (rattrapée par la semaine précédente, D206). */
export async function forgetActivity(store: Store, week: string, activityId: string, now: string) {
  const links = await readLinks(store, week);
  const kept = Object.fromEntries(Object.entries(links).filter(([, id]) => id !== activityId));
  if (Object.keys(kept).length !== Object.keys(links).length) await save(store, week, kept, now);
}

export async function removeLink(store: Store, week: string, sessionKey: string, now: string) {
  // Une marque enregistrée sous une ancienne clé de la même séance part aussi (D189).
  const links = Object.fromEntries(
    Object.entries(await readLinks(store, week)).filter(([k]) => !sameSessionKey(k, sessionKey)),
  );
  await save(store, week, links, now);
}
