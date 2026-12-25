import { describe, expect, test } from 'vitest';
import { LENS, edgeTurn, nextFoe, notch } from '../src/pirate/pc';
describe('mode pirate sur ordinateur', () => {
  test('sans souris capturée, seul le bord de l’écran fait tourner', () => { expect(edgeTurn(0.5)).toBe(0); expect(edgeTurn(0.11)).toBe(0); expect(edgeTurn(0)).toBeLessThan(-1); expect(edgeTurn(1)).toBeGreaterThan(1); expect(edgeTurn(0.95)).toBeCloseTo(-edgeTurn(0.05), 6); });
  test('la molette reste dans les bornes et revient sur ses pas', () => { let v = 1; for (let i = 0; i < 50; i++) v = notch(v, 100, LENS.near, LENS.far); expect(v).toBe(LENS.far); for (let i = 0; i < 50; i++) v = notch(v, -100, LENS.near, LENS.far); expect(v).toBe(LENS.near); expect(notch(notch(1, 100, 0, 9), -100, 0, 9)).toBeCloseTo(1, 9); });
  test('ennemi suivant : le plus proche, puis les autres en boucle', () => { const L = [{ id: 4 }, { id: 2 }, { id: 9 }]; expect(nextFoe([], null, 1)).toBe(null); expect(nextFoe(L, null, 1)!.id).toBe(4); expect(nextFoe(L, L[0], 1)!.id).toBe(2); expect(nextFoe(L, L[2], 1)!.id).toBe(4); expect(nextFoe(L, L[0], -1)!.id).toBe(9); expect(nextFoe(L, { id: 77 }, 1)!.id).toBe(4); });
});
