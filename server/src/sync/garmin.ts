import type {
  ActivityDetail,
  ActivityFigures,
  CachedActivity,
  LapView,
  Night,
  WeighIn,
  ShoeView,
} from '@coach-chris/domain';

/**
 * Conversion des réponses du MCP Garmin vers les documents du cache.
 * Un champ absent reste absent : aucune valeur n'est estimée (D84).
 */

interface GarminActivity {
  id: number;
  name?: string;
  type: string;
  start_time: string;
  duration_seconds: number;
  distance_meters?: number;
  avg_hr_bpm?: number;
  elevation_gain_meters?: number;
}

export function activities(raw: unknown): CachedActivity[] {
  const list = (raw as { activities?: GarminActivity[] })?.activities ?? [];
  return list.map((a) => {
    const out: CachedActivity = {
      id: String(a.id),
      startLocal: a.start_time,
      type: a.type,
      durationS: Math.round(a.duration_seconds),
    };
    if (a.name) out.name = a.name;
    if (a.distance_meters !== undefined) out.distanceM = Math.round(a.distance_meters);
    if (a.avg_hr_bpm !== undefined) out.avgHr = a.avg_hr_bpm;
    if (a.elevation_gain_meters !== undefined) out.elevationGainM = Math.round(a.elevation_gain_meters);
    return out;
  });
}

export function weighIns(raw: unknown): WeighIn[] {
  const list = (raw as { measurements?: { date: string; weight_kg?: number }[] })?.measurements ?? [];
  return list.filter((m) => typeof m.weight_kg === 'number').map((m) => ({ day: m.date, kg: m.weight_kg! }));
}

export function hrv(raw: unknown): Night['hrv'] {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') return null;
  const low = r.baseline_balanced_low_ms;
  const high = r.baseline_balanced_upper_ms;
  if (typeof low !== 'number' || typeof high !== 'number') return null;
  const out: NonNullable<Night['hrv']> = { baselineLowMs: low, baselineHighMs: high };
  if (typeof r.last_night_avg_hrv_ms === 'number') out.lastNightMs = r.last_night_avg_hrv_ms;
  if (typeof r.weekly_avg_hrv_ms === 'number') out.weeklyAvgMs = r.weekly_avg_hrv_ms;
  if (typeof r.status === 'string') out.status = r.status;
  return out;
}

export function sleep(raw: unknown): Night['sleep'] {
  const d = (raw as { dailySleepDTO?: Record<string, unknown> } | null)?.dailySleepDTO;
  if (!d || typeof d.sleepTimeSeconds !== 'number' || d.sleepTimeSeconds <= 0) return null;
  const out: NonNullable<Night['sleep']> = { seconds: d.sleepTimeSeconds };
  if (typeof d.awakeSleepSeconds === 'number') out.awakeSeconds = d.awakeSleepSeconds;
  const overall = (d.sleepScores as { overall?: { value?: unknown; qualifierKey?: unknown } } | undefined)
    ?.overall;
  if (typeof overall?.value === 'number') out.score = overall.value;
  if (typeof overall?.qualifierKey === 'string') out.qualifier = overall.qualifierKey;
  return out;
}

/** Garmin recalcule la disponibilité dans la journée ; on garde celle du réveil, à défaut la plus récente. */
/** Body Battery au réveil : dernière valeur de la série de la nuit (get_sleep_data). */
export function wakeBodyBattery(raw: unknown): number | undefined {
  const series = (raw as { sleepBodyBattery?: { value?: unknown }[] } | null)?.sleepBodyBattery;
  const last = Array.isArray(series) ? series.at(-1)?.value : undefined;
  return typeof last === 'number' ? last : undefined;
}

export function readiness(raw: unknown): Night['readiness'] {
  if (!Array.isArray(raw) || raw.length === 0) return null;
  const list = raw as { context?: string; score?: unknown; level?: unknown; recovery_time_hours?: unknown }[];
  const r = list.find((x) => x.context === 'AFTER_WAKEUP_RESET') ?? list[0]!;
  if (typeof r.score !== 'number') return null;
  const out: NonNullable<Night['readiness']> = { score: r.score };
  if (typeof r.level === 'string') out.level = r.level;
  if (typeof r.recovery_time_hours === 'number') out.recoveryHours = r.recovery_time_hours;
  return out;
}

