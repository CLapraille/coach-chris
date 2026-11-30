import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { api, useOffline } from './api.ts';

let online = true;
beforeEach(() => {
  online = true;
  localStorage.clear();
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (!online) throw new TypeError('Failed to fetch');
    return url.endsWith('/boom')
      ? Response.json({ error: 'Panne' }, { status: 500 })
      : Response.json({ url, method: init?.method ?? 'GET' });
  });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function Banner() {
  const at = useOffline();
  return <p>{at ? 'hors connexion' : 'en ligne'}</p>;
}

it('hors connexion : la dernière lecture est servie et signalée, les écritures échouent (D194)', async () => {
  render(<Banner />);
  expect(await api('/today')).toEqual({ url: '/api/today', method: 'GET' });
  online = false;
  await act(async () => {
    expect(await api('/today')).toEqual({ url: '/api/today', method: 'GET' });
  });
  expect(screen.getByText('hors connexion')).toBeTruthy();
  // Jamais lue en ligne : pas de copie.
  await expect(api('/season')).rejects.toThrow('Failed to fetch');
  await expect(api('/checkins/2026-11-30', { method: 'PUT', body: '{}' })).rejects.toThrow();
  // De retour en ligne : le bandeau disparaît.
  online = true;
  await act(async () => {
    await api('/today');
  });
  expect(screen.getByText('en ligne')).toBeTruthy();
});

it('une erreur du serveur n’est pas masquée par la copie', async () => {
  await expect(api('/boom')).rejects.toThrow('Panne');
});
