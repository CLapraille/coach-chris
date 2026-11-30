import {
  addDays,
  mondayOf,
  type ActivityDetail,
  type CachedActivity,
  type CampusSessionDetails,
  type CampusWeek,
  type Night,
} from '@coach-chris/domain';
import { createHash } from 'node:crypto';
import { ToolError, type McpCaller, type SourceName } from '../mcp/client.ts';
import type { Doc, Store } from '../store/store.ts';
import * as garmin from './garmin.ts';
import { logStrengthToGarmin } from '../actions/autolog.ts';

/** `action` : relecture après une écriture confirmée (D123). */
export type SyncOrigin = 'job' | 'open' | 'button' | 'action';
export type SyncOutcome = 'ok' | 'token-expired' | 'error';

export interface SyncResult {
  source: SourceName;
  outcome: SyncOutcome;
  durationMs: number;
  /** Message lisible en cas d'échec. */
  message?: string;
  /** Nombre d'essais quand une erreur passagère a été réessayée. */
  attempts?: number;
}

export interface Clock {
  /** Jour courant à Paris, AAAA-MM-JJ. */
  today(): string;
  /** Instant courant, ISO 8601 UTC. */
  now(): string;
}

export const parisClock: Clock = {
  today: () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
  now: () => new Date().toISOString(),
};

/** Historique chargé au premier passage : 4 semaines complètes pour le repère de volume (D90). */
const HISTORY_WEEKS = 4;
/** Nuits chargées au premier passage : la fenêtre de l'écran Données (D84). */
const NIGHT_DAYS = 14;
const LOG_TTL_S = 90 * 24 * 3600;
const SCHEMA = 1;
/** Version du contenu d'une nuit : 2 = Body Battery, stress, temps éveillé, récupération ;
 * 3 = Body Battery au réveil, appréciation du score de sommeil. */
const NIGHT_VERSION = 3;
/** Version des activités en cache : la changer relit les 12 dernières semaines une fois (D197 : dénivelé). */
const ACTIVITY_VERSION = 2;
const ACTIVITY_REREAD_WEEKS = 12;
const ACTIVITY_PAGE_SIZE = 200;
const MAX_ACTIVITY_PAGES = 10;
/** Au plus loin, le plan est lu sur 12 semaines (un objectif Campus dure en général 8 semaines). */
const MAX_WEEKS_AHEAD = 12;
/** Erreur passagère (API indisponible, MCP qui démarre) : nouvel essai après 5 s puis 20 s (ARCHITECTURE §5). */
const RETRY_DELAYS_MS = [5_000, 20_000];
/** Version du détail d'activité en cache (résumé, tours, zones FC). */
const DETAIL_SCHEMA = 1;

export interface SyncOptions {
  /** Délais entre les essais ; vide = aucun nouvel essai. */
  retryDelaysMs?: number[];
}

interface SyncState extends Doc {
  lastDay: string;
  nightVersion?: number;
  activityVersion?: number;
  lastOkAt?: string;
}

/** Garde les données des MCP dans le cache Cosmos (ARCHITECTURE §5). */
export class Sync {
  private readonly store: Store;
  private readonly mcp: Record<SourceName, McpCaller>;
  private readonly clock: Clock;
  private readonly running = new Map<SourceName, Promise<SyncResult>>();
  /** Rattrapages en cours de décision (lecture de l'état), pour que `busy` les voie dès l'appel (D186). */
  private readonly checking = new Set<SourceName>();
  private readonly retryDelaysMs: number[];

  constructor(
    store: Store,
    mcp: Record<SourceName, McpCaller>,
    clock: Clock = parisClock,
    options: SyncOptions = {},
  ) {
    this.store = store;
    this.mcp = mcp;
    this.clock = clock;
    this.retryDelaysMs = options.retryDelaysMs ?? RETRY_DELAYS_MS;
  }

  /** Lance la synchro d'une source ; un appel concurrent attend le passage en cours au lieu d'en ouvrir un second. */
  run(source: SourceName, origin: SyncOrigin): Promise<SyncResult> {
    let p = this.running.get(source);
    if (!p) {
      p = this.pass(source, origin).finally(() => this.running.delete(source));
      this.running.set(source, p);
    }
    return p;
  }

