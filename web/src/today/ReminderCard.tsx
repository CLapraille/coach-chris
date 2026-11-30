import type { TodayView } from '@coach-chris/domain';
import { longDate } from '../format.ts';

/**
 * Rappel de fin de bloc (D191) : à partir du jeudi de la dernière semaine, tant que le bloc suivant n'est pas
 * importé, et après la fin du bloc si la semaine n'a pas de plan. Le bilan pour Claude est dans l'onglet Saison.
 */
export function ReminderCard({
  reminder,
  onOpenSeason,
}: {
  reminder: NonNullable<TodayView['planReminder']>;
  onOpenSeason: () => void;
}) {
  const end = longDate(reminder.end).toLowerCase();
  return (
    <article className="card s12 reminder" aria-label="Fin de bloc">
      <header>
        <span className="label">
          {reminder.kind === 'ending' ? 'Fin de bloc' : 'Pas de plan cette semaine'}
        </span>
      </header>
      <p>
        {reminder.kind === 'ending'
          ? `Le bloc se termine ${end} et le suivant n'est pas encore importé.`
          : `Le bloc précédent s'est terminé ${end}.`}{' '}
        Copie le bilan pour Claude, rédige le bloc suivant avec lui, puis importe le fichier.
      </p>
      <div>
        <button className="btn primary" type="button" onClick={onOpenSeason}>
          Bilan et import (Saison)
        </button>
      </div>
    </article>
  );
}
