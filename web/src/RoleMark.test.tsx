import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { RoleMark } from './RoleMark.tsx';
import { sessionLabel } from './format.ts';

afterEach(cleanup);

const s = (displayName: string, trainingType: string) => ({
  sport: 'strength' as const,
  name: 's1-jeu-cle',
  displayName,
  trainingType,
});

it('le préfixe « Séance clé » / « Séance optionnelle » laisse place au pictogramme (D184)', () => {
  expect(sessionLabel(s('Séance clé : mollets, genoux, hanches', 'Clé'))).toBe('Mollets, genoux, hanches');
  expect(sessionLabel(s('Séance optionnelle – mobilité', 'Optionnelle'))).toBe('Mobilité');
  expect(sessionLabel(s('Seance optionelle: pied', 'Optionnelle'))).toBe('Pied');
  // Préfixe gardé si le rôle ne correspond pas à un pictogramme, ou si rien ne reste après lui.
  expect(sessionLabel(s('Séance clé : tempo', 'Fixe'))).toBe('Séance clé : tempo');
  expect(sessionLabel(s('Séance clé', 'Clé'))).toBe('Séance clé');
});

it('pictogramme du rôle : clé et optionnelle, rien pour les autres', () => {
  render(
    <>
      <RoleMark role="Clé" />
      <RoleMark role="Optionnelle" />
      <RoleMark role="Fixe" />
    </>,
  );
  expect(screen.getAllByRole('img').map((e) => e.getAttribute('aria-label'))).toEqual([
    'Séance clé',
    'Séance optionnelle',
  ]);
});