  /** Rattrapage à l'ouverture : seulement si le dernier passage réussi date de plus de `maxAgeMin`. */
  async ensureFresh(source: SourceName, maxAgeMin = 30): Promise<SyncResult | null> {
    this.checking.add(source);
    let started: Promise<SyncResult> | null = null;
    try {
      const state = await this.state(source);
      const age = state?.lastOkAt ? Date.parse(this.clock.now()) - Date.parse(state.lastOkAt) : Infinity;
      if (age > maxAgeMin * 60_000) started = this.run(source, 'open');
    } finally {
      this.checking.delete(source);
    }
    return started;
  }

  /** Sources dont une synchro est en cours ou sur le point de partir (D186). */
  busy(): SourceName[] {
    return [...new Set([...this.running.keys(), ...this.checking])];
  }

  private async pass(source: SourceName, origin: SyncOrigin): Promise<SyncResult> {
    const startedAt = this.clock.now();
    const t0 = performance.now();
    let result: SyncResult;
    let attempts = 1;
    try {
      const state = await this.state(source);
      // Un jeton refusé ne s'arrange pas en réessayant : seule une erreur passagère est réessayée.
      for (;;) {
        try {
          await (source === 'garmin' ? this.garmin(state) : this.campus());
          break;
        } catch (e) {
          const delay = this.retryDelaysMs[attempts - 1];
          if (tokenExpired(e) || delay === undefined) throw e;
          attempts++;
          await new Promise((r) => setTimeout(r, delay));
        }
      }
      await this.store.upsert('ops', {
        ...this.doc(`sync-state:${source}`, 'app'),
        kind: 'sync-state',
        lastDay: this.clock.today(),
        ...(source === 'garmin' && { nightVersion: NIGHT_VERSION, activityVersion: ACTIVITY_VERSION }),
        lastOkAt: this.clock.now(),
      } satisfies SyncState);
      result = { source, outcome: 'ok', durationMs: Math.round(performance.now() - t0) };
      // Renforcement fait sans la montre → activité Garmin (D148). Ne fait jamais échouer la synchro.
      await logStrengthToGarmin(this.store, this.mcp.garmin, this.clock).catch(() => undefined);
      if (attempts > 1) result.attempts = attempts;
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      result = { source, outcome: tokenExpired(e) ? 'token-expired' : 'error', message, durationMs: 0 };
      result.durationMs = Math.round(performance.now() - t0);
      if (attempts > 1) result.attempts = attempts;
    }
    await this.store.upsert('ops', {
      ...this.doc(`${startedAt}:${source}`, 'app'),
      kind: 'sync-log',
      origin,
      startedAt,
      ...result,
      ttl: LOG_TTL_S,
    });
    return result;
  }

  private state(source: SourceName): Promise<SyncState | undefined> {
    return this.store.get<SyncState>('ops', `sync-state:${source}`, 'sync-state');
  }

  private doc(id: string, source: Doc['source']): Doc {
    return { id, source, fetchedAt: this.clock.now(), schemaVersion: SCHEMA };
  }

  /**
   * Activités d'une période, toutes pages lues (D197) : le serveur Garmin en renvoie au plus `page_size` par appel
   * et signale la suite par `has_more`. Avant, seule la première page (100) était lue.
   */
  private async allActivities(start: string, end: string): Promise<CachedActivity[]> {
    const out: CachedActivity[] = [];
    for (let page = 0; page < MAX_ACTIVITY_PAGES; page++) {
      const raw = await this.mcp.garmin.call('get_activities_by_date', {
        start_date: start,
        end_date: end,
        page,
        page_size: ACTIVITY_PAGE_SIZE,
      });
      out.push(...garmin.activities(raw));
      if ((raw as { has_more?: boolean } | null)?.has_more !== true) break;
    }
    return out;
  }

