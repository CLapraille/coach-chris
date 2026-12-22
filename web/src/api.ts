import { useCallback, useEffect, useState } from 'react';
import { API_BASE, authHeader } from './auth.ts';

export class ApiError extends Error {
  readonly status: number;
  /** Corps JSON de la réponse d'erreur (ex. liste des problèmes d'un import refusé, D164). */
  readonly body: Record<string, unknown>;
  constructor(status: number, message: string, body: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

/**
 * Hors connexion (D194) : chaque lecture réussie (GET) est gardée dans le navigateur ; sans réseau, la dernière
 * copie est servie et l'app l'indique (bandeau « Hors connexion »). Les écritures, elles, échouent normalement.
 */
const CACHE_PREFIX = 'cc-api:';
/** Au-delà, une réponse n'est pas gardée (le stockage du navigateur est limité à quelques Mo). */
const CACHE_MAX_CHARS = 1_500_000;

/** Données servies hors connexion : heure de la plus ancienne copie affichée ; `null` en ligne. */
let offlineSince: string | null = null;
const offlineListeners = new Set<(at: string | null) => void>();
function setOffline(at: string | null) {
  const next = at === null ? null : offlineSince && offlineSince < at ? offlineSince : at;
  if (next === offlineSince) return;
  offlineSince = next;
  for (const l of offlineListeners) l(next);
}

/** Heure des données affichées quand l'app est hors connexion ; `null` en ligne. */
export function useOffline(): string | null {
  const [at, setAt] = useState(offlineSince);
  useEffect(() => {
    offlineListeners.add(setAt);
    return () => {
      offlineListeners.delete(setAt);
    };
  }, []);
  return at;
}

function saved<T>(path: string): { at: string; data: T } | null {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + path);
    return raw ? (JSON.parse(raw) as { at: string; data: T }) : null;
  } catch {
    return null;
  }
}

function save(path: string, data: unknown) {
  try {
    const raw = JSON.stringify({ at: new Date().toISOString(), data });
    if (raw.length <= CACHE_MAX_CHARS) localStorage.setItem(CACHE_PREFIX + path, raw);
  } catch {
    // Stockage plein ou bloqué : l'app marche sans copie.
  }
}

/** Panne réseau (et non réponse d'erreur du serveur) : fetch rejeté, ou MSAL sans connexion. */
const networkError = (e: unknown) =>
  e instanceof TypeError ||
  (e instanceof Error && 'errorCode' in e && e.errorCode === 'no_network_connectivity');

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const read = !init?.method || init.method === 'GET';
  if (!read) return request<T>(path, init);
  try {
    const data = await request<T>(path, init);
    save(path, data);
    setOffline(null);
    return data;
  } catch (e) {
    const copy = networkError(e) ? saved<T>(path) : null;
    if (!copy) throw e;
    setOffline(copy.at);
    return copy.data;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}/api${path}`, {
    ...init,
    headers: {
      ...(await authHeader()),
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
      ...init?.headers,
    },
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    // Erreur imprévue du serveur (Fastify : error « Internal Server Error », message = la cause) : la cause
    // s'affiche plutôt que le libellé générique (D207).
    const generic = typeof body.error === 'string' && /^internal server error$/i.test(body.error);
    throw new ApiError(
      res.status,
      generic && typeof body.message === 'string'
        ? `Erreur du serveur : ${body.message}`
        : typeof body.error === 'string'
          ? body.error
          : `Erreur ${res.status}`,
      body,
    );
  }
  return (await res.json()) as T;
}

export type Loadable<T> =
  { state: 'loading' } | { state: 'error'; error: Error } | { state: 'ready'; data: T; reload: () => void };

/** Abonnés à « tout relire » (D186) : fin d'une synchro, retour de l'app au premier plan. */
const refreshers = new Set<() => void>();

/** Relit toutes les ressources affichées, sans repasser par l'état de chargement. */
export function refreshAll() {
  for (const r of refreshers) r();
}

/** Charge une ressource de l'API ; `reload` la relit sans repasser par l'état de chargement. */
export function useApi<T>(path: string): Loadable<T> {
  const [result, setResult] = useState<{ data: T } | { error: Error } | null>(null);
  const load = useCallback(() => {
    api<T>(path).then(
      (data) => setResult({ data }),
      (error: unknown) =>
        // Une relecture qui échoue (hors connexion…) garde les données déjà affichées.
        setResult((prev) =>
          prev && 'data' in prev
            ? prev
            : { error: error instanceof Error ? error : new Error(String(error)) },
        ),
    );
  }, [path]);
  useEffect(load, [load]);
  useEffect(() => {
    refreshers.add(load);
    return () => {
      refreshers.delete(load);
    };
  }, [load]);
  if (!result) return { state: 'loading' };
  if ('error' in result) return { state: 'error', error: result.error };
  return { state: 'ready', data: result.data, reload: load };
}

/** Délai avant de regarder si l'ouverture a lancé une synchro, puis entre deux regards. */
export const SYNC_POLL_MS = 4000;
/** Au-delà, on arrête d'attendre la synchro (MCP bloqué) : 3 minutes. */
const SYNC_POLL_MAX = 45;
/** Absence au-delà de laquelle le retour au premier plan relit tout : 1 minute. */
const AWAY_MS = 60_000;

/**
 * Données fraîches (D186) : à l'ouverture, le BFF répond depuis le cache et lance la synchro en arrière-plan.
 * On regarde si une synchro tourne et, quand elle se termine, on relit tout. Au retour de l'app au premier plan
 * après une absence, on relit tout aussi (ce qui relance le rattrapage côté BFF).
 */
export function useFreshData() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let polls = 0;
    let sawRunning = false;
    let hiddenAt: number | null = null;
    const watch = () => {
      clearTimeout(timer);
      polls = 0;
      sawRunning = false;
      timer = setTimeout(tick, SYNC_POLL_MS);
    };
    const tick = () => {
      api<{ running?: string[] } | null>('/sync/state').then(
        (r) => {
          if (Array.isArray(r?.running) && r.running.length && ++polls < SYNC_POLL_MAX) {
            sawRunning = true;
            timer = setTimeout(tick, SYNC_POLL_MS);
          } else if (sawRunning) {
            refreshAll();
          }
        },
        () => {},
      );
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null && Date.now() - hiddenAt > AWAY_MS) {
        hiddenAt = null;
        refreshAll();
        watch();
      }
    };
    watch();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);
}
