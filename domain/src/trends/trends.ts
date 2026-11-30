import type { LapView } from '../api.ts';
import { DEFAULT_RULES } from '../plan/deviation.ts';

/**
 * Tendances sur plusieurs semaines (D196) : douleur (pied au premier pas, tibia après les courses) à côté du
 * volume de course, dénivelé, et progression aérobie. Calculs purs ; le BFF rassemble les données.
 */

export interface AerobicWeek {
  /** Allure moyenne des tours courus sous le plafond de FC, en secondes par km. */
  paceSPerKm: number;
  /** FC moyenne de ces tours. */
  avgHr: number;
  /** Distance de ces tours, en km. */
  km: number;
}

export interface TrendWeek {
  monday: string;
  /** Minutes réellement courues (sans la marche, D178). */
  runMin: number;
  /** Dénivelé positif des courses, en mètres (D197). */
  dPlusM: number;
  foot: { avg: number | null; max: number | null; days: number };
  /** Tibia : pire note après une course dans la semaine. */
  shinMax: number | null;
  aerobic: AerobicWeek | null;
}

export interface ShoeView {
  name: string;
  km: number;
  /** Kilométrage maximal réglé dans Garmin, sinon `null` (repère de l'app : RETIRE_KM). */
  maxKm: number | null;
  activities?: number;
  since?: string;
  /** Paire par défaut pour la course dans Garmin. */
  runDefault: boolean;
}

export interface TrendsView {
  weeks: TrendWeek[];
  /** Plafond de FC utilisé pour la progression aérobie (course en extérieur). */
  hrCap: number;
  /** Limite de douleur (≤ 3/10 vert). */
  painLimit: number;
  /** Chaussures actives ; `null` si Garmin ne les a pas encore données. */
  shoes: ShoeView[] | null;
}

/** Distance minimale de tours sous le plafond pour donner une allure de semaine. */
export const AEROBIC_MIN_KM = 1;
/** Repère de remplacement d'une paire sans maximum réglé dans Garmin, en km (fourchette courante 600–800). */
export const RETIRE_KM = 700;

/** Tours courus sous le plafond de FC : distance, temps et FC pondérée par le temps. */
export function aerobicLaps(
  laps: LapView[],
  hrCap = DEFAULT_RULES.runMaxHr,
  cadenceRunMin = DEFAULT_RULES.cadenceRunMin,
): { m: number; s: number; hrS: number } {
  let m = 0;
  let s = 0;
  let hrS = 0;
  for (const l of laps) {
    if (l.avgHr === undefined || l.avgHr > hrCap) continue;
    if (l.avgCadence === undefined || l.avgCadence < cadenceRunMin) continue;
    const t = l.movingS || l.durationS;
    const d = l.distanceM ?? (l.speedMps !== undefined ? l.speedMps * t : undefined);
    if (!d || !t) continue;
    m += d;
    s += t;
    hrS += l.avgHr * t;
  }
  return { m, s, hrS };
}

/** Semaine aérobie à partir des tours cumulés ; `null` sous AEROBIC_MIN_KM. */
export function aerobicWeek(sum: { m: number; s: number; hrS: number }): AerobicWeek | null {
  if (sum.m < AEROBIC_MIN_KM * 1000) return null;
  return {
    paceSPerKm: Math.round((sum.s / sum.m) * 1000),
    avgHr: Math.round(sum.hrS / sum.s),
    km: Math.round(sum.m / 100) / 10,
  };
}

/** Douleur du pied de la semaine : moyenne (1 décimale), pire matin, nombre de matins notés. */
export function footWeek(values: number[]): TrendWeek['foot'] {
  if (!values.length) return { avg: null, max: null, days: 0 };
  return {
    avg: Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10,
    max: Math.max(...values),
    days: values.length,
  };
}
