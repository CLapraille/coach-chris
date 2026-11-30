import { expect, it } from 'vitest';
import { parseRoute, routeHash } from './route.ts';

it('adresses des écrans : onglets et détail de séance, aller-retour (D187)', () => {
  expect(parseRoute('')).toEqual({ tab: "Aujourd'hui", session: null });
  expect(parseRoute('#/mobilite')).toEqual({ tab: 'Mobilité', session: null });
  // Retour de connexion Microsoft (#code=…) ou adresse inconnue : Aujourd'hui.
  expect(parseRoute('#code=abc&state=x')).toEqual({ tab: "Aujourd'hui", session: null });
  expect(parseRoute('#/inconnu')).toEqual({ tab: "Aujourd'hui", session: null });
  const r = { tab: 'Calendrier' as const, session: '2026-11-23#0#s1-mar-facile' };
  expect(routeHash(r)).toBe('#/seance/2026-11-23%230%23s1-mar-facile?depuis=calendrier');
  expect(parseRoute(routeHash(r))).toEqual(r);
});