/** Body Battery : gain pendant le sommeil (événement SLEEP) et niveau annoncé par Garmin. */
export function bodyBattery(raw: unknown): Night['bodyBattery'] {
  const d = (Array.isArray(raw) ? raw[0] : undefined) as
    { events?: { type?: string; body_battery_impact?: unknown }[]; body_battery_level?: unknown } | undefined;
  if (!d) return null;
  const out: NonNullable<Night['bodyBattery']> = {};
  const gain = d.events?.find((e) => e.type === 'SLEEP')?.body_battery_impact;
  if (typeof gain === 'number') out.sleepGain = gain;
  if (typeof d.body_battery_level === 'string') out.level = d.body_battery_level;
  return Object.keys(out).length ? out : null;
}

/** Niveau de stress Garmin considéré comme du repos. */
const REST_MAX = 25;

/** Stress de la journée : moyenne Garmin, et part du temps mesuré passé au repos (valeurs négatives = non mesuré). */
export function stress(raw: unknown): Night['stress'] {
  const d = raw as { avgStressLevel?: unknown; stressValuesArray?: [number, number][] } | null;
  if (!d || typeof d.avgStressLevel !== 'number' || d.avgStressLevel < 0) return null;
  const out: NonNullable<Night['stress']> = { avg: d.avgStressLevel };
  const measured = (d.stressValuesArray ?? []).map(([, v]) => v).filter((v) => v >= 0);
  if (measured.length)
    out.restPercent = Math.round((100 * measured.filter((v) => v <= REST_MAX).length) / measured.length);
  return out;
}

/** Montre qui a envoyé les dernières données (get_device_last_used). */
export function device(raw: unknown): { name: string; lastUpload?: string } | null {
  const d = raw as { device_name?: unknown; last_upload_time?: unknown } | null;
  if (!d || typeof d.device_name !== 'string') return null;
  return {
    name: d.device_name,
    ...(typeof d.last_upload_time === 'string' && { lastUpload: d.last_upload_time }),
  };
}

interface GarminLap {
  lap_number: number;
  duration_seconds: number;
  moving_duration_seconds?: number;
  distance_meters?: number;
  avg_speed_mps?: number;
  avg_hr_bpm?: number;
  max_hr_bpm?: number;
  avg_cadence?: number;
  avg_power_watts?: number;
  workout_step_index?: number;
}

/** Tours d'une activité (get_activity_splits) ; `workoutStepIndex` n'existe que pour les tours du programme. */
export function laps(raw: unknown): LapView[] {
  const list = (raw as { laps?: GarminLap[] } | null)?.laps ?? [];
  return list.map((l) => {
    const out: LapView = {
      n: l.lap_number,
      durationS: Math.round(l.duration_seconds),
      movingS: Math.round(l.moving_duration_seconds ?? l.duration_seconds),
    };
    if (l.avg_hr_bpm !== undefined) out.avgHr = l.avg_hr_bpm;
    if (l.max_hr_bpm !== undefined) out.maxHr = l.max_hr_bpm;
    if (l.avg_cadence !== undefined) out.avgCadence = Math.round(l.avg_cadence);
    if (l.distance_meters !== undefined) out.distanceM = Math.round(l.distance_meters);
    if (l.avg_speed_mps !== undefined) out.speedMps = l.avg_speed_mps;
    if (l.avg_power_watts !== undefined) out.powerW = l.avg_power_watts;
    if (l.workout_step_index !== undefined) out.workoutStepIndex = l.workout_step_index;
    return out;
  });
}

export function hrZones(raw: unknown): ActivityDetail['zones'] {
  if (!Array.isArray(raw)) return [];
  return (raw as { zoneNumber?: unknown; zoneLowBoundary?: unknown; secsInZone?: unknown }[]).flatMap((z) =>
    typeof z.zoneNumber === 'number' &&
    typeof z.zoneLowBoundary === 'number' &&
    typeof z.secsInZone === 'number'
      ? [{ zone: z.zoneNumber, lowBpm: z.zoneLowBoundary, seconds: Math.round(z.secsInZone) }]
      : [],
  );
}

