import type { BlockView } from '@coach-chris/domain';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { GoalCard } from './GoalCard.tsx';

afterEach(cleanup);

const BLOCK: BlockView = {
  name: 'Base 2',
  phase: 'Base',
  start: '2027-04-12',
  end: '2027-05-09',
  weekIndex: 2,
  weeks: 4,
  sessionsDone: 6,
  sessionsTotal: 20,
  runMinutes: 140,
  nextPlanned: false,
  race: {
    name: 'Les Boucles Ardennaises',
    date: '2027-06-05',
    dateConfirmed: true,
    priority: 'A',
    daysUntil: 46,
    taper: { weeks: 2, start: '2027-05-24' },
  },
};

it('bloc Claude : avancement, prochaine course et affûtage annoncé (D185, D199)', () => {
  render(<GoalCard goal={null} block={BLOCK} today="2027-04-20" />);
  expect(screen.getByRole('heading', { name: 'Base 2' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Semaine 2 sur 4' })).toBeTruthy();
  expect(screen.getByText('J-46')).toBeTruthy();
  expect(screen.getByText(/Affûtage pour Les Boucles Ardennaises dès le 24\/05 \(2 semaines\)/)).toBeTruthy();
});

it('affûtage lointain : pas encore annoncé', () => {
  render(<GoalCard goal={null} block={BLOCK} today="2027-03-01" />);
  expect(screen.queryByText(/Affûtage/)).toBeNull();
});
