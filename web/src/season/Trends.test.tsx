import type { TrendsView } from '@coach-chris/domain';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Trends } from './Trends.tsx';

const week = (monday: string, o: Partial<TrendsView['weeks'][number]> = {}) => ({
  monday,
  runMin: 0,
  dPlusM: 0,
  foot: { avg: null, max: null, days: 0 },
  shinMax: null,
  aerobic: null,
  ...o,
});
let view: TrendsView;
beforeEach(() => {
  view = {
    hrCap: 151,
    painLimit: 3,
    weeks: [
      week('2026-11-16', {
        runMin: 60,
        foot: { avg: 2.5, max: 4, days: 6 },
        aerobic: { paceSPerKm: 400, avgHr: 146, km: 6 },
      }),
      week('2026-11-23', {
        runMin: 75,
        dPlusM: 250,
        shinMax: 2,
        aerobic: { paceSPerKm: 385, avgHr: 147, km: 8 },
      }),
    ],
    shoes: [
      { name: 'Trail 1', km: 512, maxKm: 800, runDefault: true },
      { name: 'Route 2', km: 720, maxKm: null, runDefault: false },
    ],
  };
  vi.stubGlobal('fetch', async () => Response.json(view));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('tendances : douleur et volume, allure, chaussures à remplacer (D196, D198)', async () => {
  render(<Trends />);
  expect(await screen.findByRole('img', { name: 'Minutes courues par semaine' })).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Douleur du pied et du tibia par semaine' })).toBeTruthy();
  expect(screen.getByText(/0′15 \/km plus rapide qu'au début de la période/)).toBeTruthy();
  expect(screen.getByText('512 / 800 km')).toBeTruthy();
  // Sans maximum réglé dans Garmin : repère de 700 km, dépassé.
  expect(screen.getByText('720 / 700 km')).toBeTruthy();
  expect(screen.getByText(/À remplacer/)).toBeTruthy();
  // Tableau : D+ et allure par semaine.
  expect(screen.getByRole('cell', { name: '250' })).toBeTruthy();
  expect(screen.getByRole('cell', { name: '6′25 /km' })).toBeTruthy();
});

it('chaussures pas encore lues, ou aucune déclarée', async () => {
  view.shoes = null;
  const { unmount } = render(<Trends />);
  expect(await screen.findByText(/Pas encore lues dans Garmin/)).toBeTruthy();
  unmount();
  view.shoes = [];
  render(<Trends />);
  expect(await screen.findByText(/Aucune paire déclarée/)).toBeTruthy();
});
