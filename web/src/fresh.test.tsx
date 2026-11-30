import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SYNC_POLL_MS, useApi, useFreshData } from './api.ts';

let running: string[] = [];
let version = 1;
beforeEach(() => {
  version = 1;
  vi.useFakeTimers();
  vi.stubGlobal('fetch', async (url: string) =>
    Response.json(url.endsWith('/sync/state') ? { running } : { version }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function Probe() {
  useFreshData();
  const r = useApi<{ version: number }>('/today');
  return <p>{r.state === 'ready' ? `v${r.data.version}` : '…'}</p>;
}

it('relit les données quand la synchro lancée à l’ouverture se termine (D186)', async () => {
  running = ['garmin'];
  render(<Probe />);
  await act(() => vi.advanceTimersByTimeAsync(10));
  expect(screen.getByText('v1')).toBeTruthy();
  version = 2;
  await act(() => vi.advanceTimersByTimeAsync(SYNC_POLL_MS + 10));
  // Synchro encore en cours : rien n'est relu.
  expect(screen.getByText('v1')).toBeTruthy();
  running = [];
  await act(() => vi.advanceTimersByTimeAsync(SYNC_POLL_MS + 10));
  expect(screen.getByText('v2')).toBeTruthy();
});

it('sans synchro en cours, rien n’est relu', async () => {
  running = [];
  render(<Probe />);
  await act(() => vi.advanceTimersByTimeAsync(10));
  version = 3;
  await act(() => vi.advanceTimersByTimeAsync(3 * SYNC_POLL_MS));
  expect(screen.getByText('v1')).toBeTruthy();
});
