import type { WeekView } from '@coach-chris/domain';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { TODAY } from '../today/fixture.ts';
import { Calendar } from './Calendar.tsx';

const calls: { url: string; init?: RequestInit }[] = [];
let week: WeekView;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-10-08T10:00:00Z'));
  week = structuredClone(TODAY.week);
  calls.length = 0;
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    calls.push({ url, ...(init && { init }) });
    if (url.startsWith('/api/calendar/month')) return Response.json({ month: '2026-10', weeks: [week] });
    return Response.json(week);
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('semaine : séances placées, disponibilité du jour, routines cochables jusqu’à J-3', async () => {
  render(<Calendar onOpenSession={() => {}} />);
  await screen.findByRole('heading', { name: 'Semaine du 5 octobre' });
  expect(calls[0]!.url).toBe('/api/calendar/week?start=2026-10-05');
  expect(screen.getByText('Course S2-2')).toBeTruthy();
  expect(screen.getByTitle('Disponibilité du matin (Garmin)').textContent).toBe('76');
  // Lundi 5 est à J-3 : cochable ; aucune case pour les jours à venir.
  expect(screen.getAllByRole('checkbox', { name: 'matin' })).toHaveLength(4);
});

it('déplacer une séance par la liste des jours envoie le placement', async () => {
  render(<Calendar onOpenSession={() => {}} />);
  const select = await screen.findByRole('combobox', { name: 'Déplacer Renforcement S2-2' });
  fireEvent.change(select, { target: { value: '2026-10-11' } });
  await waitFor(() => expect(calls.some((c) => c.init?.method === 'PUT')).toBe(true));
  expect(calls.find((c) => c.init?.method === 'PUT')).toMatchObject({
    url: '/api/calendar/week/2026-10-05/placement',
    init: { body: JSON.stringify({ key: 'k3', day: '2026-10-11' }) },
  });
});

