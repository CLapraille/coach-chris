/**
 * Clés de séance stables (D189). Une séance du plan Claude a pour clé `lundi#position#identifiant`. Si un nouveau
 * plan réordonne les séances d'une semaine déjà importée, la position change mais l'identifiant reste (unique dans
 * le plan) : ce qui a été enregistré avec l'ancienne clé (rattachement, déplacement, envoi montre, lien ouvert) se
 * retrouve par la semaine et l'identifiant. Les clés Campus, sans identifiant, restent exactes.
 */

const parts = (key: string) => {
  const m = /^(\d{4}-\d{2}-\d{2})#\d+#(.+)$/.exec(key);
  return m ? { week: m[1]!, id: m[2]! } : null;
};

/** La séance de cette clé : même clé, sinon même semaine et même identifiant (séance déplacée dans le plan). */
export function findSession<S extends { key: string }>(sessions: readonly S[], key: string): S | undefined {
  const exact = sessions.find((s) => s.key === key);
  if (exact) return exact;
  const want = parts(key);
  if (!want) return undefined;
  return sessions.find((s) => {
    const p = parts(s.key);
    return p !== null && p.week === want.week && p.id === want.id;
  });
}

/** Réécrit les clés d'un enregistrement (clé de séance → valeur) sur les clés actuelles des séances. */
export function currentKeys<T>(
  stored: Record<string, T>,
  sessions: readonly { key: string }[],
): Record<string, T> {
  const out: Record<string, T> = {};
  for (const [key, value] of Object.entries(stored)) {
    const s = findSession(sessions, key);
    // Une clé exacte l'emporte sur une clé retrouvée par l'identifiant.
    if (s && (s.key === key || !(s.key in out))) out[s.key] = value;
    else if (!s) out[key] = value;
  }
  return out;
}

/** Deux clés désignent-elles la même séance (même clé, ou même semaine et même identifiant) ? */
export function sameSessionKey(a: string, b: string): boolean {
  if (a === b) return true;
  const pa = parts(a);
  const pb = parts(b);
  return pa !== null && pb !== null && pa.week === pb.week && pa.id === pb.id;
}