  private async garmin(state: SyncState | undefined): Promise<void> {
    const today = this.clock.today();
    // On reprend la veille du dernier passage : une activité ou une nuit peut arriver en retard sur Garmin.
    const from = state ? addDays(state.lastDay, -1) : addDays(mondayOf(today), -7 * HISTORY_WEEKS);
    const range = { start_date: from, end_date: today };
    // Activités en cache d'une version antérieure : relues sur 12 semaines une fois (dénivelé, D197).
    const actsFrom =
      state && state.activityVersion !== ACTIVITY_VERSION ? addDays(today, -7 * ACTIVITY_REREAD_WEEKS) : from;

    const acts = await this.allActivities(actsFrom < from ? actsFrom : from, today);
    for (const a of acts) {
      const day = a.startLocal.slice(0, 10);
      await this.store.upsert('cache', { ...this.doc(a.id, 'garmin'), pk: pk('activity', day), day, ...a });
    }
    // Détail (tours, zones) lu d'avance : le Détail de séance s'ouvre sans attendre Garmin (ARCHITECTURE §5).
    // Un détail illisible n'arrête pas la synchro ; il sera relu à l'ouverture du Détail.
    for (const a of acts) {
      await activityDetail(
        this.store,
        this.mcp.garmin,
        a.id,
        a.startLocal.slice(0, 10),
        this.clock.now(),
      ).catch(() => undefined);
    }
    for (const w of garmin.weighIns(await this.mcp.garmin.call('get_weigh_ins', range))) {
      await this.store.upsert('cache', { ...this.doc(w.day, 'garmin'), pk: pk('weight', w.day), ...w });
    }
    const device = garmin.device(await this.mcp.garmin.call('get_device_last_used'));
    if (device)
      await this.store.upsert('cache', { ...this.doc('garmin', 'garmin'), pk: 'device', ...device });
    // Chaussures (D198) : une fois par jour, une réponse illisible garde le cache précédent.
    const gear = await this.store.get<Doc>('cache', 'shoes', 'gear');
    if (!gear || gear.fetchedAt.slice(0, 10) !== today) {
      const list = garmin.shoes(
        await this.mcp.garmin.call('get_gear', { include_stats: true }).catch(() => null),
      );
      if (list) await this.store.upsert('cache', { ...this.doc('shoes', 'garmin'), pk: 'gear', shoes: list });
    }
    // Toute la fenêtre est relue quand le contenu d'une nuit a changé de version.
    const nightsFrom = state?.nightVersion === NIGHT_VERSION ? from : addDays(today, -(NIGHT_DAYS - 1));
    for (let day = nightsFrom; day <= today; day = addDays(day, 1)) {
      const g = (tool: string, args: Record<string, unknown>) => this.mcp.garmin.call(tool, args);
      const sleepRaw = await g('get_sleep_data', { date: day });
      const bodyBattery = garmin.bodyBattery(await g('get_body_battery', { start_date: day, end_date: day }));
      const wake = garmin.wakeBodyBattery(sleepRaw);
      const night: Night = {
        hrv: garmin.hrv(await g('get_hrv_data', { date: day })),
        sleep: garmin.sleep(sleepRaw),
        readiness: garmin.readiness(await g('get_training_readiness', { date: day })),
        bodyBattery: wake === undefined ? bodyBattery : { ...bodyBattery, wake },
        stress: garmin.stress(await g('get_stress_data', { date: day })),
      };
      await this.store.upsert('cache', { ...this.doc(day, 'garmin'), pk: pk('night', day), day, ...night });
    }
  }