it('placement ajusté : bouton pour revenir à la proposition', async () => {
  week.manual = true;
  render(<Calendar onOpenSession={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Revenir à la proposition' }));
  await waitFor(() => expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true));
});

it('vue mois : total de semaine et ouverture de la semaine', async () => {
  render(<Calendar onOpenSession={() => {}} />);
  await screen.findByRole('heading', { name: 'Semaine du 5 octobre' });
  fireEvent.click(screen.getByRole('button', { name: 'Mois' }));
  await screen.findByRole('heading', { name: 'Octobre 2026' });
  const total = screen.getByTitle('Ouvrir la semaine du 05/10');
  expect(total.textContent).toContain('66 min');
  fireEvent.click(total);
  await screen.findByRole('heading', { name: 'Semaine du 5 octobre' });
});

it('le titre d’une séance ouvre son détail', async () => {
  const open = vi.fn();
  render(<Calendar onOpenSession={open} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Course S2-2' }));
  expect(open).toHaveBeenCalledWith('k2');
});

it('activité hors plan : rattachement à une séance ; séance rattachée à la main : détacher (D177)', async () => {
  const run = { id: '777', startLocal: '2026-10-07 19:00:00', type: 'treadmill_running', durationS: 2400 };
  week.activities = [run];
  week.offPlan = [run];
  render(<Calendar onOpenSession={() => {}} />);
  const select = await screen.findByRole('combobox', { name: /Rattacher .* à une séance/ });
  // Même sport d'abord : la course avant le renforcement.
  const options = [...select.querySelectorAll('option')].map((o) => o.textContent);
  expect(options[0]).toBe('Rattacher à une séance…');
  expect(options[1]).toMatch(/^Course S2-2/);
  fireEvent.change(select, { target: { value: week.sessions[0]!.key } });
  await waitFor(() => expect(calls.some((c) => c.url.endsWith('/links'))).toBe(true));
  expect(calls.find((c) => c.url.endsWith('/links'))).toMatchObject({
    url: '/api/calendar/week/2026-10-05/links',
    init: { method: 'PUT', body: JSON.stringify({ sessionKey: week.sessions[0]!.key, activityId: '777' }) },
  });
});

it('séance rattachée à la main : bouton Détacher (D177)', async () => {
  const run = { id: '777', startLocal: '2026-10-07 19:00:00', type: 'running', durationS: 2400 };
  week.activities = [run];
  week.sessions[0] = {
    ...week.sessions[0]!,
    day: '2026-10-07',
    fixed: true,
    match: {
      day: '2026-10-07',
      activityId: '777',
      method: 'manual',
      confidence: 'sure',
      reason: 'Rattachée à la main',
    },
  };
  render(<Calendar onOpenSession={() => {}} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Détacher' }));
  await waitFor(() => expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true));
  expect(calls.find((c) => c.init?.method === 'DELETE')!.url).toBe(
    `/api/calendar/week/2026-10-05/links/${encodeURIComponent(week.sessions[0]!.key)}`,
  );
});

it('plan Claude : séance marquée faite sans montre, le jour choisi (D182)', async () => {
  week.plan = { ...week.plan!, source: 'claude' };
  render(<Calendar onOpenSession={() => {}} />);
  const select = await screen.findByRole('combobox', { name: 'Marquer Renforcement S2-2 faite sans montre' });
  // Jours passés et aujourd'hui (jeudi 8), du plus récent au plus ancien.
  const options = [...select.querySelectorAll('option')].map((o) => o.value);
  expect(options).toEqual(['', '2026-10-08', '2026-10-07', '2026-10-06', '2026-10-05']);
  fireEvent.change(select, { target: { value: '2026-10-07' } });
  await waitFor(() => expect(calls.some((c) => c.url.endsWith('/done'))).toBe(true));
  expect(calls.find((c) => c.url.endsWith('/done'))).toMatchObject({
    url: '/api/calendar/week/2026-10-05/done',
    init: { method: 'PUT', body: JSON.stringify({ sessionKey: 'k3', day: '2026-10-07' }) },
  });
});

it('plan Campus : pas de « faite sans montre » (validation dans Campus)', async () => {
  render(<Calendar onOpenSession={() => {}} />);
  await screen.findByRole('heading', { name: 'Semaine du 5 octobre' });
  expect(screen.queryByRole('combobox', { name: /faite sans montre/ })).toBeNull();
});

it('activité du lundi : rattrapage d’une séance de la semaine précédente (D206)', async () => {
  const monday = { id: '888', startLocal: '2026-10-05 08:00:00', type: 'running', durationS: 3100 };
  week.activities = [monday];
  week.offPlan = [monday];
  week.previousOpen = {
    week: '2026-09-28',
    sessions: [
      {
        ...week.sessions[0]!,
        key: '2026-09-28#1#longue',
        displayName: 'Sortie longue',
        name: 'longue',
        day: '2026-10-04',
      },
    ],
  };
  render(<Calendar onOpenSession={() => {}} />);
  const select = await screen.findByRole('combobox', { name: /Rattacher .* à une séance/ });
  expect(select.querySelector('optgroup')?.getAttribute('label')).toBe('Semaine précédente (rattrapage)');
  fireEvent.change(select, { target: { value: 'prev:2026-09-28#1#longue' } });
  await waitFor(() => expect(calls.some((c) => c.url.endsWith('/links'))).toBe(true));
  expect(calls.find((c) => c.url.endsWith('/links'))).toMatchObject({
    url: '/api/calendar/week/2026-09-28/links',
    init: { method: 'PUT', body: JSON.stringify({ sessionKey: '2026-09-28#1#longue', activityId: '888' }) },
  });
});

it('activité prêtée à la semaine précédente : affichée et détachable (D206)', async () => {
  const monday = { id: '888', startLocal: '2026-10-05 08:00:00', type: 'running', durationS: 3100 };
  week.lent = [
    { activity: monday, week: '2026-09-28', sessionKey: '2026-09-28#1#longue', title: 'Sortie longue' },
  ];
  render(<Calendar onOpenSession={() => {}} />);
  expect(await screen.findByText(/compte pour « Sortie longue », semaine du 28\/09/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Détacher' }));
  await waitFor(() => expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(true));
  expect(calls.find((c) => c.init?.method === 'DELETE')!.url).toBe(
    `/api/calendar/week/2026-09-28/links/${encodeURIComponent('2026-09-28#1#longue')}`,
  );
});
