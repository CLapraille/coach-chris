import { expect, it } from 'vitest';
import { currentKeys, findSession, sameSessionKey } from './keys.ts';

const sessions = [{ key: '2026-11-23#0#b' }, { key: '2026-11-23#1#a' }];

it('séance retrouvée par son identifiant quand sa position change (D189)', () => {
  expect(findSession(sessions, '2026-11-23#0#a')).toEqual({ key: '2026-11-23#1#a' });
  expect(findSession(sessions, '2026-11-23#0#b')).toEqual({ key: '2026-11-23#0#b' });
  // Autre semaine, identifiant inconnu, clé Campus : pas de rapprochement approximatif.
  expect(findSession(sessions, '2026-11-30#1#a')).toBeUndefined();
  expect(findSession(sessions, '2026-11-23#0#z')).toBeUndefined();
  expect(findSession([{ key: 'w1:3' }], 'w1:4')).toBeUndefined();
  expect(currentKeys({ '2026-11-23#0#a': 'x', autre: 'y' }, sessions)).toEqual({
    '2026-11-23#1#a': 'x',
    autre: 'y',
  });
  // Une clé exacte l'emporte sur une ancienne clé de la même séance.
  expect(currentKeys({ '2026-11-23#1#a': 'new', '2026-11-23#5#a': 'old' }, sessions)).toEqual({
    '2026-11-23#1#a': 'new',
  });
  expect(sameSessionKey('2026-11-23#0#a', '2026-11-23#3#a')).toBe(true);
  expect(sameSessionKey('2026-11-23#0#a', '2026-11-23#0#b')).toBe(false);
});