  private async campus(): Promise<void> {
    const goal = await this.mcp.campus.call<{ endDate?: string }[]>('get_active_goal');
    await this.store.upsert('cache', { ...this.doc('active', 'campus'), pk: 'goal', goals: goal });

    // Du plan : les semaines d'historique encore absentes (une séance validée sans montre n'existe que dans Campus
    // et compte dans le repère de volume, D90), puis tout ce que Campus a publié jusqu'à la fin de l'objectif.
    const monday = mondayOf(this.clock.today());
    let start = monday;
    for (let w = HISTORY_WEEKS; w >= 1; w--) {
      const weekDate = addDays(monday, -7 * w);
      if (!(await this.store.get('plan', 'latest', weekDate))) {
        start = weekDate;
        break;
      }
    }
    const goalEnd = Array.isArray(goal) ? goal[0]?.endDate?.slice(0, 10) : undefined;
    const horizon = addDays(monday, 7 * MAX_WEEKS_AHEAD - 1);
    const end =
      goalEnd && goalEnd > addDays(monday, 13)
        ? goalEnd < horizon
          ? goalEnd
          : horizon
        : addDays(monday, 13);
    const plan = await this.mcp.campus.call<{ weeks?: CampusWeek[] }>('get_training_plan', {
      start_date: start,
      end_date: end,
    });
    for (const week of plan.weeks ?? []) {
      const weekDate = week.weekDate.slice(0, 10);
      const latest = await this.store.get<Doc & PlanContent>('plan', 'latest', weekDate);
      // Le détail d'une semaine ne change qu'avec son résumé (statuts, séances) : on le relit seulement alors,
      // et toujours pour la semaine en cours.
      const unchanged = latest && weekDate !== monday && hashOf(latest.week) === hashOf(week);
      const details: Record<number, CampusSessionDetails> = unchanged ? latest.details : {};
      if (!unchanged) {
        for (const s of week.sessions) {
          details[s.sessionIndex] = await this.mcp.campus.call<CampusSessionDetails>('get_session_details', {
            week_id: s.weekId,
            session_index: s.sessionIndex,
          });
        }
      }
      await this.savePlanWeek(week, details, latest);
    }
  }

  /** Le plan est archivé : chaque contenu différent devient une version, jamais écrasée (D45). */
  private async savePlanWeek(
    week: CampusWeek,
    details: Record<number, CampusSessionDetails>,
    latest: (Doc & PlanContent) | undefined,
  ): Promise<void> {
    const weekDate = week.weekDate.slice(0, 10);
    const hash = hashOf({ week, details });
    const content: PlanContent = { weekDate, hash, week, details };
    if (latest?.hash !== hash) {
      await this.store.upsert('plan', {
        ...this.doc(`v:${this.clock.now()}`, 'campus'),
        kind: 'version',
        ...content,
      });
    }
    await this.store.upsert('plan', { ...this.doc('latest', 'campus'), kind: 'latest', ...content });
  }
}

interface PlanContent {
  weekDate: string;
  hash: string;
  week: CampusWeek;
  details: Record<number, CampusSessionDetails>;
}

const hashOf = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 16);

/**
 * Détail d'une activité : lu une fois dans Garmin (résumé, tours, zones FC) puis gardé en cache,
 * car une activité terminée ne change plus.
 */
export async function activityDetail(
  store: Store,
  mcp: McpCaller | undefined,
  id: string,
  day: string,
  now: string,
): Promise<ActivityDetail> {
  const cached = await store.get<Doc & { detail: ActivityDetail }>('cache', id, pk('detail', day));
  if (cached) return cached.detail;
  if (!mcp) throw new Error('Garmin non joignable : détail pas encore lu');
  const args = { activity_id: Number(id) };
  const summary = garmin.activitySummary(await mcp.call('get_activity', args));
  if (!summary) throw new Error('Activité introuvable dans Garmin');
  const detail: ActivityDetail = {
    ...summary,
    laps: garmin.laps(await mcp.call('get_activity_splits', args)),
    zones: garmin.hrZones(await mcp.call('get_activity_hr_in_timezones', args)),
  };
  await store.upsert('cache', {
    id,
    pk: pk('detail', day),
    source: 'garmin',
    fetchedAt: now,
    schemaVersion: DETAIL_SCHEMA,
    detail,
  });
  return detail;
}

/** Clé de partition du cache : `<type>#<AAAA-MM>`. */
export const pk = (type: string, day: string): string => `${type}#${day.slice(0, 7)}`;

function tokenExpired(e: unknown): boolean {
  return e instanceof ToolError && /401|refresh|sign in|login|auth/i.test(e.message);
}
