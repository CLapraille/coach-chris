import { afterEach, expect, it, vi } from 'vitest';
import { api } from './api.ts';

afterEach(() => vi.unstubAllGlobals());

it('erreur imprévue du serveur : sa cause s’affiche, pas « Internal Server Error » (D207)', async () => {
  vi.stubGlobal('fetch', async () =>
    Response.json(
      { statusCode: 500, error: 'Internal Server Error', message: 'MCP error -32001: Request timed out' },
      { status: 500 },
    ),
  );
  await expect(api('/actions/preview', { method: 'POST', body: '{}' })).rejects.toThrow(
    'Erreur du serveur : MCP error -32001: Request timed out',
  );
});
