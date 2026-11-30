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

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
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
    throw new ApiError(
      res.status,
      typeof body.error === 'string' ? body.error : `Erreur ${res.status}`,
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
