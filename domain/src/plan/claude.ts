import { legsFromExercises } from './campus.ts';
import type { PlannedSession, Sport } from './types.ts';

/**
 * Plan rédigé par Claude dans une session Claude Code puis importé (D153).
 * Format `coach-chris.plan/v1` : un bloc, ses routines, ses semaines et leurs séances.
 * Les champs restent en français : ils sont affichés tels quels dans l'app.
 */
export const CLAUDE_PLAN_FORMAT = 'coach-chris.plan/v1';

export type ClaudeSport = 'course' | 'velo' | 'rameur' | 'renfo' | 'mobilite';
export type ClaudeRole = 'fixe' | 'cle' | 'flexible' | 'optionnelle';
/** Sport par défaut de la séance flexible (réglage de l'écran Saison). */
export type FlexDefault = 'velo' | 'course';

export interface ClaudeStep {
  name: string;
  duree?: string;
  reps?: string;
  consigne?: string;
}

export interface ClaudeRoutine {
  name: string;
  dureeMin: number;
  quand?: string;
  steps?: ClaudeStep[];
  base?: string[];
  adaptations?: { si: string; alors: string }[];
}

/** Ligne du corps de séance : un bloc (titre, cible) ou un exercice. */
export interface ClaudeItem {
  bloc?: string;
  exo?: string;
  cible?: string;
  charge?: string;
  reps?: string;
  consigne?: string;
}

export interface ClaudeVariant {
  titre: string;
  dureeMin: number;
  echauffement?: string | null;
  retourAuCalme?: string | null;
  corps: ClaudeItem[];
  kinomap?: string;
}

export interface ClaudeSession extends ClaudeVariant {
  id: string;
  /** Jour prévu, AAAA-MM-JJ, dans la semaine. */
  date: string;
  sport: ClaudeSport;
  role: ClaudeRole;
  pourquoi?: string;
  alternatives?: Partial<Record<ClaudeSport, ClaudeVariant>>;
  /** Étapes pour la montre, ou description libre (renfo). */
  montre?: unknown;
  mywhoosh?: unknown;
}

export interface ClaudeWeek {
  index: number;
  /** Lundi de la semaine, AAAA-MM-JJ. */
  start: string;
  focus?: string;
  volumeCourseMin?: number;
  routineMatin?: { remplace: Record<string, string>; pourquoi?: string };
  sessions: ClaudeSession[];
}

export interface ClaudeBlock {
  id: string;
  phase: string;
  name: string;
  start: string;
  end: string;
  objectif?: string;
  rules?: Record<string, unknown>;
}

export interface ClaudePlanFile {
  format: typeof CLAUDE_PLAN_FORMAT;
  source: 'claude';
  generatedAt: string;
  athlete?: Record<string, unknown>;
  block: ClaudeBlock;
  routines: Record<string, ClaudeRoutine>;
  weeks: ClaudeWeek[];
}

const SPORTS: Record<ClaudeSport, Sport> = {
  course: 'run',
  velo: 'bike',
  rameur: 'other',
  renfo: 'strength',
  mobilite: 'other',
};

/** Affiché après la durée dans le Calendrier (« 45 min · Clé »). */
export const ROLE_LABEL: Record<ClaudeRole, string> = {
  fixe: 'Fixe',
  cle: 'Clé',
  flexible: 'Flexible',
  optionnelle: 'Optionnelle',
};

/**
 * Variante retenue d'une séance : la séance flexible prend le sport par défaut du réglage quand le plan
 * en propose une version (D153). Le choix du jour (échange) arrivera avec les check-ins.
 */
export function resolveVariant(
  s: ClaudeSession,
  flexDefault: FlexDefault,
  swap?: ClaudeSport,
): ClaudeVariant & { sport: ClaudeSport } {
  if (s.role !== 'flexible') return { ...s, sport: s.sport };
  // Choix du jour (D159) d'abord, puis réglage par défaut ; un sport sans variante dans le plan est ignoré.
  for (const want of [swap, flexDefault]) {
    if (!want) continue;
    if (want === s.sport) return { ...s, sport: s.sport };
    const alt = s.alternatives?.[want];
    if (alt) return { ...alt, sport: want };
  }
  return { ...s, sport: s.sport };
}

/** Convertit une semaine du plan Claude en séances planifiées, dans l'ordre du plan. */
export function fromClaudeWeek(
  week: ClaudeWeek,
  flexDefault: FlexDefault = 'velo',
  swaps: Record<string, ClaudeSport> = {},
  /** Durées retenues à la revue du dimanche (D161), par identifiant de séance. */
  durations: Record<string, number> = {},
  /** Routines du plan : leur durée s'ajoute au corps de séance pour la durée totale prévue (D178). */
  routines: Record<string, ClaudeRoutine> = {},
): PlannedSession[] {
  return week.sessions.map((s, index) => {
    const resolved = resolveVariant(s, flexDefault, swaps[s.id]);
    const v = durations[s.id] ? { ...resolved, dureeMin: durations[s.id]! } : resolved;
    const sport = SPORTS[v.sport];
    const exercises = v.corps.flatMap((c) => (c.exo ? [c.exo] : []));
    const extraMin = [v.echauffement, v.retourAuCalme].reduce(
      (t, id) => t + (id ? (routines[id]?.dureeMin ?? 0) : 0),
      0,
    );
    return {
      key: `${week.start}#${index}#${s.id}`,
      source: 'claude',
      weekDate: week.start,
      index,
      name: s.id,
      displayName: v.titre,
      sport,
      trainingType: ROLE_LABEL[s.role],
      durationMin: v.dureeMin,
      ...(extraMin > 0 && { extraMin: Math.round(extraMin) }),
      status: 'todo',
      // Phase Base : aucune séance d'intensité au sens des règles de placement (le tempo vélo reste modéré).
      intense: false,
      legs: sport === 'strength' && legsFromExercises(exercises),
      legsFrom: sport === 'strength' ? 'exercises' : 'not-strength',
      day: s.date,
    };
  });
}

