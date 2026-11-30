export const TABS = ["Aujourd'hui", 'Calendrier', 'Saison', 'Mobilité', 'Données'] as const;
export type Tab = (typeof TABS)[number];

/**
 * Navigation dans l'historique du navigateur (D187) : chaque onglet et chaque détail de séance a son adresse
 * (`#/calendrier`, `#/seance/<clé>`), si bien que le bouton retour d'Android ramène à l'écran précédent au lieu de
 * quitter l'app, et qu'un rechargement garde l'écran ouvert.
 */
export const SLUG: Record<Tab, string> = {
  "Aujourd'hui": 'aujourdhui',
  Calendrier: 'calendrier',
  Saison: 'saison',
  Mobilité: 'mobilite',
  Données: 'donnees',
};
export interface Route {
  tab: Tab;
  /** Détail de séance ouvert par-dessus l'onglet ; « Retour » y ramène. */
  session: string | null;
}
export function parseRoute(hash: string): Route {
  const m = /^#\/([^/?]+)(?:\/(.+))?$/.exec(hash);
  const tab = (Object.keys(SLUG) as Tab[]).find((t) => SLUG[t] === m?.[1]);
  if (m?.[1] === 'seance' && m[2]) {
    const from = new URLSearchParams(m[2].split('?')[1] ?? '').get('depuis');
    return {
      tab: (Object.keys(SLUG) as Tab[]).find((t) => SLUG[t] === from) ?? "Aujourd'hui",
      session: decodeURIComponent(m[2].split('?')[0]!),
    };
  }
  return { tab: tab ?? "Aujourd'hui", session: null };
}
export function routeHash(r: Route): string {
  return r.session ? `#/seance/${encodeURIComponent(r.session)}?depuis=${SLUG[r.tab]}` : `#/${SLUG[r.tab]}`;
}
/** Profondeur dans l'historique de l'app : 0 = premier écran ouvert (rien derrière à quoi revenir). */
export const depth = () => (history.state as { depth?: number } | null)?.depth ?? 0;