/** Résumé d'activité (get_activity) : seuls les champs présents sont gardés. */
export function activitySummary(raw: unknown): Omit<ActivityDetail, 'laps' | 'zones'> | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a.id !== 'number' || typeof a.start_time_local !== 'string') return null;
  const num = (k: string) => (typeof a[k] === 'number' ? (a[k] as number) : undefined);
  const out: Omit<ActivityDetail, 'laps' | 'zones'> = {
    id: String(a.id),
    // « 2026-10-08T21:23:01.0 » → « 2026-10-08 21:23:01 », comme les autres activités du cache.
    startLocal: a.start_time_local.replace('T', ' ').slice(0, 19),
    type: String(a.type),
    durationS: Math.round(num('duration_seconds') ?? 0),
  };
  if (typeof a.name === 'string') out.name = a.name;
  if (typeof a.description === 'string' && a.description) out.description = a.description;
  const set = <K extends keyof typeof out>(k: K, v: (typeof out)[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  const dist = num('distance_meters');
  set('distanceM', dist === undefined ? undefined : Math.round(dist));
  set('avgHr', num('avg_hr_bpm'));
  set('maxHr', num('max_hr_bpm'));
  set('trainingEffect', num('training_effect'));
  set(
    'trainingEffectLabel',
    typeof a.training_effect_label === 'string' ? a.training_effect_label : undefined,
  );
  const load = num('training_load');
  set('trainingLoad', load === undefined ? undefined : Math.round(load));
  set('avgPowerW', num('avg_power_watts'));
  set('rpe', num('workout_rpe'));
  set('feel', num('workout_feel'));
  return out;
}

/** Chiffres de get_activity nécessaires à la validation Campus (D125) ; `null` si l'activité est illisible. */
export function activityFigures(raw: unknown): ActivityFigures | null {
  const a = raw as Record<string, unknown> | null;
  if (!a || typeof a.id !== 'number' || typeof a.start_time_gmt !== 'string') return null;
  const num = (k: string) => (typeof a[k] === 'number' ? (a[k] as number) : undefined);
  const out: ActivityFigures = {
    id: String(a.id),
    startGmt: a.start_time_gmt,
    durationS: num('duration_seconds') ?? 0,
    distanceM: num('distance_meters') ?? 0,
  };
  const set = <K extends keyof ActivityFigures>(k: K, v: ActivityFigures[K] | undefined) => {
    if (v !== undefined) out[k] = v;
  };
  set('calories', num('calories'));
  set('avgHr', num('avg_hr_bpm'));
  set('avgCadence', num('avg_cadence'));
  set('elevationGainM', num('elevation_gain_meters'));
  set('elevationLossM', num('elevation_loss_meters'));
  set('name', typeof a.name === 'string' ? a.name : undefined);
  return out;
}

/**
 * Les outils d'écriture Garmin renvoient leurs échecs en texte (« Error … », « rpe must be … »)
 * ou avec `status: failed`, jamais en erreur MCP (D124) : `null` si l'appel a réussi, sinon le message.
 */
export function writeFailure(result: unknown): string | null {
  if (typeof result === 'string') return result;
  const r = result as { success?: unknown; status?: unknown; message?: unknown } | null;
  if (r && (r.success === true || r.status === 'success')) return null;
  return typeof r?.message === 'string' ? r.message : 'Réponse inattendue de Garmin';
}

/**
 * Chaussures de course actives (D198) d'après get_gear : nom, km, maximum réglé dans Garmin, paire par défaut
 * pour la course. `null` si la réponse est illisible ou une erreur (le cache précédent est alors gardé).
 */
export function shoes(raw: unknown): ShoeView[] | null {
  if (typeof raw === 'string') return /^no gear/i.test(raw.trim()) ? [] : null;
  const list = (raw as { gear?: unknown[] } | null)?.gear;
  if (!Array.isArray(list)) return null;
  return list.flatMap((g) => {
    const x = g as {
      name?: string;
      full_name?: string;
      type?: string;
      status?: string;
      date_begin?: string;
      max_distance_km?: number;
      is_default_for?: string[];
      stats?: { total_activities?: number; total_distance_km?: number };
    };
    if (!/shoe/i.test(x.type ?? '') || x.status !== 'active') return [];
    const out: ShoeView = {
      name: x.name || x.full_name || 'Chaussures',
      km: Math.round(x.stats?.total_distance_km ?? 0),
      maxKm: x.max_distance_km && x.max_distance_km > 0 ? Math.round(x.max_distance_km) : null,
      runDefault: (x.is_default_for ?? []).some((t) => /running/i.test(t)),
    };
    if (x.stats?.total_activities !== undefined) out.activities = x.stats.total_activities;
    if (x.date_begin) out.since = x.date_begin.slice(0, 10);
    return [out];
  });
}
