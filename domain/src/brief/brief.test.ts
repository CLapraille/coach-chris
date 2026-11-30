import { expect, it } from 'vitest';
import { claudeBrief } from './brief.ts';

it('affûtage dans les 6 semaines : le bilan demande de le prévoir dans le bloc suivant (D199)', () => {
  const text = claudeBrief({
    today: '2027-04-20',
    weeks: [],
    upcoming: [],
    runTrend: [],
    inbox: [],
    races: [
      {
        name: 'Les Boucles Ardennaises',
        date: '2027-06-05',
        dateConfirmed: true,
        priority: 'A',
        terrain: 'trail',
        daysUntil: 46,
        taper: { weeks: 2, start: '2027-05-24' },
      },
    ],
  });
  expect(text).toContain(
    '## À prévoir dans le bloc suivant\n- Affûtage pour Les Boucles Ardennaises (A, 05/06) : à partir du lun 24/05, 2 semaines, semaine de course comprise.',
  );
});