/**
 * Erreurs de cohérence d'un plan déjà conforme au schéma : semaines qui ne commencent pas un lundi,
 * séances hors de leur semaine, identifiants en double, routines inconnues. Liste vide = importable.
 */
export function planProblems(plan: ClaudePlanFile): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  const routine = (where: string, id: string | null | undefined) => {
    if (id && !plan.routines[id]) out.push(`${where} : routine inconnue « ${id} »`);
  };
  for (const w of plan.weeks) {
    if (new Date(`${w.start}T12:00:00Z`).getUTCDay() !== 1)
      out.push(`semaine ${w.index} : ${w.start} n'est pas un lundi`);
    const end = addDaysIso(w.start, 6);
    for (const s of w.sessions) {
      if (ids.has(s.id)) out.push(`séance « ${s.id} » en double`);
      ids.add(s.id);
      if (s.date < w.start || s.date > end) out.push(`séance « ${s.id} » hors de la semaine ${w.index}`);
      routine(s.id, s.echauffement);
      routine(s.id, s.retourAuCalme);
      for (const [k, alt] of Object.entries(s.alternatives ?? {})) {
        routine(`${s.id} (${k})`, alt?.echauffement);
        routine(`${s.id} (${k})`, alt?.retourAuCalme);
      }
    }
  }
  if (plan.block.start > plan.block.end) out.push('bloc : début après la fin');
  return out;
}

function addDaysIso(day: string, n: number): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Une variante prête à afficher : routines résolues (D156). */
export interface ClaudeContentVariant {
  sport: ClaudeSport;
  titre: string;
  dureeMin: number;
  warmup?: ClaudeRoutine & { id: string };
  corps: ClaudeItem[];
  cooldown?: ClaudeRoutine & { id: string };
  kinomap?: string;
  /** Durée du plan avant que la revue du dimanche la raccourcisse (D204). */
  dureePlanMin?: number;
}

/**
 * Durée retenue à la revue (D204) reportée dans le contenu : « 55 min continu » devient « 50 min continu »
 * dans les blocs du corps et l'étape de course de même durée sur la montre, pour que le détail de séance
 * et la montre disent la même chose que le Calendrier.
 */
export function retimeVariant<T extends { dureeMin: number; corps: ClaudeItem[] }>(v: T, to: number): T {
  const from = v.dureeMin;
  if (from === to) return v;
  const lead = new RegExp(`^${from}(\\s?min)`);
  return {
    ...v,
    dureeMin: to,
    corps: v.corps.map((c) =>
      c.bloc && lead.test(c.bloc) ? { ...c, bloc: c.bloc.replace(lead, `${to}$1`) } : c,
    ),
  };
}

/** Étapes « montre » du plan avec l'étape de course de la durée d'origine ramenée à la durée retenue (D204). */
export function retimeWatch(montre: unknown, from: number, to: number): unknown {
  if (from === to || !Array.isArray(montre)) return montre;
  return montre.map((step: unknown) =>
    step &&
    typeof step === 'object' &&
    (step as { type?: unknown }).type === 'run' &&
    (step as { dureeMin?: unknown }).dureeMin === from
      ? { ...step, dureeMin: to }
      : step,
  );
}

/** Contenu d'une séance Claude pour le détail de séance (D156). */
export interface ClaudeContent {
  /** Identifiant de la séance dans le plan, pour les check-ins (D159). */
  id: string;
  /** Jour prévu par le plan. */
  date: string;
  role: ClaudeRole;
  pourquoi?: string;
  /** Variantes, celle affichée au Calendrier en premier (séance flexible : les autres sports possibles). */
  variants: ClaudeContentVariant[];
}

export function claudeContent(
  s: ClaudeSession,
  routines: Record<string, ClaudeRoutine>,
  flexDefault: FlexDefault = 'velo',
  swap?: ClaudeSport,
  /** Durée retenue à la revue du dimanche pour la variante affichée (D161, D204). */
  dureeMin?: number,
): ClaudeContent {
  const routine = (id: string | null | undefined) =>
    id && routines[id] ? { ...routines[id], id } : undefined;
  const toVariant = (v: ClaudeVariant, sport: ClaudeSport): ClaudeContentVariant => {
    const out: ClaudeContentVariant = { sport, titre: v.titre, dureeMin: v.dureeMin, corps: v.corps };
    const w = routine(v.echauffement);
    const c = routine(v.retourAuCalme);
    if (w) out.warmup = w;
    if (c) out.cooldown = c;
    if (v.kinomap) out.kinomap = v.kinomap;
    return out;
  };
  const first = resolveVariant(s, flexDefault, swap);
  const others = (
    [
      [s.sport, s] as const,
      ...Object.entries(s.alternatives ?? {}).map(([k, v]) => [k as ClaudeSport, v!] as const),
    ] as const
  ).filter(([k]) => k !== first.sport);
  return {
    id: s.id,
    date: s.date,
    role: s.role,
    ...(s.pourquoi && { pourquoi: s.pourquoi }),
    variants: [
      dureeMin && dureeMin !== first.dureeMin
        ? { ...toVariant(retimeVariant(first, dureeMin), first.sport), dureePlanMin: first.dureeMin }
        : toVariant(first, first.sport),
      ...others.map(([k, v]) => toVariant(v, k)),
    ],
  };
}
