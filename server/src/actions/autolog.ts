import {
  activitySport,
  addDays,
  manualStrength,
  manualPlanActivity,
  type PlanActivityKind,
  mondayOf,
  type GarminLogStatus,
  type PlannedSession,
  type WeekSession,
} from '@coach-chris/domain';
import type { McpCaller } from '../mcp/client.ts';
import { pushId, weekData } from '../read/week.ts';
import type { Doc, Store } from '../store/store.ts';
import type { PlanWeek } from '../read/cache.ts';
import { writeFailure } from '../sync/garmin.ts';
import type { Clock } from '../sync/sync.ts';

/**
 * Renforcement fait sans la montre → activité « Musculation » créée dans Garmin, automatiquement (D148, choix
 * explicite de l'utilisateur : pas d'aperçu ni de confirmation pour cette écriture-là). Chaque création est
 * journalisée comme les autres écritures.
 */
export const STRENGTH_LOG_KIND = 'strength-log';
type StrengthLogDoc = Doc & {
  sessionKey: string;
  activityId?: string;
  attempts: number;
  at: string;
  name?: string;
  message?: string;
};

/** Séances validées à partir de ce jour seulement : pas de rattrapage de l'historique. */
export const STRENGTH_LOG_SINCE = '2026-10-15';
/**
 * Laisse à une activité faite avec la montre le temps d'arriver dans Garmin avant de conclure qu'il n'y en a pas :
 * 1 h suffit, la montre synchronise en quelques minutes quand le téléphone est à côté (D148, réduit de 3 h le 15/10).
 */
export const GRACE_MS = 3600_000;
const MAX_ATTEMPTS = 3;
const LOG_TTL_S = 90 * 24 * 3600;

// Les synchros Garmin et Campus finissent souvent ensemble (ouverture de l'app) : un passage à la fois,
// sinon la même séance serait créée deux fois.
let queue: Promise<void> = Promise.resolve();

export function logStrengthToGarmin(
  store: Store,
  garmin: McpCaller,
  clock: Clock,
  since = STRENGTH_LOG_SINCE,
  graceMs = GRACE_MS,
): Promise<void> {
  const run = queue.then(() => pass(store, garmin, clock, since, graceMs));
  queue = run.catch(() => undefined);
  return run;
}

async function pass(
  store: Store,
  garmin: McpCaller,
  clock: Clock,
  since: string,
  graceMs: number,
): Promise<void> {
  const today = clock.today();
  const now = Date.parse(clock.now());
  const monday = mondayOf(today);
  for (const start of [addDays(monday, -7), monday]) {
    const { view, plan } = await weekData(store, start, today, false);
    for (const s of plan?.sessions ?? []) {
      const ws = view.sessions.find((x) => x.key === s.key);
      // Plan Claude (D208) : séance de renfo ou de mobilité marquée « faite sans montre ». L'utilisateur a dit
      // qu'il n'y a pas d'activité de la montre : pas de délai d'attente.
      if (s.source === 'claude') {
        const kind = planActivityKind(plan, s);
        const m = ws?.match;
        if (!kind || m?.method !== 'manual' || m.activityId) continue;
        const req = manualPlanActivity({
          kind,
          day: m.day,
          displayName: s.displayName,
          durationMin: s.durationMin,
          ...(s.extraMin && { extraMin: s.extraMin }),
        });
        if (!req) continue;
        const same = (type: string) =>
          kind === 'strength' ? activitySport(type) === 'strength' : /mobility|yoga/.test(type);
        if (view.activities.some((a) => a.startLocal.startsWith(req.date) && same(a.type))) continue;
        const id = pushId(s.key);
        const prev = await store.get<StrengthLogDoc>('ops', id, STRENGTH_LOG_KIND);
        if (prev?.activityId || (prev?.attempts ?? 0) >= MAX_ATTEMPTS) continue;
        await create(store, garmin, clock, s.key, req, id, prev?.attempts ?? 0);
        continue;
      }
      if (s.sport !== 'strength' || s.status !== 'done' || !s.completedAtUtc || ws?.match?.activityId)
        continue;
      const done = Date.parse(`${s.completedAtUtc.replace(' ', 'T')}:00Z`);
      if (s.completedAtUtc.slice(0, 10) < since || now - done < graceMs) continue;
      const req = manualStrength(s);
      if (!req) continue;
      // Une activité de renforcement existe déjà ce jour-là (montre) : rien à créer.
      if (
        view.activities.some((a) => a.startLocal.startsWith(req.date) && activitySport(a.type) === 'strength')
      )
        continue;
      const id = pushId(s.key);
      const prev = await store.get<StrengthLogDoc>('ops', id, STRENGTH_LOG_KIND);
      if (prev?.activityId || (prev?.attempts ?? 0) >= MAX_ATTEMPTS) continue;
      await create(store, garmin, clock, s.key, req, id, prev?.attempts ?? 0);
    }
  }
}

