import { ROLE_MARK } from './format.ts';

/**
 * Pictogramme du rôle d'une séance du plan Claude (D184) : une clé pour la séance clé, un cercle en pointillé pour
 * la séance optionnelle. Rien pour les autres rôles. Le libellé reste lisible au survol et pour les lecteurs d'écran.
 */
export function RoleMark({ role }: { role: string | undefined }) {
  const mark = role ? ROLE_MARK[role] : undefined;
  if (!mark) return null;
  return (
    <span className={`role-mark ${mark.icon}`} role="img" aria-label={mark.label} title={mark.label}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        {mark.icon === 'key' ? (
          <>
            <circle cx="5" cy="8" r="3" />
            <path d="M8 8h7M12.5 8v3M14.5 8v2" />
          </>
        ) : (
          <circle cx="8" cy="8" r="5.5" strokeDasharray="2.2 2" />
        )}
      </svg>
    </span>
  );
}
