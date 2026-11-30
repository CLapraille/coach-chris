import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReminderCard } from './ReminderCard.tsx';

afterEach(cleanup);

it('rappel de fin de bloc : date de fin et accès au bilan (D191)', () => {
  const open = vi.fn();
  render(<ReminderCard reminder={{ kind: 'ending', end: '2026-12-06' }} onOpenSeason={open} />);
  expect(screen.getByText(/Le bloc se termine dimanche 6 décembre/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Bilan et import (Saison)' }));
  expect(open).toHaveBeenCalled();
});