async function create(
  store: Store,
  garmin: McpCaller,
  clock: Clock,
  sessionKey: string,
  req: NonNullable<ReturnType<typeof manualStrength>>,
  id: string,
  attempts: number,
): Promise<void> {
  const at = clock.now();
  let failure: string | null = null;
  let activityId: string | undefined;
  // Mobilité (D208) : le type « mobility » n'existe pas sur tous les comptes Garmin ; en repli, « yoga ».
  for (const type_key of req.type_key === 'mobility' ? (['mobility', 'yoga'] as const) : [req.type_key]) {
    try {
      const raw = await garmin.call('create_manual_activity', { ...req, type_key }, { write: true });
      const result = typeof raw === 'string' && raw.startsWith('{') ? (JSON.parse(raw) as unknown) : raw;
      failure = writeFailure(result);
      const created = (result as { activity?: { activityId?: unknown } } | null)?.activity?.activityId;
      if (!failure && created !== undefined) activityId = String(created);
    } catch (e) {
      failure = e instanceof Error ? e.message : String(e);
    }
    if (!failure) break;
  }
  await store.upsert('ops', {
    id,
    kind: STRENGTH_LOG_KIND,
    source: 'app',
    fetchedAt: at,
    schemaVersion: 1,
    sessionKey,
    ...(activityId && { activityId }),
    attempts: failure ? attempts + 1 : attempts,
    at,
    name: req.activity_name,
    ...(failure && { message: failure }),
  } satisfies StrengthLogDoc);
  // Le journal des écritures de l'écran Données (D123).
  await store.upsert('ops', {
    id: `${at}:action`,
    kind: 'action-log',
    source: 'app',
    fetchedAt: at,
    schemaVersion: 1,
    type: 'garmin.strength-log',
    title: `${req.activity_name} dans Garmin (${req.date} ${req.start_time}, ${req.duration_minutes} min)`,
    outcome: failure ? 'error' : 'ok',
    message:
      failure ??
      `Activité « ${req.type_key === 'strength_training' ? 'Musculation' : 'Mobilité'} » créée dans Garmin.`,
    tools: ['create_manual_activity'],
    ttl: LOG_TTL_S,
  });
}

/** Séance du plan Claude qui devient une activité Garmin une fois faite sans montre (D208), selon son sport. */
export function planActivityKind(
  plan: PlanWeek | undefined,
  s: PlannedSession,
): PlanActivityKind | undefined {
  const raw = plan?.claude?.week.sessions[s.index];
  if (!raw || raw.role === 'flexible') return undefined;
  return raw.sport === 'renfo' ? 'strength' : raw.sport === 'mobilite' ? 'mobility' : undefined;
}

/** Plan Claude (D208) : où en est l'activité Garmin d'une séance de renfo ou de mobilité. */
export async function planLogStatus(
  store: Store,
  plan: PlanWeek | undefined,
  planned: PlannedSession,
  session: WeekSession,
): Promise<GarminLogStatus | undefined> {
  const kind = planActivityKind(plan, planned);
  if (!kind) return undefined;
  const label = kind === 'strength' ? 'Musculation' : 'Mobilité';
  if (session.match?.activityId) return { state: 'linked' };
  if (session.match?.method !== 'manual') return { state: 'no-watch-todo', label };
  const doc = await store.get<StrengthLogDoc>('ops', pushId(planned.key), STRENGTH_LOG_KIND);
  if (doc?.activityId) return { state: 'created', name: doc.name ?? label };
  if (doc && doc.attempts >= MAX_ATTEMPTS)
    return { state: 'failed', message: doc.message ?? 'Garmin a refusé la création' };
  return { state: 'no-watch-pending', label };
}

/** État affiché dans le détail d'une séance de renforcement (D152) : la création n'est plus silencieuse. */
export async function garminLogStatus(
  store: Store,
  planned: PlannedSession,
  session: WeekSession,
): Promise<GarminLogStatus | undefined> {
  if (planned.sport !== 'strength' || planned.status === 'skipped') return undefined;
  if (session.match?.activityId) return { state: 'linked' };
  if (planned.status !== 'done' || !planned.completedAtUtc) return { state: 'planned' };
  const doc = await store.get<StrengthLogDoc>('ops', pushId(planned.key), STRENGTH_LOG_KIND);
  if (doc?.activityId) return { state: 'created', name: doc.name ?? 'Musculation' };
  if (doc && doc.attempts >= MAX_ATTEMPTS)
    return { state: 'failed', message: doc.message ?? 'Garmin a refusé la création' };
  if (planned.completedAtUtc.slice(0, 10) < STRENGTH_LOG_SINCE) return { state: 'before' };
  const done = Date.parse(`${planned.completedAtUtc.replace(' ', 'T')}:00Z`);
  return { state: 'waiting', after: new Date(done + GRACE_MS).toISOString() };
}
