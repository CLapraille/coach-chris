import { expect, it } from 'vitest';
import { aerobicLaps, aerobicWeek, footWeek } from './trends.ts';

const lap = (avgHr: number, avgCadence: number, movingS: number, distanceM: number) => ({
  n: 1,
  durationS: movingS,
  movingS,
  avgHr,
  avgCadence,
  distanceM,
});

it('allure aérobie : seuls les tours courus sous le plafond de FC comptent (D196)', () => {
  const sum = aerobicLaps([
    lap(145, 160, 300, 1000), // couru, sous 151 : compte
    lap(150, 158, 330, 1000), // compte
    lap(158, 165, 280, 1000), // au-dessus du plafond
    lap(120, 100, 600, 700), // marche
  ]);
  expect(sum).toEqual({ m: 2000, s: 630, hrS: 145 * 300 + 150 * 330 });
  expect(aerobicWeek(sum)).toEqual({ paceSPerKm: 315, avgHr: 148, km: 2 });
  // Sous 1 km : pas d'allure de semaine.
  expect(aerobicWeek({ m: 800, s: 250, hrS: 800 * 145 })).toBeNull();
  // Distance déduite de la vitesse quand le tour n'a pas de distance.
  expect(
    aerobicLaps([{ n: 1, durationS: 400, movingS: 400, avgHr: 140, avgCadence: 160, speedMps: 3 }]).m,
  ).toBe(1200);
});

it('pied de la semaine : moyenne, pire matin, nombre de matins', () => {
  expect(footWeek([1, 2, 4])).toEqual({ avg: 2.3, max: 4, days: 3 });
  expect(footWeek([])).toEqual({ avg: null, max: null, days: 0 });
});
